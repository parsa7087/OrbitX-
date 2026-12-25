import assert from 'node:assert/strict';
import createMusic from '../orbitx-music.cjs';

const API = 'https://opensoundbox.com/api/v1';
const SONG_ID = '0123456789abcdefabcd';
const AUDIO_URL = 'https://opensoundbox.com/audio/test-song.mp3';

function jsonResponse(status, value) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    headers: { get: name => name.toLowerCase() === 'content-type' ? 'application/json' : null },
    async json() { return value; }
  };
}

function audioResponse() {
  const bytes = new TextEncoder().encode('ID3-orbitx-test-mp3');
  return {
    ok: true,
    status: 200,
    url: AUDIO_URL,
    headers: { get: name => name.toLowerCase() === 'content-length' ? String(bytes.byteLength) : 'audio/mpeg' },
    async arrayBuffer() { return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength); }
  };
}

function makePool() {
  const jobs = new Map();
  return {
    jobs,
    async query(sql, params = []) {
      const q = String(sql).replace(/\s+/g, ' ').trim();
      if (q.startsWith('CREATE TABLE IF NOT EXISTS orbitx_songs')) return { rows: [] };
      if (q.startsWith('SELECT count(*) FILTER')) return { rows: [{ mine: 0, total: 0 }] };
      if (q.startsWith('UPDATE orbitx_songs SET audio=NULL')) return { rows: [] };
      if (q.startsWith('INSERT INTO orbitx_songs')) {
        jobs.set(params[0], {
          id: params[0], owner: params[1], input: JSON.parse(params[2]),
          provider: null, task_id: null, status: 'pending', url: null,
          lyrics: null, error: null, audio: null, started: new Date().toISOString()
        });
        return { rows: [] };
      }
      if (q.startsWith("UPDATE orbitx_songs SET provider=$2,status='failed',error=$3 WHERE id=$1")) {
        const job = jobs.get(params[0]);
        Object.assign(job, { provider: params[1], status: 'failed', error: params[2] });
        return { rows: [] };
      }
      if (q.startsWith("UPDATE orbitx_songs SET provider=$2,task_id=$3,status='pending'")) {
        const job = jobs.get(params[0]);
        Object.assign(job, { provider: params[1], task_id: params[2], status: 'pending', started: new Date().toISOString(), error: null });
        return { rows: [] };
      }
      if (q.startsWith("UPDATE orbitx_songs SET status='done',url=$2,lyrics=$3,error=NULL WHERE id=$1")) {
        const job = jobs.get(params[0]);
        Object.assign(job, { status: 'done', url: params[1], lyrics: params[2] });
        return { rows: [] };
      }
      if (q.startsWith('UPDATE orbitx_songs SET audio=$2 WHERE id=$1')) {
        const job = jobs.get(params[0]);
        job.audio = params[1];
        return { rows: [] };
      }
      if (q.startsWith('SELECT id,input,provider,task_id,status,url,lyrics,error,started FROM orbitx_songs WHERE id=$1')) {
        const job = jobs.get(params[0]);
        return { rows: job ? [{ ...job }] : [] };
      }
      if (q.startsWith('SELECT audio,url FROM orbitx_songs WHERE id=$1')) {
        const job = jobs.get(params[0]);
        return { rows: job ? [{ audio: job.audio, url: job.url }] : [] };
      }
      throw new Error('Unexpected SQL in OpenSoundBox check: ' + q);
    }
  };
}

async function invoke(api, url, method, body) {
  const response = {
    statusCode: 0, headers: {}, headersSent: false,
    writeHead(status, headers) { this.statusCode = status; this.headers = headers || {}; },
    end(value) { this.body = value; this.headersSent = true; }
  };
  await api.handler({
    originalUrl: url,
    url,
    method,
    headers: { host: 'orbit-x-ai.onrender.com', origin: 'https://orbit-x-ai.onrender.com' },
    body,
    ip: '127.0.0.1',
    socket: { remoteAddress: '127.0.0.1' }
  }, response, () => {});
  return {
    ...response,
    json: typeof response.body === 'string' ? JSON.parse(response.body) : null
  };
}

