import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const runtime = await readFile(new URL('../public/orbitx-v1428-parts/part-064.txt', import.meta.url), 'utf8');
const providerUi = await readFile(new URL('../public/orbitx-v1428-parts/part-070.txt', import.meta.url), 'utf8');

const runtimeStart = runtime.indexOf('function orbitIsDisabledLocalEndpoint');
const runtimeEnd = runtime.indexOf('\nfunction respond(raw){', runtimeStart);
assert.ok(runtimeStart >= 0 && runtimeEnd > runtimeStart, 'online-only AI routing block must exist');
const runtimeCode = runtime.slice(runtimeStart, runtimeEnd);

function makeRuntime({ online = true, fetchImpl }) {
  const calls = [];
  const sandbox = {
    URL,
    location: { href: 'https://orbitx.example/ORBIT_X_v1428.html', origin: 'https://orbitx.example' },
    navigator: { onLine: online },
    AbortController,
    setTimeout,
    clearTimeout,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    window: { dispatchEvent() {}, orbitxSources: { normalize: () => [] } }
  };
  sandbox.fetch = async (...args) => { calls.push({ url: String(args[0]), options: args[1] || {} }); return fetchImpl(...args); };
  vm.runInNewContext(
    runtimeCode + '\n' +
    'globalThis.__setRemote=orbitSetRemote;' +
    'globalThis.__getConfig=()=>ORBIT_REMOTE_CONFIG;' +
    'globalThis.__isDisabledLocal=orbitIsDisabledLocalEndpoint;' +
    'globalThis.__reply=orbitRemoteReply;',
    sandbox,
    { filename: 'orbitx-online-only-runtime.js' }
  );
  return { sandbox, calls };
}

const localUrls = [
  'http://localhost:11434/v1/chat/completions',
  'http://127.0.0.1:1234/v1/chat',
  'http://[::1]:1234/v1/chat',
  'http://192.168.1.50:11434/v1/chat',
  'http://10.0.0.8:8080/v1/chat',
  'http://172.20.0.3:8080/v1/chat',
  'http://router.local:8080/v1/chat'
];
{
  const { sandbox } = makeRuntime({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ reply: 'ok' }) }) });
  for (const url of localUrls) {
    assert.equal(sandbox.__isDisabledLocal(url), true, url + ' must be recognized as a disabled local endpoint');
    assert.throws(() => sandbox.__setRemote({ endpoint: url }), /هستهٔ هوش مصنوعی محلی.*غیرفعال/);
  }
  assert.equal(sandbox.__isDisabledLocal('https://api.example.com/v1/chat'), false);
  sandbox.__setRemote({ endpoint: 'https://api.example.com/v1/chat', model: 'online-model' });
  assert.equal(sandbox.__getConfig().endpoint, 'https://api.example.com/v1/chat');
  assert.equal(sandbox.__getConfig().model, 'online-model');
  assert.equal(Object.hasOwn(sandbox.__getConfig(), 'offlineEndpoint'), false);
  assert.equal(Object.hasOwn(sandbox.__getConfig(), 'offlineModel'), false);
}
{
  const { sandbox } = makeRuntime({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ reply: 'server default' }) }) });
  sandbox.__setRemote({ offlineEndpoint: localUrls[0], offlineModel: 'legacy-local', model: '' });
  assert.equal(sandbox.__getConfig().endpoint, '/api/chat');
  assert.equal(Object.hasOwn(sandbox.__getConfig(), 'offlineEndpoint'), false, 'legacy local configuration must be discarded');
}

