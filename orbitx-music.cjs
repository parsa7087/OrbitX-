'use strict';
/* ORBIT X Treblo music API. Credentials stay in Render environment variables. */
const { randomUUID } = require('node:crypto');
const API = 'https://api.treblo.com/v1';

class MusicError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

function publicFailure(error) {
  const detail = String(error && error.message || error || '').slice(0, 500);
  if (Number(error && error.status) === 402 || /out of credits|insufficient credits|not enough credits/i.test(detail)) {
    return { code: 'insufficient_credits', message: 'خود API سرویس Treblo درخواست ساخت را با خطای 402 (اعتبار قابل استفاده در دسترس نیست) رد کرده است. در این تلاش task_id برنگشته و ساخت آهنگ شروع نشده؛ این پیام به‌تنهایی نشان نمی‌دهد قبلاً در ORBIT X از Treblo استفاده شده است.', requiredCredits: 100 };
  }
  if (/invalid.*api key|api key.*(?:invalid|not valid|missing)|unauthori[sz]ed|authentication failed/i.test(detail)) {
    return { code: 'provider_auth_failed', message: 'کلید TREBLO_API_KEY توسط سرویس موسیقی پذیرفته نشد؛ نام و اعتبار کلید را در تنظیمات امن Render بررسی کنید.' };
  }
  if (/422|validation|invalid request|lyrics.*fit/i.test(detail)) {
    return { code: 'invalid_music_request', message: 'درخواست ساخت آهنگ با محدودیت‌های Treblo سازگار نیست؛ متن یا تنظیمات آهنگ را کوتاه‌تر و ساده‌تر کنید.' };
  }
  return { code: 'generation_failed', message: 'سرویس Treblo نتوانست آهنگ را بسازد. جزئیات فنی در لاگ امن سرور ثبت شده است.' };
}
async function request(url, options, timeoutMs) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs || 20000) });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof data?.detail === 'string' ? data.detail : (data?.detail ? JSON.stringify(data.detail) : response.statusText);
    throw new MusicError(detail || 'Treblo request failed', response.status);
  }
  return data;
}
const treblo = {
  name: 'treblo',
  ready: () => Boolean(String(process.env.TREBLO_API_KEY || '').trim()),
  headers: extra => ({ Authorization: 'Bearer ' + String(process.env.TREBLO_API_KEY || '').trim(), ...extra }),
  async balance() {
    const data = await request(API + '/credits/balance', { headers: this.headers() });
    const subscription = Number(data && data.num_credits);
    const payg = Number(data && data.num_credits_payg);
    if (!Number.isFinite(subscription) || !Number.isFinite(payg)) return null;
    return Math.max(0, subscription) + Math.max(0, payg);
  },
  async create(input, idempotencyKey) {
    const body = { prompt: input.prompt, output_format: 'mp3', output_bit_rate: 192, instrumental: input.instrumental };
    if (input.lyrics && !input.instrumental) body.lyrics = input.lyrics;
    const options = { method: 'POST', headers: this.headers({ 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey }), body: JSON.stringify(body) };
    let result;
    try { result = await request(API + '/generations/v3', options); }
    catch (error) {
      if (error.status && error.status < 500) throw error;
      result = await request(API + '/generations/v3', options);
    }
    return result.task_id;
  },
  async check(taskId) {
    const status = await request(API + '/generations/status/' + encodeURIComponent(taskId) + '?wait=20', { headers: this.headers() }, 25000);
    if (status !== 'SUCCESS' && status !== 'FAILURE') return { status: 'pending' };
    const result = await request(API + '/generations/' + encodeURIComponent(taskId), { headers: this.headers() });
    return status === 'SUCCESS'
      ? { status: 'done', url: result.song_paths && result.song_paths[0], lyrics: result.lyrics || null }
      : { status: 'failed', error: result.error_message || 'generation failed' };
  }
};