const oldFetch = globalThis.fetch;
const oldKey = process.env.OPENSOUNDBOX_API_KEY;
const oldStoreAudio = process.env.MUSIC_STORE_AUDIO;
const oldError = console.error;
const oldWarn = console.warn;
let providerMode = 'success';
let createBody = null;
let createHeaders = null;
let apiCalls = [];

globalThis.fetch = async (url, options = {}) => {
  const target = String(url);
  apiCalls.push({ url: target, method: options.method || 'GET' });
  if (target === API + '/songs' && options.method === 'POST') {
    createBody = JSON.parse(options.body);
    createHeaders = options.headers;
    if (providerMode === 'quota') {
      return jsonResponse(429, { error: { code: 'daily_quota_exceeded', message: 'Daily quota reached.' } });
    }
    if (providerMode === 'unauthorized') {
      return jsonResponse(401, { error: { code: 'unauthorized', message: 'Wrong API key.' } });
    }
    return jsonResponse(202, { id: SONG_ID, status: 'queued' });
  }
  if (target === API + '/songs/' + SONG_ID && (!options.method || options.method === 'GET')) {
    return jsonResponse(200, {
      id: SONG_ID,
      status: 'ready',
      audio_url: AUDIO_URL,
      duration_seconds: 60,
      language: 'en'
    });
  }
  if (target === AUDIO_URL) return audioResponse();
  throw new Error('Unexpected OpenSoundBox network request: ' + target);
};

