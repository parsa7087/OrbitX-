'use strict';
/* ORBIT X OpenSoundBox music API adapter. Credentials stay in Render environment variables. */
const { randomUUID } = require('node:crypto');
const API = 'https://opensoundbox.com/api/v1';
const MAX_AUDIO_BYTES = 12 * 1024 * 1024;
const AUDIO_HOSTS = new Set(['opensoundbox.com', 'opensoundbox.ru']);

class MusicError extends Error {
  constructor(message, status, code, requestId) {
    super(message);
    this.status = status;
    this.code = code || '';
    this.requestId = requestId || '';
  }
}

function unpackError(error) {
  if (typeof error === 'string') {
    try { return unpackError(JSON.parse(error)); } catch (_) { return { message: error }; }
  }
  if (!error || typeof error !== 'object') return { message: String(error || '') };
  return error.error && typeof error.error === 'object' ? error.error : error;
}

function publicFailure(error) {
  const item = unpackError(error);
  const code = String(item.code || error?.code || '').toLowerCase();
  const status = Number(item.status || error?.status || 0);
  const detail = String(item.message || error?.message || '').slice(0, 500);

  if (code === 'daily_quota_exceeded') {
    return { code, message: 'سهمیه رایگان روزانه OpenSoundBox برای حساب متصل‌شده تمام شده است؛ پس از بازشدن پنجره ۲۴ ساعته دوباره امتحان کنید.' };
  }
  if (code === 'song_in_progress') {
    return { code: 'provider_busy', message: 'یک آهنگ دیگر با کلید OpenSoundBox در حال ساخت است؛ پس از آماده‌شدن آن دوباره درخواست بدهید.' };
  }
  if (code === 'rate_limited' || status === 429) {
    return { code: 'provider_rate_limited', message: 'OpenSoundBox موقتاً تعداد درخواست‌ها را محدود کرده است؛ کمی بعد دوباره تلاش کنید.' };
  }
  if (code === 'service_paused' || status === 503) {
    return { code: 'service_paused', message: 'سرویس OpenSoundBox موقتاً در حال توقف یا شلوغی است؛ کمی بعد دوباره تلاش کنید.' };
  }
  if (code === 'unauthorized' || code === 'key_revoked' || status === 401) {
    return { code: 'provider_auth_failed', message: 'کلید OPENSOUNDBOX_API_KEY توسط سرویس پذیرفته نشد؛ آن را در تنظیمات امن Render بررسی کنید.' };
  }
  if (code === 'content_rejected' || status === 422) {
    return { code: 'content_rejected', message: 'متن ترانه با قوانین OpenSoundBox سازگار نیست؛ فقط متن تازه و مجاز ارسال کنید.' };
  }
  if (['invalid_json', 'invalid_input', 'invalid_duration', 'invalid_idempotency_key', 'payload_too_large', 'idempotency_conflict'].includes(code) || status === 400 || status === 409 || status === 413) {
    return { code: 'invalid_music_request', message: 'درخواست آهنگ با محدودیت‌های OpenSoundBox سازگار نیست؛ متن و تنظیمات را بررسی کنید.' };
  }
  return {
    code: code || 'generation_failed',
    message: detail || 'OpenSoundBox نتوانست آهنگ را بسازد؛ جزئیات فنی در لاگ امن سرور ثبت شده است.'
  };
}

function safeAudioUrl(value) {
  let url;
  try { url = new URL(String(value || '')); } catch (_) { throw new MusicError('OpenSoundBox returned an invalid audio URL.', 502, 'invalid_audio_url'); }
  if (url.protocol !== 'https:' || !AUDIO_HOSTS.has(url.hostname.toLowerCase())) {
    throw new MusicError('OpenSoundBox returned an untrusted audio URL.', 502, 'invalid_audio_url');
  }
  return url.toString();
}