for (const online of [true, false]) {
  const callsExpected = ['/api/chat'];
  const { sandbox, calls } = makeRuntime({
    online,
    fetchImpl: async url => {
      if (url === '/api/chat') return { ok: true, status: 200, json: async () => ({ reply: online ? 'online provider answer' : 'server route answer' }) };
      throw new Error('Unexpected non-server request: ' + url);
    }
  });
  sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: localUrls[0], offlineModel: 'must-never-run' });
  const reply = await sandbox.__reply('سلام', { tools: [], attachments: [] });
  assert.equal(reply, online ? 'online provider answer' : 'server route answer');
  assert.deepEqual(calls.map(x => x.url), callsExpected, 'the local endpoint must never be attempted, regardless of navigator.onLine');
  assert.equal(sandbox.__reply.usedOfflineLocal, false);
  assert.equal(calls[0].options.targetAddressSpace, undefined);
}
{
  const { sandbox, calls } = makeRuntime({
    online: true,
    fetchImpl: async url => {
      if (url === '/api/chat') throw new TypeError('primary network unavailable');
      throw new Error('The local endpoint must never be used after a network error.');
    }
  });
  sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: localUrls[0], offlineModel: 'must-never-run' });
  await assert.rejects(sandbox.__reply('سلام', { tools: [], attachments: [] }), /primary network unavailable/);
  assert.deepEqual(calls.map(x => x.url), ['/api/chat'], 'network errors must not trigger local fallback');
}
{
  const { sandbox, calls } = makeRuntime({
    online: true,
    fetchImpl: async url => {
      if (url === '/api/chat') return { ok: false, status: 429, json: async () => ({ error: 'quota exceeded' }) };
      throw new Error('The local endpoint must never be used for quota errors.');
    }
  });
  sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: localUrls[0], offlineModel: 'must-never-run' });
  await assert.rejects(sandbox.__reply('سلام', { tools: [], attachments: [] }), /quota exceeded/);
  assert.deepEqual(calls.map(x => x.url), ['/api/chat']);
}

// Exercise the actual provider selector: a legacy saved local slot must resolve to the online server only.
function providerUiConfig(slots, active) {
  let captured = null;
  const sandbox = {
    AIS: { slots, active },
    URL,
    location: { href: 'https://orbitx.example/', origin: 'https://orbitx.example' },
    localStorage: { setItem() {} },
    panel: { querySelector: () => null },
    window: { ORBITAI: { configureRemote: config => { captured = { ...config }; } }, addEventListener() {} }
  };
  const start = providerUi.indexOf('const aiSave=');
  const end = providerUi.indexOf('\nconst tray=el(', start);
  assert.ok(start >= 0 && end > start, 'AI provider selection block must exist');
  vm.runInNewContext(providerUi.slice(start, end), sandbox, { filename: 'orbitx-online-only-provider-ui.js' });
  return captured;
}
{
  const config = providerUiConfig([{ n: 'Old local', e: localUrls[0], m: 'local-model' }], 0);
  assert.equal(config.endpoint, '/api/chat', 'legacy local selection must fall back to the online server route');
  assert.equal(config.model, '');
  assert.equal(Object.hasOwn(config, 'offlineEndpoint'), false);
  assert.equal(Object.hasOwn(config, 'offlineModel'), false);
}
{
  const config = providerUiConfig([
    { n: 'Old local', e: localUrls[3], m: 'local-model' },
    { n: 'Online', e: 'https://provider.example/v1/chat', m: 'online-v2' }
  ], 1);
  assert.equal(config.endpoint, 'https://provider.example/v1/chat');
  assert.equal(config.model, 'online-v2');
  assert.equal(Object.hasOwn(config, 'offlineEndpoint'), false);
}

// Verify that the send handler no longer preflights or starts any local request.
const submitStart = runtime.indexOf('function submit(value)');
const submitDelay = runtime.indexOf('setTimeout(async()=>', submitStart);
assert.ok(submitStart >= 0 && submitDelay > submitStart, 'chat submit handler must exist');
const submitCode = runtime.slice(submitStart, runtime.indexOf("input.addEventListener('input',sync)", submitStart));
assert.equal(submitCode.includes('offlinePreflight'), false);
assert.equal(submitCode.includes('offlineLocalConfigured'), false);
assert.equal(submitCode.includes('offlineEndpoint'), false);
assert.equal(runtime.includes('targetAddressSpace'), false);
assert.equal(runtime.includes('orbitMainServerUnavailable'), false);
assert.equal(providerUi.includes('offlineEndpoint'), false);
assert.equal(providerUi.includes('offlineModel'), false);
assert.match(providerUi, /Local AI is disabled; only HTTPS endpoints for online providers are accepted/);
assert.match(providerUi, /aiIsLocalServerEndpoint\(U\.href\)/);

console.log('ORBIT X online-only AI checks passed: legacy localhost/LAN models rejected, no local endpoint configured or called online/offline, no health preflight fallback, and primary server routing preserved.');