try {
  process.env.OPENSOUNDBOX_API_KEY = 'osb_test_key';
  process.env.MUSIC_STORE_AUDIO = '1';
  console.error = () => {};
  console.warn = () => {};

  // A normal request must use the official REST endpoint, server-side bearer key and idempotency key.
  {
    const pool = makePool();
    const api = createMusic({ pool, ownerOf: () => 'qa-owner' });
    apiCalls = [];
    createBody = null;
    const queued = await invoke(api, '/api/music', 'POST', {
      prompt: 'A warm indie pop song about finishing a difficult project',
      style: 'indie',
      voice: 'female',
      duration_seconds: 60
    });
    assert.equal(queued.statusCode, 202);
    assert.ok(queued.json.id);
    assert.equal(createBody.prompt, 'A warm indie pop song about finishing a difficult project');
    assert.equal(createBody.style, 'indie');
    assert.equal(createBody.voice, 'female');
    assert.equal(createBody.duration_seconds, 60);
    assert.equal(createHeaders.Authorization, 'Bearer osb_test_key');
    assert.match(createHeaders['Idempotency-Key'], /^[a-f0-9-]+-opensoundbox$/);
    assert.ok(apiCalls.some(call => call.url === API + '/songs'));

    const complete = await invoke(api, '/api/music/' + queued.json.id, 'GET');
    assert.equal(complete.statusCode, 200);
    assert.equal(complete.json.status, 'done');
    assert.equal(complete.json.provider, 'opensoundbox');
    assert.equal(complete.json.audio, '/api/music/' + queued.json.id + '/audio');
    assert.ok(pool.jobs.get(queued.json.id).audio, 'MP3 bytes must be archived in the database');

    const audio = await invoke(api, '/api/music/' + queued.json.id + '/audio', 'GET');
    assert.equal(audio.statusCode, 200);
    assert.equal(audio.headers['Content-Type'], 'audio/mpeg');
    assert.ok(Buffer.isBuffer(audio.body));
  }

  // Persian custom lyrics are submitted as lyrics and explicitly tagged with language=fa.
  {
    const pool = makePool();
    const api = createMusic({ pool, ownerOf: () => 'qa-owner' });
    createBody = null;
    const lyrics = '[Verse]\nامشب از راه دور به فردا می‌رسیم\nبا امید تازه دوباره برمی‌خیزیم\n\n[Chorus]\nراه روشن است و دل ما بیدار است';
    const queued = await invoke(api, '/api/music', 'POST', { lyrics, duration_seconds: 60 });
    assert.equal(queued.statusCode, 202);
    assert.equal(createBody.lyrics, lyrics);
    assert.equal(createBody.language, 'fa');
    assert.equal(Object.hasOwn(createBody, 'prompt'), false);
  }

  // If eager archival is disabled, the same-origin audio route proxies and then stores the MP3.
  {
    process.env.MUSIC_STORE_AUDIO = '0';
    providerMode = 'success';
    const pool = makePool();
    const api = createMusic({ pool, ownerOf: () => 'qa-owner' });
    const queued = await invoke(api, '/api/music', 'POST', { prompt: 'A song about a bright new morning' });
    const complete = await invoke(api, '/api/music/' + queued.json.id, 'GET');
    assert.equal(complete.json.status, 'done');
    assert.equal(pool.jobs.get(queued.json.id).audio, null);
    const streamed = await invoke(api, '/api/music/' + queued.json.id + '/audio', 'GET');
    assert.equal(streamed.statusCode, 200);
    assert.equal(streamed.headers['Content-Type'], 'audio/mpeg');
    assert.ok(Buffer.isBuffer(streamed.body));
    assert.ok(pool.jobs.get(queued.json.id).audio, 'same-origin audio proxy must persist MP3 bytes for later playback');
  }
  process.env.MUSIC_STORE_AUDIO = '1';

  // OpenSoundBox daily quota is surfaced as a stable error and does not lose the local job record.
  {
    providerMode = 'quota';
    const pool = makePool();
    const api = createMusic({ pool, ownerOf: () => 'qa-owner' });
    const queued = await invoke(api, '/api/music', 'POST', { prompt: 'A short song about a bright new morning' });
    assert.equal(queued.statusCode, 202);
    const failed = await invoke(api, '/api/music/' + queued.json.id, 'GET');
    assert.equal(failed.json.status, 'failed');
    assert.equal(failed.json.error, 'daily_quota_exceeded');
  }

  // Invalid provider credentials remain distinguishable from exhausted free quota.
  {
    providerMode = 'unauthorized';
    const pool = makePool();
    const api = createMusic({ pool, ownerOf: () => 'qa-owner' });
    const queued = await invoke(api, '/api/music', 'POST', { prompt: 'A short song about a bright new morning' });
    const failed = await invoke(api, '/api/music/' + queued.json.id, 'GET');
    assert.equal(failed.json.error, 'provider_auth_failed');
  }

  // Instrumental requests are never silently sent to a sung-vocals-only service.
  {
    providerMode = 'success';
    const pool = makePool();
    const api = createMusic({ pool, ownerOf: () => 'qa-owner' });
    const before = apiCalls.length;
    const result = await invoke(api, '/api/music', 'POST', { prompt: 'instrumental piano, no vocals' });
    assert.equal(result.statusCode, 422);
    assert.equal(result.json.error, 'instrumental_not_supported');
    assert.equal(apiCalls.length, before);
  }

  // Missing API key is reported without sending a network request.
  {
    delete process.env.OPENSOUNDBOX_API_KEY;
    const pool = makePool();
    const api = createMusic({ pool, ownerOf: () => 'qa-owner' });
    const before = apiCalls.length;
    const result = await invoke(api, '/api/music', 'POST', { prompt: 'A short song about a bright new morning' });
    assert.equal(result.statusCode, 503);
    assert.equal(result.json.error, 'music_provider_not_configured');
    assert.equal(apiCalls.length, before);
  }

  console.log('[ORBIT X] OpenSoundBox integration checks passed: REST auth, idempotency, async status, Persian lyrics, daily quota, auth errors, instrumental fallback, MP3 archival and playback.');
} finally {
  globalThis.fetch = oldFetch;
  console.error = oldError;
  console.warn = oldWarn;
  if (oldKey === undefined) delete process.env.OPENSOUNDBOX_API_KEY;
  else process.env.OPENSOUNDBOX_API_KEY = oldKey;
  if (oldStoreAudio === undefined) delete process.env.MUSIC_STORE_AUDIO;
  else process.env.MUSIC_STORE_AUDIO = oldStoreAudio;
}
