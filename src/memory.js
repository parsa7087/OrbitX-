import pg from 'pg';
import { createHmac, randomBytes, timingSafeEqual, randomUUID } from 'node:crypto';
const { Pool } = pg;
const COOKIE = 'orbitx_memory';
const INIT_RETRY_DELAYS = [350, 700];
const READ_RETRY_DELAYS = [200, 500];
const RETRYABLE_CONNECTION_CODES = new Set([
  'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', 'ENETUNREACH',
  'EHOSTUNREACH', 'EAI_AGAIN', '08000', '08001', '08003', '08004',
  '08006', '08007', '08P01', '57P01', '57P02', '57P03'
]);

function isRetryableConnectionError(error) {
  const code = String(error?.code || '').toUpperCase();
  if (RETRYABLE_CONNECTION_CODES.has(code)) return true;
  const message = String(error?.message || '');
  return /connection terminated|connection timeout|timeout exceeded|socket hang up|connection reset|server closed the connection|temporarily unavailable/i.test(message);
}

function delay(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

/* pg already treats sslmode prefer / require / verify-ca as verify-full and warns about it on every start.
 * Saying verify-full out loud keeps the exact same behaviour and silences the warning. */
export function withExplicitVerifyFull(databaseUrl) {
  const raw = String(databaseUrl || '');
  if (/[?&]uselibpqcompat=/i.test(raw)) return raw;
  return raw.replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=&|$)/i, '$1verify-full');
}

export function toNeonPooledConnectionString(databaseUrl) {
  const raw = String(databaseUrl || '').trim();
  if (!raw) return raw;
  try {
    const url = new URL(raw);
    const labels = url.hostname.split('.');
    if (!url.hostname.toLowerCase().endsWith('.neon.tech') || !/^ep-[a-z0-9-]+$/i.test(labels[0] || '')) {
      return raw;
    }
    if (!labels[0].toLowerCase().endsWith('-pooler')) labels[0] += '-pooler';
    url.hostname = labels.join('.');
    return url.toString();
  } catch (_) {
    return raw;
  }
}

export function isNeonPooledConnectionString(databaseUrl) {
  try {
    const url = new URL(String(databaseUrl || ''));
    return url.hostname.toLowerCase().endsWith('.neon.tech') &&
      url.hostname.split('.')[0].toLowerCase().endsWith('-pooler');
  } catch (_) {
    return false;
  }
}
const STOP = new Set('the and for with that this from have what when where which who you your are was were been can could would should please tell me about into onto then than also just like want need did do does how why it is a an to of in on at as be or we i من و به از که را با برای این آن اون یک تا در هم چه چی چطور چرا گفتی گفتم قبلا قبلی درباره میشه میخواهم میخوام'.split(' '));

