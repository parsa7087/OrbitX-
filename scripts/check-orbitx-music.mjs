import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import createMusic from '../orbitx-music.cjs';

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
          lyrics: null, error: null, started: new Date().toISOString()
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
      if (q.startsWith("UPDATE orbitx_songs SET status='done',url=$2,lyrics=$3 WHERE id=$1")) {
        const job = jobs.get(params[0]);
        Object.assign(job, { status: 'done', url: params[1], lyrics: params[2] });
        return { rows: [] };
      }
      if (q.startsWith('SELECT id,input,provider,task_id,status,url,lyrics,error,started FROM orbitx_songs WHERE id=$1')) {
        const job = jobs.get(params[0]);
        return { rows: job ? [{ ...job }] : [] };
      }
      throw new Error('Unexpected SQL in ORBIT X music check: ' + q);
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
    originalUrl: url, url, method,
    headers: { host: 'orbit-x-ai.onrender.com', origin: 'https://orbit-x-ai.onrender.com' },
    body, ip: '127.0.0.1', socket: { remoteAddress: '127.0.0.1' }
  }, response, () => {});
  return { ...response, json: response.body ? JSON.parse(response.body) : null };
}

const oldStoreAudio = process.env.MUSIC_STORE_AUDIO;
const oldError = console.error;
const oldInfo = console.info;
process.env.MUSIC_STORE_AUDIO = '0';
console.error = () => {};
console.info = () => {};
try {
  // A true zero balance stops before Treblo is called and before a DB job is created.
  {
    const pool = makePool();
    let createCalls = 0;
    const provider = {
      name: 'treblo', ready: () => true, balance: async () => 0,
      create: async () => { createCalls++; return 'unused-task'; }
    };
    const api = createMusic({ pool, primary: provider, ownerOf: () => 'qa-owner' });
    const result = await invoke(api, '/api/music', 'POST', { prompt: 'instrumental test' });
    assert.equal(result.statusCode, 402);
    assert.equal(result.json.error, 'insufficient_credits');
    assert.equal(result.json.availableCredits, 0);
    assert.equal(createCalls, 0);
    assert.equal(pool.jobs.size, 0);
  }

  // If Treblo itself returns 402 after a positive balance preflight, retain provider identity.
  {
    const pool = makePool();
    const provider = {
      name: 'treblo', ready: () => true, balance: async () => 3000,
      create: async () => { throw Object.assign(new Error('Out of credits. Please check the account.'), { status: 402 }); }
    };
    const api = createMusic({ pool, primary: provider, ownerOf: () => 'qa-owner' });
    const queued = await invoke(api, '/api/music', 'POST', { prompt: 'instrumental test' });
    assert.equal(queued.statusCode, 202);
    const saved = pool.jobs.get(queued.json.id);
    assert.equal(saved.provider, 'treblo');
    assert.equal(saved.status, 'failed');
    assert.equal(saved.task_id, null);
    const polled = await invoke(api, '/api/music/' + queued.json.id, 'GET');
    assert.equal(polled.statusCode, 200);
    assert.equal(polled.json.error, 'insufficient_credits');
    assert.match(polled.json.message, /402/);
    assert.match(polled.json.message, /task_id/);
  }

  // Verify a successful Treblo task is polled and exposed as an audio route.
  {
    const pool = makePool();
    const provider = {
      name: 'treblo', ready: () => true, balance: async () => 100,
      create: async () => 'fake-treblo-task',
      check: async id => {
        assert.equal(id, 'fake-treblo-task');
        return { status: 'done', url: 'https://cdn.example.test/song.mp3', lyrics: null };
      }
    };
    const api = createMusic({ pool, primary: provider, ownerOf: () => 'qa-owner' });
    const queued = await invoke(api, '/api/music', 'POST', { prompt: 'instrumental test' });
    assert.equal(queued.statusCode, 202);
    const complete = await invoke(api, '/api/music/' + queued.json.id, 'GET');
    assert.equal(complete.statusCode, 200);
    assert.equal(complete.json.status, 'done');
    assert.equal(complete.json.audio, '/api/music/' + queued.json.id + '/audio');
  }

  const client = await readFile(new URL('../client/parts/v1495/part-060.txt', import.meta.url), 'utf8');
  assert.ok(client.includes("const trebloReason=String(musicResult?.message"));
  assert.ok(client.includes('Treblo ساخت آهنگ را شروع نکرد:'));
  console.log('[ORBIT X] Treblo integration checks passed: zero-credit guard, HTTP 402 diagnostics/provider tracking, successful task/audio flow, and visible fallback diagnosis.');
} finally {
  console.error = oldError;
  console.info = oldInfo;
  if (oldStoreAudio === undefined) delete process.env.MUSIC_STORE_AUDIO;
  else process.env.MUSIC_STORE_AUDIO = oldStoreAudio;
}