module.exports = function createMusic(options) {
  options = options || {};
  let pool = options.pool;
  function getPool() {
    if (!pool) {
      if (!process.env.DATABASE_URL) throw new MusicError('DATABASE_URL is required for OrbitMusic.', 503);
      const { Pool } = require('pg');
      pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4, idleTimeoutMillis: 30000 });
    }
    return pool;
  }
  const provider = options.primary || treblo;
  const ownerOf = options.ownerOf;
  const number = (key, fallback) => Number(process.env[key] == null ? fallback : process.env[key]);
  const query = (sql, params) => getPool().query(sql, params).then(result => result.rows);
  let schemaPromise;
  function init() {
    if (!schemaPromise) schemaPromise = query(
      'CREATE TABLE IF NOT EXISTS orbitx_songs (' +
      'id uuid PRIMARY KEY, owner text NOT NULL, input jsonb NOT NULL, provider text, task_id text,' +
      'status text NOT NULL, url text, lyrics text, error text, audio bytea,' +
      'created timestamptz NOT NULL DEFAULT now(), started timestamptz NOT NULL DEFAULT now())'
    ).catch(error => { schemaPromise = null; throw error; });
    return schemaPromise;
  }
  async function saveAudio(id, url) {
    if (number('MUSIC_STORE_AUDIO', 1) !== 1) return;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) return;
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length && buffer.length <= 12 * 1024 * 1024) {
        await query('UPDATE orbitx_songs SET audio=$2 WHERE id=$1', [id, buffer]);
      }
    } catch (error) { console.warn('[OrbitMusic] audio cache skipped:', error.message); }
  }
  async function start(job) {
    if (!provider.ready()) {
      await query("UPDATE orbitx_songs SET status='failed',error=$2 WHERE id=$1", [job.id, 'Treblo API key is not configured']);
      return;
    }
    try {
      const taskId = await provider.create(job.input, job.id + '-' + provider.name);
      if (!taskId) throw new Error('Treblo did not return a task ID.');
      await query("UPDATE orbitx_songs SET provider=$2,task_id=$3,status='pending',started=now(),error=NULL WHERE id=$1", [job.id, provider.name, taskId]);
    } catch (error) {
      const failure = publicFailure(error);
      console.error('[OrbitMusic] generation start failed:', { provider: provider.name, httpStatus: Number(error && error.status) || null, code: failure.code, message: String(error && error.message || 'provider error').slice(0, 240) });
      await query("UPDATE orbitx_songs SET provider=$2,status='failed',error=$3 WHERE id=$1", [job.id, provider.name, String(error.message || 'provider error').slice(0, 500)]);
    }
  }
  const active = new Map();
  async function refresh(job) {
    if (active.has(job.id)) return active.get(job.id);
    const task = (async () => {
      if (!job.task_id || job.provider !== provider.name) return;
      let result;
      try { result = await provider.check(job.task_id); }
      catch (error) { console.warn('[OrbitMusic] status check failed:', error.message); return; }
      if (result.status === 'done' && result.url) {
        await query("UPDATE orbitx_songs SET status='done',url=$2,lyrics=$3 WHERE id=$1", [job.id, result.url, result.lyrics]);
        await saveAudio(job.id, result.url);
      } else if (result.status === 'failed') {
        await query("UPDATE orbitx_songs SET status='failed',error=$2 WHERE id=$1", [job.id, String(result.error || 'generation failed').slice(0, 500)]);
      } else if (Date.now() - new Date(job.started).getTime() > 25 * 60 * 1000) {
        await query("UPDATE orbitx_songs SET status='failed',error='timeout' WHERE id=$1", [job.id]);
      }
    })().finally(() => active.delete(job.id));
    active.set(job.id, task);
    return task;
  }
  const getJob = id => query(
    'SELECT id,input,provider,task_id,status,url,lyrics,error,started FROM orbitx_songs WHERE id=$1', [id]
  ).then(rows => rows[0]);
  function sendJson(res, status, value) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(value));
  }
  async function readBody(req) {
    if (req.body && typeof req.body === 'object') return req.body;
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 50000) throw new MusicError('Request too large', 413);
    }
    try { return JSON.parse(raw || '{}'); } catch (_) { throw new MusicError('Invalid JSON', 400); }
  }
  async function handler(req, res, next) {
    const path = String(req.originalUrl || req.url || '').split('?')[0];
    const match = path.match(/^\/api\/music(?:\/([0-9a-f-]{36})(\/audio)?)?\/?$/i);
    if (!match) { if (next) next(); return false; }
    try {
      await init();
      if (req.method === 'POST' && !match[1]) {
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) return sendJson(res, 403, { error: 'forbidden' }), true;
        const body = await readBody(req);
        const input = {
          prompt: String(body.prompt || '').trim().slice(0, 2000),
          lyrics: String(body.lyrics || '').trim().slice(0, 5000),
          instrumental: body.instrumental === true || /(instrumental|without vocals?|no vocals?|بی[\s\u200c-]?کلام|بدون[\s\u200c-]?کلام|فقط ساز|بی[\s\u200c-]?آواز)/i.test(String(body.prompt || ''))
        };
        if (!input.prompt) return sendJson(res, 400, { error: 'prompt_required' }), true;
        if (!provider.ready()) return sendJson(res, 503, { error: 'music_provider_not_configured', message: 'کلید Treblo در تنظیمات امن Render ثبت نشده است.' }), true;
        if (provider.name === 'treblo' && typeof provider.balance === 'function') {
          try {
            const availableCredits = await provider.balance();
            console.info('[OrbitMusic] Treblo credit preflight:', { availableCredits, requiredCredits: 100 });
            if (availableCredits !== null && availableCredits < 100) {
              const failure = publicFailure('Out of credits');
              return sendJson(res, 402, { error: failure.code, message: failure.message, requiredCredits: failure.requiredCredits, availableCredits }), true;
            }
          } catch (error) {
            if (Number(error && error.status) === 402) {
              const failure = publicFailure(error);
              return sendJson(res, 402, { error: failure.code, message: failure.message, requiredCredits: failure.requiredCredits }), true;
            }
            console.warn('[OrbitMusic] Treblo credit preflight unavailable; provider response will decide:', { status: Number(error && error.status) || null, message: String(error && error.message || 'unknown').slice(0, 240) });
          }
        }
        const owner = String(ownerOf ? await ownerOf(req) : (req.ip || req.socket.remoteAddress || 'unknown')).slice(0, 160);
        const rows = await query(
          "SELECT count(*) FILTER (WHERE owner=$1)::int AS mine,count(*)::int AS total FROM orbitx_songs WHERE created>now()-interval '1 day'",
          [owner]
        );
        if (rows[0].mine >= number('MUSIC_DAILY_LIMIT', 5) || rows[0].total >= number('MUSIC_GLOBAL_DAILY', 50)) {
          return sendJson(res, 429, { error: 'daily_limit' }), true;
        }
        await query(
          'UPDATE orbitx_songs SET audio=NULL WHERE audio IS NOT NULL AND created < now() - make_interval(days => $1)',
          [number('MUSIC_KEEP_DAYS', 14)]
        );
        const id = randomUUID();
        await query("INSERT INTO orbitx_songs(id,owner,input,status) VALUES($1,$2,$3,'pending')", [id, owner, JSON.stringify(input)]);
        await start({ id, input });
        return sendJson(res, 202, { id }), true;
      }
      if (req.method !== 'GET' || !match[1]) return sendJson(res, 405, { error: 'method_not_allowed' }), true;
      let job = await getJob(match[1]);
      if (!job) return sendJson(res, 404, { error: 'not_found' }), true;
      if (match[2]) {
        const rows = await query('SELECT audio,url FROM orbitx_songs WHERE id=$1', [job.id]);
        const saved = rows[0];
        if (!saved.audio) {
          if (!saved.url) return sendJson(res, 404, { error: 'audio_not_ready' }), true;
          res.writeHead(302, { Location: saved.url, 'Cache-Control': 'no-store' });
          res.end();
          return true;
        }
        const size = saved.audio.length;
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
        let from = 0, to = size - 1, code = 200;
        if (range && (range[1] || range[2])) {
          if (range[1]) { from = Number(range[1]); if (range[2]) to = Math.min(Number(range[2]), to); }
          else from = Math.max(0, size - Number(range[2]));
          if (from > to || from >= size) { res.writeHead(416, { 'Content-Range': 'bytes */' + size }); res.end(); return true; }
          code = 206;
        }
        res.writeHead(code, { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Content-Length': to - from + 1,
          ...(code === 206 ? { 'Content-Range': 'bytes ' + from + '-' + to + '/' + size } : {}) });
        res.end(saved.audio.subarray(from, to + 1));
        return true;
      }
      if (job.status === 'pending') { await refresh(job); job = await getJob(job.id); }
      const failure = job.status === 'failed' ? publicFailure(job.error) : null;
      return sendJson(res, 200, {
        id: job.id, status: job.status, provider: job.provider, lyrics: job.lyrics,
        audio: job.status === 'done' ? '/api/music/' + job.id + '/audio' : null,
        error: failure ? failure.code : null,
        message: failure ? failure.message : null,
        ...(failure && failure.requiredCredits ? { requiredCredits: failure.requiredCredits } : {})
      }), true;
    } catch (error) {
      console.error('[OrbitMusic] request failed:', error.message);
      if (!res.headersSent) sendJson(res, error.status === 400 || error.status === 413 || error.status === 503 ? error.status : 500, { error: 'server_error' });
      return true;
    }
  }
  return { handler };
};