async function downloadAudio(value) {
  const trustedUrl = safeAudioUrl(value);
  const response = await fetch(trustedUrl, {
    headers: { Accept: 'audio/mpeg, audio/*;q=0.9, application/octet-stream;q=0.5' },
    signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) throw new MusicError('OpenSoundBox audio download failed.', 502, 'audio_download_failed');
  const finalUrl = response.url ? new URL(response.url) : new URL(trustedUrl);
  if (finalUrl.protocol !== 'https:' || !AUDIO_HOSTS.has(finalUrl.hostname.toLowerCase())) {
    throw new MusicError('OpenSoundBox redirected to an untrusted audio host.', 502, 'invalid_audio_url');
  }
  const declaredSize = Number(response.headers?.get?.('content-length') || 0);
  if (declaredSize > MAX_AUDIO_BYTES) throw new MusicError('Audio file exceeds the archive limit.', 413, 'audio_too_large');
  const type = String(response.headers?.get?.('content-type') || 'audio/mpeg').toLowerCase().split(';')[0];
  if (type && !/^audio\//.test(type) && type !== 'application/octet-stream') {
    throw new MusicError('OpenSoundBox returned a non-audio file.', 502, 'invalid_audio_content_type');
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_AUDIO_BYTES) {
    throw new MusicError('Audio file is empty or exceeds the archive limit.', 413, 'audio_too_large');
  }
  return { buffer, contentType: type.startsWith('audio/') ? type : 'audio/mpeg' };
}

async function request(path, options = {}, timeoutMs = 20000) {
  const key = String(process.env.OPENSOUNDBOX_API_KEY || '').trim();
  if (!key) throw new MusicError('OPENSOUNDBOX_API_KEY is not configured.', 503, 'music_provider_not_configured');
  const response = await fetch(API + path, {
    ...options,
    headers: {
      Accept: 'application/json',
      Authorization: 'Bearer ' + key,
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const item = unpackError(data);
    throw new MusicError(
      item.message || ('OpenSoundBox request failed with HTTP ' + response.status),
      response.status,
      item.code,
      item.request_id
    );
  }
  return data;
}

const openSoundBox = {
  name: 'opensoundbox',
  ready: () => Boolean(String(process.env.OPENSOUNDBOX_API_KEY || '').trim()),
  async create(input, idempotencyKey) {
    const body = {};
    if (input.lyrics) body.lyrics = input.lyrics;
    else body.prompt = input.prompt;
    body.style = input.style || 'auto';
    body.voice = input.voice || 'auto';
    body.duration_seconds = input.durationSeconds || 60;
    if (input.language) body.language = input.language;
    if (input.title) body.title = input.title;
    if (input.soundDescription) body.sound_description = input.soundDescription;

    const result = await request('/songs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey
      },
      body: JSON.stringify(body)
    }, 30000);

    const id = String(result.id || '');
    if (!/^[a-f0-9]{20}$/i.test(id)) {
      throw new MusicError('OpenSoundBox did not return a valid song ID.', 502, 'invalid_provider_response');
    }
    return id;
  },
  async check(songId) {
    const result = await request('/songs/' + encodeURIComponent(songId), {}, 25000);
    if (result.status === 'ready') {
      if (!result.audio_url) return { status: 'failed', error: { code: 'audio_missing', message: 'OpenSoundBox marked the song ready but did not return an audio URL.' } };
      return { status: 'done', url: safeAudioUrl(result.audio_url), lyrics: null };
    }
    if (result.status === 'failed') {
      const item = unpackError(result.error || {});
      return {
        status: 'failed',
        error: {
          code: item.code || 'generation_failed',
          message: item.message || 'OpenSoundBox could not finish this song.'
        }
      };
    }
    if (!['writing_lyrics', 'queued', 'singing'].includes(String(result.status || ''))) {
      throw new MusicError('OpenSoundBox returned an unknown song status.', 502, 'invalid_provider_response');
    }
    return { status: 'pending' };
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
  const provider = options.primary || openSoundBox;
  const ownerOf = options.ownerOf;
  const number = (key, fallback) => {
    const value = Number(process.env[key] == null ? fallback : process.env[key]);
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
  };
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
    if (String(process.env.MUSIC_STORE_AUDIO == null ? '1' : process.env.MUSIC_STORE_AUDIO).trim() === '0') return;
    try {
      const downloaded = await downloadAudio(url);
      await query('UPDATE orbitx_songs SET audio=$2 WHERE id=$1', [id, downloaded.buffer]);
    } catch (error) {
      console.warn('[OrbitMusic] OpenSoundBox audio archive skipped:', String(error?.message || error).slice(0, 220));
    }
  }

  async function start(job) {
    try {
      const taskId = await provider.create(job.input, job.id + '-opensoundbox');
      if (!taskId) throw new MusicError('OpenSoundBox did not return a song ID.', 502, 'invalid_provider_response');
      await query(
        "UPDATE orbitx_songs SET provider=$2,task_id=$3,status='pending',started=now(),error=NULL WHERE id=$1",
        [job.id, provider.name, taskId]
      );
    } catch (error) {
      const failure = publicFailure(error);
      console.error('[OrbitMusic] OpenSoundBox generation start failed:', {
        provider: provider.name,
        httpStatus: Number(error?.status) || null,
        code: failure.code,
        requestId: String(error?.requestId || '').slice(0, 80)
      });
      await query(
        "UPDATE orbitx_songs SET provider=$2,status='failed',error=$3 WHERE id=$1",
        [job.id, provider.name, JSON.stringify(failure)]
      );
    }
  }

  const active = new Map();
  async function refresh(job) {
    if (active.has(job.id)) return active.get(job.id);
    const task = (async () => {
      if (!job.task_id || job.provider !== provider.name) return;
      let result;
      try { result = await provider.check(job.task_id); }
      catch (error) {
        const status = Number(error?.status) || 0;
        if ([400, 401, 403, 404, 405, 409, 422].includes(status) || ['invalid_provider_response', 'invalid_audio_url', 'invalid_audio_content_type', 'audio_missing'].includes(String(error?.code || ''))) {
          const failure = publicFailure(error);
          await query("UPDATE orbitx_songs SET status='failed',error=$2 WHERE id=$1", [job.id, JSON.stringify(failure)]);
        } else {
          console.warn('[OrbitMusic] OpenSoundBox status check temporarily failed:', {
            status,
            code: String(error?.code || '').slice(0, 80)
          });
        }
        return;
      }
      if (result.status === 'done' && result.url) {
        await query("UPDATE orbitx_songs SET status='done',url=$2,lyrics=$3,error=NULL WHERE id=$1", [job.id, result.url, result.lyrics]);
        await saveAudio(job.id, result.url);
      } else if (result.status === 'failed') {
        const failure = publicFailure(result.error || 'generation_failed');
        await query("UPDATE orbitx_songs SET status='failed',error=$2 WHERE id=$1", [job.id, JSON.stringify(failure)]);
      } else if (Date.now() - new Date(job.started).getTime() > 25 * 60 * 1000) {
        const failure = { code: 'generation_timeout', message: 'ساخت آهنگ بیش از زمان مجاز طول کشید؛ دوباره تلاش کنید.' };
        await query("UPDATE orbitx_songs SET status='failed',error=$2 WHERE id=$1", [job.id, JSON.stringify(failure)]);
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
      if (raw.length > 50000) throw new MusicError('Request too large', 413, 'payload_too_large');
    }
    try { return JSON.parse(raw || '{}'); } catch (_) { throw new MusicError('Invalid JSON', 400, 'invalid_json'); }
  }

  async function handler(req, res, next) {
    const path = String(req.originalUrl || req.url || '').split('?')[0];
    const match = path.match(/^\/api\/music(?:\/([0-9a-f-]{36})(\/audio)?)?\/?$/i);
    if (!match) { if (next) next(); return false; }

    try {
      await init();

      if (req.method === 'POST' && !match[1]) {
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) {
          sendJson(res, 403, { error: 'forbidden', code: 'MUSIC_ORIGIN_REJECTED' });
          return true;
        }

        const body = await readBody(req);
        const prompt = String(body.prompt || '').trim();
        const lyrics = String(body.lyrics || '').trim();
        const instrumental = body.instrumental === true || /(instrumental|without vocals?|no vocals?|بی[\s\u200c-]?کلام|بدون[\s\u200c-]?کلام|فقط ساز|بی[\s\u200c-]?آواز)/i.test(prompt);

        if (instrumental) {
          sendJson(res, 422, {
            error: 'instrumental_not_supported',
            message: 'OpenSoundBox فقط آهنگ‌های دارای وکال می‌سازد؛ برای موسیقی بی‌کلام از موتور پشتیبان ORBIT X استفاده می‌شود.'
          });
          return true;
        }
        if (lyrics && (lyrics.length < 20 || lyrics.length > 3000)) {
          sendJson(res, 400, { error: 'invalid_music_request', message: 'متن ترانه باید بین ۲۰ تا ۳۰۰۰ نویسه باشد.' });
          return true;
        }
        if (!lyrics && (prompt.length < 5 || prompt.length > 600)) {
          sendJson(res, 400, { error: 'invalid_music_request', message: 'توضیح آهنگ باید بین ۵ تا ۶۰۰ نویسه باشد؛ برای متن طولانی‌تر، متن ترانه را در بخش lyrics ارسال کنید.' });
          return true;
        }
        if (!provider.ready()) {
          sendJson(res, 503, {
            error: 'music_provider_not_configured',
            message: 'کلید OPENSOUNDBOX_API_KEY در تنظیمات امن Render ثبت نشده است.'
          });
          return true;
        }

        const allowedStyles = new Set(['auto', 'pop', 'rock', 'hiphop', 'rnb', 'country', 'edm', 'poppunk', 'indie', 'lofi', 'kids', 'ballad', 'chanson', 'lullaby', 'folk', 'jazz', 'custom']);
        const allowedVoices = new Set(['auto', 'male', 'female', 'duet']);
        const allowedLanguages = new Set(['ar', 'az', 'bg', 'bn', 'ca', 'cs', 'da', 'de', 'el', 'en', 'es', 'fa', 'fi', 'fr', 'he', 'hi', 'hr', 'ht', 'hu', 'id', 'is', 'it', 'ja', 'ko', 'la', 'lt', 'ms', 'ne', 'nl', 'no', 'pa', 'pl', 'pt', 'ro', 'ru', 'sa', 'sk', 'sr', 'sv', 'sw', 'ta', 'te', 'th', 'tl', 'tr', 'uk', 'ur', 'vi', 'yue', 'zh']);
        const requestedStyle = String(body.style || 'auto').toLowerCase();
        const requestedVoice = String(body.voice || 'auto').toLowerCase();
        const durationSeconds = Number(body.duration_seconds || 60);
        const style = allowedStyles.has(requestedStyle) ? requestedStyle : 'auto';
        const voice = allowedVoices.has(requestedVoice) ? requestedVoice : 'auto';
        if (!Number.isInteger(durationSeconds) || durationSeconds < 45 || durationSeconds > 120 || durationSeconds % 15 !== 0) {
          sendJson(res, 400, { error: 'invalid_music_request', message: 'مدت آهنگ باید ۴۵ تا ۱۲۰ ثانیه و مضربی از ۱۵ باشد.' });
          return true;
        }
        const requestedLanguage = String(body.language || '').toLowerCase();
        const language = requestedLanguage && allowedLanguages.has(requestedLanguage)
          ? requestedLanguage
          : (lyrics && /[\u0600-\u06ff]/u.test(lyrics) ? 'fa' : '');
        const soundDescription = String(body.sound_description || '').trim().slice(0, 200);
        if (style === 'custom' && !soundDescription) {
          sendJson(res, 400, { error: 'invalid_music_request', message: 'برای سبک custom باید sound_description نیز مشخص شود.' });
          return true;
        }

        const input = {
          prompt: lyrics ? '' : prompt,
          lyrics,
          style,
          voice,
          durationSeconds,
          language,
          title: String(body.title || '').trim().slice(0, 80),
          soundDescription
        };

        const owner = String(ownerOf ? await ownerOf(req) : (req.ip || req.socket?.remoteAddress || 'unknown')).slice(0, 160);
        const rows = await query(
          "SELECT count(*) FILTER (WHERE owner=$1 AND status IN ('pending','done'))::int AS mine," +
          "count(*) FILTER (WHERE status IN ('pending','done'))::int AS total " +
          "FROM orbitx_songs WHERE created>now()-interval '1 day'",
          [owner]
        );
        if (rows[0].mine >= number('MUSIC_DAILY_LIMIT', 10) || rows[0].total >= number('MUSIC_GLOBAL_DAILY', 10)) {
          sendJson(res, 429, { error: 'daily_limit', message: 'سقف روزانه ساخت آهنگ در ORBIT X تکمیل شده است.' });
          return true;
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

      if (req.method !== 'GET' || !match[1]) {
        sendJson(res, 405, { error: 'method_not_allowed', code: 'METHOD_NOT_ALLOWED' });
        return true;
      }

      let job = await getJob(match[1]);
      if (!job) {
        sendJson(res, 404, { error: 'not_found' });
        return true;
      }

      if (match[2]) {
        const rows = await query('SELECT audio,url FROM orbitx_songs WHERE id=$1', [job.id]);
        const saved = rows[0];
        let audioBytes = saved.audio;
        if (!audioBytes && !saved.url) {
          sendJson(res, 404, { error: 'audio_not_ready' });
          return true;
        }
        if (!audioBytes && job.provider === 'opensoundbox') {
          const downloaded = await downloadAudio(saved.url);
          audioBytes = downloaded.buffer;
          await query('UPDATE orbitx_songs SET audio=$2 WHERE id=$1', [job.id, audioBytes]);
        } else if (!audioBytes && saved.url) {
          // Keep older external-provider song links playable; new OpenSoundBox output is always proxied.
          let target;
          try {
            target = new URL(saved.url);
            if (target.protocol !== 'https:') throw new Error('insecure audio URL');
          } catch (_) {
            sendJson(res, 502, { error: 'audio_unavailable' });
            return true;
          }
          res.writeHead(302, { Location: target.toString(), 'Cache-Control': 'no-store' });
          res.end();
          return true;
        }

        const size = audioBytes.length;
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
        let from = 0, to = size - 1, code = 200;
        if (range && (range[1] || range[2])) {
          if (range[1]) { from = Number(range[1]); if (range[2]) to = Math.min(Number(range[2]), to); }
          else from = Math.max(0, size - Number(range[2]));
          if (from > to || from >= size) {
            res.writeHead(416, { 'Content-Range': 'bytes */' + size });
            res.end();
            return true;
          }
          code = 206;
        }
        res.writeHead(code, {
          'Content-Type': 'audio/mpeg',
          'Accept-Ranges': 'bytes',
          'Content-Length': to - from + 1,
          ...(code === 206 ? { 'Content-Range': 'bytes ' + from + '-' + to + '/' + size } : {})
        });
        res.end(audioBytes.subarray(from, to + 1));
        return true;
      }

      if (job.status === 'pending') {
        await refresh(job);
        job = await getJob(job.id);
      }
      const failure = job.status === 'failed' ? publicFailure(job.error) : null;
      return sendJson(res, 200, {
        id: job.id,
        status: job.status,
        provider: job.provider,
        lyrics: job.lyrics,
        audio: job.status === 'done' ? '/api/music/' + job.id + '/audio' : null,
        error: failure ? failure.code : null,
        message: failure ? failure.message : null
      }), true;
    } catch (error) {
      console.error('[OrbitMusic] request failed:', String(error?.message || error).slice(0, 240));
      if (!res.headersSent) sendJson(res, error.status === 400 || error.status === 413 || error.status === 503 ? error.status : 500, {
        error: 'server_error',
        code: error.code || 'MUSIC_SERVER_ERROR'
      });
      return true;
    }
  }

  return { handler };
};
