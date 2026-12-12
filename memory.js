import pg from 'pg';
import { createHmac, randomBytes, timingSafeEqual, randomUUID } from 'node:crypto';
const { Pool } = pg;
const COOKIE = 'orbitx_memory';
const STOP = new Set('the and for with that this from have what when where which who you your are was were been can could would should please tell me about into onto then than also just like want need did do does how why it is a an to of in on at as be or we i من و به از که را با برای این آن اون یک تا در هم چه چی چطور چرا گفتی گفتم قبلا قبلی درباره میشه میخواهم میخوام'.split(' '));

export function createMemoryStore({ databaseUrl, secret }) {
  const pool = databaseUrl ? new Pool({ connectionString: databaseUrl, max: 5, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000, ...(process.env.PGSSL === 'true' ? { ssl: { rejectUnauthorized: false } } : {}) }) : null;
  const signingSecret = secret || randomBytes(32).toString('hex');
  let ready = null;
  async function init() {
    if (!pool) return false;
    if (!ready) {
      const schema = [
        'CREATE TABLE IF NOT EXISTS orbitx_memory_users (id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now())',
        'CREATE TABLE IF NOT EXISTS orbitx_memory_conversations (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES orbitx_memory_users(id) ON DELETE CASCADE, title text NOT NULL DEFAULT \'\', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())',
        'CREATE INDEX IF NOT EXISTS orbitx_memory_conversations_user_updated ON orbitx_memory_conversations(user_id, updated_at DESC)',
        'CREATE TABLE IF NOT EXISTS orbitx_memory_messages (id bigserial PRIMARY KEY, user_id uuid NOT NULL REFERENCES orbitx_memory_users(id) ON DELETE CASCADE, conversation_id uuid NOT NULL REFERENCES orbitx_memory_conversations(id) ON DELETE CASCADE, role text NOT NULL CHECK (role IN (\'user\',\'assistant\')), content text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())',
        'CREATE INDEX IF NOT EXISTS orbitx_memory_messages_user_time ON orbitx_memory_messages(user_id, created_at DESC)',
        'CREATE INDEX IF NOT EXISTS orbitx_memory_messages_conversation ON orbitx_memory_messages(conversation_id, id)',
        'CREATE INDEX IF NOT EXISTS orbitx_memory_messages_search ON orbitx_memory_messages USING GIN (to_tsvector(\'simple\', content))',
        'CREATE TABLE IF NOT EXISTS orbitx_memory_facts (id bigserial PRIMARY KEY, user_id uuid NOT NULL REFERENCES orbitx_memory_users(id) ON DELETE CASCADE, category text NOT NULL, content text NOT NULL, importance smallint NOT NULL DEFAULT 3 CHECK (importance BETWEEN 1 AND 5), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id, category, content))',
        'CREATE TABLE IF NOT EXISTS orbitx_memory_imports (user_id uuid PRIMARY KEY REFERENCES orbitx_memory_users(id) ON DELETE CASCADE, imported_at timestamptz NOT NULL DEFAULT now())',
        'CREATE INDEX IF NOT EXISTS orbitx_memory_facts_search ON orbitx_memory_facts USING GIN (to_tsvector(\'simple\', content))'
      ].join(';');
      ready = pool.query(schema).then(() => true).catch(error => { ready = null; throw error; });
    }
    return ready;
  }
  function sign(id) { return createHmac('sha256', signingSecret).update(id).digest('hex'); }
  function identity(req, res) {
    const raw = String(req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(COOKIE + '='));
    if (raw) {
      const value = decodeURIComponent(raw.slice(COOKIE.length + 1)), split = value.lastIndexOf('.');
      if (split > 0) {
        const id = value.slice(0, split), sig = value.slice(split + 1), expected = sign(id);
        try { if (/^[0-9a-f-]{36}$/i.test(id) && sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return id; } catch (_) {}
      }
    }
    const id = randomUUID(), value = id + '.' + sign(id);
    res.setHeader('Set-Cookie', COOKIE + '=' + value + '; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax');
    return id;
  }
  async function bootstrap(req, res) {
    const userId = identity(req, res);
    if (pool) {
      await init();
      await pool.query('INSERT INTO orbitx_memory_users(id) VALUES($1) ON CONFLICT DO NOTHING', [userId]);
      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-120) : [];
      const conversationId = typeof req.body?.conversationId === 'string' && /^[0-9a-f-]{36}$/i.test(req.body.conversationId) ? req.body.conversationId : randomUUID();
      if (history.length) await importHistory(userId, conversationId, history);
    }
    return { enabled: !!pool, scope: 'this-browser' };
  }
  async function importHistory(userId, conversationId, history) {
    const done = await pool.query('SELECT 1 FROM orbitx_memory_imports WHERE user_id=$1', [userId]);
    if (done.rowCount) return { imported: false };
    await pool.query('INSERT INTO orbitx_memory_conversations(id,user_id,title) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [conversationId, userId, 'Imported browser conversation history']);
    const rows = history
      .filter(item => item && ['user','assistant'].includes(item.role) && typeof item.content === 'string')
      .map(item => ({ role: item.role, content: item.content.trim().slice(0,2400) }))
      .filter(item => item.content);
    if (rows.length) {
      await pool.query(
        'INSERT INTO orbitx_memory_messages(user_id,conversation_id,role,content) SELECT $1,$2,x.role,x.content FROM jsonb_to_recordset($3::jsonb) AS x(role text,content text)',
        [userId, conversationId, JSON.stringify(rows)]
      );
    }
    const imported = rows.length;
    await pool.query('INSERT INTO orbitx_memory_imports(user_id) VALUES($1) ON CONFLICT DO NOTHING', [userId]);
    return { imported: true, count: imported };
  }
  function queryTerms(text) {
    const words = (String(text || '').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []).filter(x => !STOP.has(x)).slice(0, 10);
    return [...new Set(words)].map(x => x.replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean).join(' | ');
  }
  async function loadContext(userId, conversationId, query, history) {
    const terms = queryTerms(query);
    // Run independent reads together so database round-trips do not stack on the chat critical path.
    const recentTask = pool.query(
      'SELECT role,content FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY id DESC LIMIT 18',
      [userId, conversationId]
    );
    const isReference = /(همون|همان|همونو|همونی|اونو|اون|این|همین|قبلی|بالایی|پایینی|بالا|پایین|ادامه|مورد|قسمت|بخش|فرمول|سوال|سؤال|جواب|پاسخ|نوشتی|گفتی|حلش|توضیحش|the same|that one|this one|above|previous|earlier|continue)/iu.test(String(query || ''));
    const olderBoundary = "id < COALESCE((SELECT MIN(id) FROM (SELECT id FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY id DESC LIMIT 18) AS recent_ids),9223372036854775807)";
    const sameConversationTask = Promise.all([
      terms
        ? pool.query(
            "SELECT role,content,created_at FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2 AND " + olderBoundary + " AND to_tsvector('simple',content) @@ to_tsquery('simple',$3) ORDER BY ts_rank(to_tsvector('simple',content),to_tsquery('simple',$3)) DESC,id DESC LIMIT 5",
            [userId, conversationId, terms]
          )
        : Promise.resolve({ rows: [] }),
      isReference
        ? pool.query(
            "SELECT role,content,created_at FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2 AND " + olderBoundary + " ORDER BY id DESC LIMIT 8",
            [userId, conversationId]
          ).then(result => ({ rows: result.rows.reverse() }))
        : Promise.resolve({ rows: [] })
    ]).then(([matched, nearby]) => {
      const seen = new Set();
      return { rows: [...nearby.rows, ...matched.rows].filter(item => {
        const key = item.role + '\\u0000' + item.content;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).slice(-10) };
    });
    const oldTask = terms
      ? pool.query(
          "SELECT role,content,created_at FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id<>$2 AND to_tsvector('simple',content) @@ to_tsquery('simple',$3) ORDER BY ts_rank(to_tsvector('simple',content),to_tsquery('simple',$3)) DESC,created_at DESC LIMIT 5",
          [userId, conversationId, terms]
        )
      : Promise.resolve({ rows: [] });
    // Prefer matching facts, but fall back to important facts in the same query.
    const factsTask = pool.query(
      "SELECT category,content,importance,updated_at FROM orbitx_memory_facts WHERE user_id=$1 ORDER BY CASE WHEN $2 <> '' AND to_tsvector('simple',content) @@ to_tsquery('simple',$2) THEN 0 ELSE 1 END, importance DESC, updated_at DESC LIMIT 8",
      [userId, terms]
    );
    const [current, sameResult, oldResult, factsResult] = await Promise.all([recentTask, sameConversationTask, oldTask, factsTask]);
    let recent = current.rows.reverse();
    if (!recent.length && history.length) {
      await pool.query(
        'INSERT INTO orbitx_memory_conversations(id,user_id,title) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
        [conversationId, userId, (history.find(x => x.role === 'user')?.content || 'گفت‌وگو').slice(0,120)]
      );
      const rows = history.slice(-10).filter(item => item && ['user','assistant'].includes(item.role) && typeof item.content === 'string' && item.content.trim())
        .map(item => ({ role: item.role, content: item.content.trim().slice(0,2400) }));
      if (rows.length) {
        await pool.query(
          'INSERT INTO orbitx_memory_messages(user_id,conversation_id,role,content) SELECT $1,$2,x.role,x.content FROM jsonb_to_recordset($3::jsonb) AS x(role text,content text)',
          [userId, conversationId, JSON.stringify(rows)]
        );
      }
      recent = rows;
    }
    const same = sameResult.rows;
    const old = oldResult.rows;
    const facts = factsResult.rows;
    const lines = [];
    if (facts.length) lines.push('یادداشت‌های بلندمدت مرتبط:', ...facts.map(x => '- [' + x.category + '; اهمیت ' + x.importance + '/5] ' + x.content));
    if (same.length) lines.push('پیام‌های قدیمی‌ترِ مرتبط از همین گفت‌وگو (به ترتیب زمانی):', ...same.map(x => '- ' + x.role + ': ' + x.content));
    if (old.length) lines.push('بخش‌های مرتبط از گفت‌وگوهای دیگر همین کاربر:', ...old.map(x => '- [' + new Date(x.created_at).toISOString() + '] ' + x.role + ': ' + x.content));
    return { recent, context: lines.join('\\n') };
  }
  async function saveMessage(userId, conversationId, role, content) {
    await pool.query('INSERT INTO orbitx_memory_conversations(id,user_id,title) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET updated_at=now()', [conversationId, userId, role === 'user' ? content.slice(0,120) : 'گفت‌وگو']);
    const result = await pool.query('INSERT INTO orbitx_memory_messages(user_id,conversation_id,role,content) VALUES($1,$2,$3,$4) RETURNING id', [userId, conversationId, role, content]);
    return Number(result.rows[0].id);
  }
  async function maybeCompact(userId, conversationId, client, model) {
    const count = await pool.query("SELECT count(*)::int AS n FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2 AND role='user'", [userId, conversationId]);
    if (!count.rows[0].n || count.rows[0].n % 8 !== 0) return;
    const rows = await pool.query('SELECT role,content FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY id DESC LIMIT 24', [userId, conversationId]);
    const transcript = rows.rows.reverse().map(x => x.role + ': ' + x.content).join('\n').slice(-18000);
    const completion = await client.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: 'Extract durable, useful, non-sensitive preferences, ongoing projects, goals, constraints, and decisions. Never store credentials, contact details, exact location, financial account data, health/medical data, political/religious beliefs, sexuality, or transient facts. Do not infer. Return JSON only: {"memories":[{"category":"project|preference|goal|constraint|decision","content":"concise factual statement","importance":1}]}. Importance 1-5. Return empty memories when nothing durable exists.' },
        { role: 'user', content: transcript }
      ],
      response_format: { type: 'json_object' },
      max_completion_tokens: 700
    });
    let parsed;
    try { parsed = JSON.parse(completion.choices?.[0]?.message?.content || '{}'); } catch (_) { return; }
    for (const item of (Array.isArray(parsed.memories) ? parsed.memories.slice(0,12) : [])) {
      const category = ['project','preference','goal','constraint','decision'].includes(item.category) ? item.category : 'project';
      const content = typeof item.content === 'string' ? item.content.trim().slice(0,700) : '';
      const importance = Math.max(1, Math.min(5, Number(item.importance) || 3));
      if (!content) continue;
      await pool.query('INSERT INTO orbitx_memory_facts(user_id,category,content,importance) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,category,content) DO UPDATE SET importance=EXCLUDED.importance,updated_at=now()', [userId, category, content, importance]);
    }
    await pool.query('DELETE FROM orbitx_memory_facts WHERE user_id=$1 AND id NOT IN (SELECT id FROM orbitx_memory_facts WHERE user_id=$1 ORDER BY importance DESC,updated_at DESC LIMIT 60)', [userId]);
  }
  async function exportData(userId) {
    const results = await Promise.all([
      pool.query('SELECT conversation_id,role,content,created_at FROM orbitx_memory_messages WHERE user_id=$1 ORDER BY id', [userId]),
      pool.query('SELECT category,content,importance,updated_at FROM orbitx_memory_facts WHERE user_id=$1 ORDER BY importance DESC', [userId])
    ]);
    return { messages: results[0].rows, memories: results[1].rows };
  }
  async function erase(userId) { await pool.query('DELETE FROM orbitx_memory_conversations WHERE user_id=$1', [userId]); await pool.query('DELETE FROM orbitx_memory_facts WHERE user_id=$1', [userId]); return true; }
  return { pool, init, identity, bootstrap, loadContext, saveMessage, maybeCompact, exportData, erase, get enabled() { return !!pool; } };
}