export function createMemoryStore({ databaseUrl, secret, poolFactory = Pool } = {}) {
  const pooledDatabaseUrl = withExplicitVerifyFull(toNeonPooledConnectionString(databaseUrl));
  const pool = pooledDatabaseUrl ? new poolFactory({
    connectionString: pooledDatabaseUrl,
    max: 5,
    min: 0,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    maxUses: 7500,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    // Neon URLs are normalized to sslmode=verify-full above. Never expose a flag that disables certificate checks.
    application_name: 'orbitx-ai-memory'
  }) : null;
  if (pool && typeof pool.on === 'function') {
    // pg automatically removes broken idle clients; this listener prevents an
    // unhandled pool error from taking down the application process.
    pool.on('error', error => {
      console.warn('[ORBIT X] Neon idle pooled connection discarded:', {
        name: String(error?.name || 'Error').slice(0, 40),
        code: error?.code ? String(error.code).slice(0, 24) : undefined
      });
    });
  }
  const signingSecret = secret || randomBytes(32).toString('hex');
  let initialized = false;
  let initializing = null;
  async function init() {
    if (!pool) return false;
    if (initialized) return true;
    if (initializing) return initializing;
    const schema = [
      'CREATE TABLE IF NOT EXISTS orbitx_memory_users (id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now())',
      'CREATE TABLE IF NOT EXISTS orbitx_memory_conversations (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES orbitx_memory_users(id) ON DELETE CASCADE, title text NOT NULL DEFAULT \'\', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())',
      'CREATE TABLE IF NOT EXISTS orbitx_memory_deleted_conversations (user_id uuid NOT NULL REFERENCES orbitx_memory_users(id) ON DELETE CASCADE, conversation_id uuid NOT NULL, deleted_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id, conversation_id))',
      'CREATE INDEX IF NOT EXISTS orbitx_memory_conversations_user_updated ON orbitx_memory_conversations(user_id, updated_at DESC)',
      'CREATE TABLE IF NOT EXISTS orbitx_memory_messages (id bigserial PRIMARY KEY, user_id uuid NOT NULL REFERENCES orbitx_memory_users(id) ON DELETE CASCADE, conversation_id uuid NOT NULL REFERENCES orbitx_memory_conversations(id) ON DELETE CASCADE, role text NOT NULL CHECK (role IN (\'user\',\'assistant\')), content text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())',
      'CREATE INDEX IF NOT EXISTS orbitx_memory_messages_user_time ON orbitx_memory_messages(user_id, created_at DESC)',
      'CREATE INDEX IF NOT EXISTS orbitx_memory_messages_conversation ON orbitx_memory_messages(conversation_id, id)',
      'CREATE INDEX IF NOT EXISTS orbitx_memory_messages_search ON orbitx_memory_messages USING GIN (to_tsvector(\'simple\', content))',
      'CREATE TABLE IF NOT EXISTS orbitx_memory_facts (id bigserial PRIMARY KEY, user_id uuid NOT NULL REFERENCES orbitx_memory_users(id) ON DELETE CASCADE, category text NOT NULL, content text NOT NULL, importance smallint NOT NULL DEFAULT 3 CHECK (importance BETWEEN 1 AND 5), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id, category, content))',
      'CREATE TABLE IF NOT EXISTS orbitx_memory_imports (user_id uuid PRIMARY KEY REFERENCES orbitx_memory_users(id) ON DELETE CASCADE, imported_at timestamptz NOT NULL DEFAULT now())',
      'CREATE INDEX IF NOT EXISTS orbitx_memory_facts_search ON orbitx_memory_facts USING GIN (to_tsvector(\'simple\', content))'
    ].join(';');
    initializing = (async () => {
      for (let attempt = 0; attempt <= INIT_RETRY_DELAYS.length; attempt++) {
        try {
          await pool.query(schema);
          initialized = true;
          if (attempt > 0) console.info('[ORBIT X] Neon memory schema recovered after connection retry:', attempt);
          return true;
        } catch (error) {
          if (attempt >= INIT_RETRY_DELAYS.length || !isRetryableConnectionError(error)) throw error;
          console.warn('[ORBIT X] Neon memory schema connection failed; retrying:', {
            attempt: attempt + 1,
            code: error?.code ? String(error.code).slice(0, 24) : undefined
          });
          await delay(INIT_RETRY_DELAYS[attempt]);
        }
      }
      return false;
    })();
    try {
      return await initializing;
    } finally {
      // A rejected initialization must never remain cached forever. A later
      // request can retry after Neon or the network becomes available again.
      initializing = null;
    }
  }
  function sign(id) { return createHmac('sha256', signingSecret).update(id).digest('hex'); }
  async function queryReadOnly(sql, values) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await pool.query(sql, values);
      } catch (error) {
        if (attempt >= READ_RETRY_DELAYS.length || !isRetryableConnectionError(error)) throw error;
        await delay(READ_RETRY_DELAYS[attempt]);
      }
    }
  }
  function identity(req, res) {
    const raw = String(req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(COOKIE + '='));
    if (raw) {
      const value = raw.slice(COOKIE.length + 1), split = value.lastIndexOf('.');
      if (split > 0) {
        const id = value.slice(0, split), sig = value.slice(split + 1), expected = sign(id);
        try { if (/^[0-9a-f-]{36}$/i.test(id) && sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return id; } catch (_) {}
      }
    }
    const id = randomUUID(), value = id + '.' + sign(id);
    res.setHeader('Set-Cookie', COOKIE + '=' + value + '; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax');
    return id;
  }
  async function isConversationDeleted(userId, conversationId) {
    if (!pool) return false;
    const result = await queryReadOnly(
      'SELECT 1 FROM orbitx_memory_deleted_conversations WHERE user_id=$1 AND conversation_id=$2',
      [userId, conversationId]
    );
    return result.rowCount > 0;
  }
  async function bootstrap(req, res) {
    const userId = identity(req, res);
    let conversationId = typeof req.body?.conversationId === 'string' && /^[0-9a-f-]{36}$/i.test(req.body.conversationId)
      ? req.body.conversationId : randomUUID();
    let conversationReplaced = false;
    if (pool) {
      await init();
      await pool.query('INSERT INTO orbitx_memory_users(id) VALUES($1) ON CONFLICT DO NOTHING', [userId]);
      // Never reuse an ID that has a durable deletion tombstone. A delayed
      // browser write must not revive a deleted chat; give the active session
      // a new ID instead and leave the tombstone intact.
      conversationReplaced = await isConversationDeleted(userId, conversationId);
      if (conversationReplaced) conversationId = randomUUID();
      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-120) : [];
      if (history.length && !conversationReplaced) {
        const imported = await importHistory(userId, conversationId, history);
        if (imported?.skippedDeleted) {
          conversationReplaced = true;
          conversationId = randomUUID();
        }
      }
    }
    return { enabled: !!pool, scope: 'this-browser', conversationId, conversationReplaced };
  }
  async function importHistory(userId, conversationId, history) {
    const rows = (Array.isArray(history) ? history : [])
      .filter(item => item && ['user','assistant'].includes(item.role) && typeof item.content === 'string')
      .map(item => ({ role: item.role, content: item.content.trim().slice(0,12000) }))
      .filter(item => item.content);
    return withConversationLock(userId, conversationId, async client => {
      // Serialize the one-time browser import across tabs, while sharing the
      // conversation lock with delete/save so stale import data cannot revive it.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0)) /* orbitx-history-import-lock */', ['history-import:' + userId]);
      const deleted = await client.query(
        'SELECT 1 FROM orbitx_memory_deleted_conversations WHERE user_id=$1 AND conversation_id=$2',
        [userId, conversationId]
      );
      if (deleted.rowCount) return { imported: false, skippedDeleted: true };
      const done = await client.query('SELECT 1 FROM orbitx_memory_imports WHERE user_id=$1', [userId]);
      if (done.rowCount) return { imported: false };
      if (rows.length) {
        await client.query(
          'INSERT INTO orbitx_memory_conversations(id,user_id,title) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
          [conversationId, userId, 'Imported browser conversation history']
        );
        const owner = await client.query(
          'SELECT 1 FROM orbitx_memory_conversations WHERE id=$1 AND user_id=$2',
          [conversationId, userId]
        );
        if (!owner.rowCount) throw new Error('Conversation ownership mismatch during history import.');
        await client.query(
          'INSERT INTO orbitx_memory_messages(user_id,conversation_id,role,content) SELECT $1,$2,x.role,x.content FROM jsonb_to_recordset($3::jsonb) AS x(role text,content text)',
          [userId, conversationId, JSON.stringify(rows)]
        );
      }
      await client.query('INSERT INTO orbitx_memory_imports(user_id) VALUES($1) ON CONFLICT DO NOTHING', [userId]);
      return { imported: true, count: rows.length };
    });
  }
  function queryTerms(text) {
    const words = (String(text || '').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []).filter(x => !STOP.has(x)).slice(0, 10);
    return [...new Set(words)].map(x => x.replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean).join(' | ');
  }
  async function loadContext(userId, conversationId, query, history) {
    const terms = queryTerms(query);
    // Run independent reads together so database round-trips do not stack on the chat critical path.
    const recentTask = queryReadOnly(
      'SELECT role,content FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY id DESC LIMIT 10',
      [userId, conversationId]
    );
    const oldTask = terms
      ? queryReadOnly(
          "SELECT role,content,created_at FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id<>$2 AND to_tsvector('simple',content) @@ to_tsquery('simple',$3) ORDER BY ts_rank(to_tsvector('simple',content),to_tsquery('simple',$3)) DESC,created_at DESC LIMIT 7",
          [userId, conversationId, terms]
        )
      : Promise.resolve({ rows: [] });
    // Prefer matching facts, but fall back to important facts in the same query.
    const factsTask = queryReadOnly(
      "SELECT category,content,importance,updated_at FROM orbitx_memory_facts WHERE user_id=$1 ORDER BY CASE WHEN $2 <> '' AND to_tsvector('simple',content) @@ to_tsquery('simple',$2) THEN 0 ELSE 1 END, importance DESC, updated_at DESC LIMIT 8",
      [userId, terms]
    );
    const [current, oldResult, factsResult] = await Promise.all([recentTask, oldTask, factsTask]);
    // Image markers are for the chat UI only; the model does not need them.
    let recent = current.rows.reverse().map(row => ({ ...row, content: String(row.content).replace(/\s*⟦oximg:[a-z0-9]+⟧/g, '') }));
    if (!recent.length && history.length) {
      const rows = history.slice(-10).filter(item => item && ['user','assistant'].includes(item.role) && typeof item.content === 'string' && item.content.trim())
        .map(item => ({ role: item.role, content: item.content.trim().slice(0,12000) }));
      const fallback = await withConversationLock(userId, conversationId, async client => {
        const deleted = await client.query(
          'SELECT 1 FROM orbitx_memory_deleted_conversations WHERE user_id=$1 AND conversation_id=$2',
          [userId, conversationId]
        );
        if (deleted.rowCount) return { rows: [], skippedDeleted: true };
        const existing = await client.query(
          'SELECT role,content FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY id DESC LIMIT 10',
          [userId, conversationId]
        );
        if (existing.rowCount) return { rows: existing.rows.reverse() };
        if (!rows.length) return { rows: [] };
        await client.query(
          'INSERT INTO orbitx_memory_conversations(id,user_id,title) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
          [conversationId, userId, (rows.find(x => x.role === 'user')?.content || 'گفت‌وگو').slice(0,120)]
        );
        const owner = await client.query(
          'SELECT 1 FROM orbitx_memory_conversations WHERE id=$1 AND user_id=$2',
          [conversationId, userId]
        );
        if (!owner.rowCount) throw new Error('Conversation ownership mismatch during context fallback.');
        await client.query(
          'INSERT INTO orbitx_memory_messages(user_id,conversation_id,role,content) SELECT $1,$2,x.role,x.content FROM jsonb_to_recordset($3::jsonb) AS x(role text,content text)',
          [userId, conversationId, JSON.stringify(rows)]
        );
        return { rows };
      });
      recent = fallback.rows;
    }
    const old = oldResult.rows;
    const facts = factsResult.rows;
    const lines = [];
    if (facts.length) lines.push('یادداشت‌های بلندمدت مرتبط:', ...facts.map(x => '- [' + x.category + '; اهمیت ' + x.importance + '/5] ' + x.content));
    if (old.length) lines.push('بخش‌های مرتبط از گفت‌وگوهای قبلی:', ...old.map(x => '- [' + new Date(x.created_at).toISOString() + '] ' + x.role + ': ' + x.content));
    return { recent, context: lines.join('\\n') };
  }
  async function withConversationLock(userId, conversationId, work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [userId + ':' + conversationId]);
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch (_) {}
      throw error;
    } finally { client.release(); }
  }
  async function saveMessage(userId, conversationId, role, content) {
    // The file-delivery hint added by orbitx-file-studio.js is not part of the chat history.
    if (role === 'user') content = String(content).split('\n\n[ORBIT X file delivery:')[0];
    return withConversationLock(userId, conversationId, async client => {
      const deleted = await client.query('SELECT 1 FROM orbitx_memory_deleted_conversations WHERE user_id=$1 AND conversation_id=$2', [userId, conversationId]);
      if (deleted.rowCount) { const error = new Error('Conversation has been deleted.'); error.code = 'ORBITX_CONVERSATION_DELETED'; throw error; }
      await client.query('INSERT INTO orbitx_memory_conversations(id,user_id,title) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET updated_at=now()', [conversationId, userId, role === 'user' ? content.slice(0,120) : 'گفت‌وگو']);
      const result = await client.query('INSERT INTO orbitx_memory_messages(user_id,conversation_id,role,content) VALUES($1,$2,$3,$4) RETURNING id', [userId, conversationId, role, content]);
      return Number(result.rows[0].id);
    });
  }
  async function deleteConversation(userId, conversationId) {
    return withConversationLock(userId, conversationId, async client => {
      const conversation = await client.query('SELECT title FROM orbitx_memory_conversations WHERE user_id=$1 AND id=$2', [userId, conversationId]);
      const messages = await client.query('SELECT role,content FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY id DESC LIMIT 120', [userId, conversationId]);
      await client.query('INSERT INTO orbitx_memory_deleted_conversations(user_id,conversation_id) VALUES($1,$2) ON CONFLICT(user_id,conversation_id) DO UPDATE SET deleted_at=now()', [userId, conversationId]);
      await client.query('DELETE FROM orbitx_memory_conversations WHERE user_id=$1 AND id=$2', [userId, conversationId]);
      return { title: conversation.rows[0]?.title || '', messages: messages.rows.reverse() };
    });
  }
  async function restoreDeletedConversation(userId, conversationId, title, history) {
    const rows = (Array.isArray(history) ? history : []).slice(-120).filter(item => item && ['user','assistant'].includes(item.role) && typeof item.content === 'string')
      .map(item => ({ role: item.role, content: item.content.trim().slice(0,12000) })).filter(item => item.content);
    if (!rows.length) return false;
    return withConversationLock(userId, conversationId, async client => {
      await client.query('DELETE FROM orbitx_memory_deleted_conversations WHERE user_id=$1 AND conversation_id=$2', [userId, conversationId]);
      await client.query('INSERT INTO orbitx_memory_conversations(id,user_id,title) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,updated_at=now() WHERE orbitx_memory_conversations.user_id=EXCLUDED.user_id', [conversationId, userId, String(title || rows.find(item => item.role === 'user')?.content || 'گفت‌وگو').slice(0,120)]);
      const owner = await client.query('SELECT 1 FROM orbitx_memory_conversations WHERE id=$1 AND user_id=$2', [conversationId, userId]);
      if (!owner.rowCount) throw new Error('Conversation ownership mismatch.');
      await client.query('DELETE FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2', [userId, conversationId]);
      await client.query('INSERT INTO orbitx_memory_messages(user_id,conversation_id,role,content) SELECT $1,$2,x.role,x.content FROM jsonb_to_recordset($3::jsonb) AS x(role text,content text)', [userId, conversationId, JSON.stringify(rows)]);
      return true;
    });
  }
  async function maybeCompact(userId, conversationId, client, model) {
    const count = await queryReadOnly("SELECT count(*)::int AS n FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2 AND role='user'", [userId, conversationId]);
    if (!count.rows[0].n || count.rows[0].n % 8 !== 0) return;
    const rows = await queryReadOnly('SELECT role,content FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY id DESC LIMIT 24', [userId, conversationId]);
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
  async function listConversations(userId, limit = 120) {
    const safeLimit = Math.max(1, Math.min(120, Number(limit) || 120));
    const result = await queryReadOnly(
      'SELECT c.id, c.title, c.created_at, c.updated_at, COUNT(m.id)::int AS message_count FROM orbitx_memory_conversations c JOIN orbitx_memory_messages m ON m.user_id=c.user_id AND m.conversation_id=c.id WHERE c.user_id=$1 GROUP BY c.id, c.title, c.created_at, c.updated_at HAVING COUNT(m.id)>0 ORDER BY c.updated_at DESC LIMIT $2',
      [userId, safeLimit]
    );
    return result.rows;
  }
  async function loadConversation(userId, conversationId, limit = 120) {
    const safeLimit = Math.max(1, Math.min(120, Number(limit) || 120));
    const result = await queryReadOnly(
      'SELECT role,content FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY id DESC LIMIT $3',
      [userId, conversationId, safeLimit]
    );
    return result.rows.reverse();
  }
  async function exportData(userId) {
    const results = await Promise.all([
      queryReadOnly('SELECT conversation_id,role,content,created_at FROM orbitx_memory_messages WHERE user_id=$1 ORDER BY id', [userId]),
      queryReadOnly('SELECT category,content,importance,updated_at FROM orbitx_memory_facts WHERE user_id=$1 ORDER BY importance DESC', [userId])
    ]);
    return { messages: results[0].rows, memories: results[1].rows };
  }
  async function erase(userId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('INSERT INTO orbitx_memory_deleted_conversations(user_id,conversation_id) SELECT user_id,id FROM orbitx_memory_conversations WHERE user_id=$1 ON CONFLICT(user_id,conversation_id) DO UPDATE SET deleted_at=now()', [userId]);
      await client.query('DELETE FROM orbitx_memory_conversations WHERE user_id=$1', [userId]);
      await client.query('DELETE FROM orbitx_memory_facts WHERE user_id=$1', [userId]);
      await client.query('COMMIT');
      return true;
    } catch (error) { try { await client.query('ROLLBACK'); } catch (_) {} throw error; }
    finally { client.release(); }
  }
  return { pool, init, identity, bootstrap, isConversationDeleted, loadContext, loadConversation, listConversations, saveMessage, deleteConversation, restoreDeletedConversation, maybeCompact, exportData, erase, get enabled() { return !!pool; }, get usesPooledEndpoint() { return isNeonPooledConnectionString(pooledDatabaseUrl); }, get ready() { return initialized; } };
}
