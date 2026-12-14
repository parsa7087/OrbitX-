import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const runtime = await readFile(new URL('../public/orbitx-v1428-parts/part-064.txt', import.meta.url), 'utf8');
const providerUi = await readFile(new URL('../public/orbitx-v1428-parts/part-070.txt', import.meta.url), 'utf8');

const runtimeStart = runtime.indexOf('function orbitLocalEndpointAddressSpace');
const runtimeEnd = runtime.indexOf('\nfunction respond(raw){', runtimeStart);
assert.ok(runtimeStart >= 0 && runtimeEnd > runtimeStart, 'offline routing runtime block must exist');
const runtimeCode = runtime.slice(runtimeStart, runtimeEnd);

function makeRuntime({ online = true, fetchImpl, permissionState, userGestureActive = false, permissionName = 'loopback-network' }) {
  const navigatorMock = { onLine: online, userActivation: { isActive: userGestureActive } };
  if (permissionState !== undefined) {
    navigatorMock.permissions = {
      query: async ({ name }) => {
        assert.equal(name, permissionName);
        return { state: permissionState };
      }
    };
  }
  const sandbox = {
    URL,
    location: { href: 'https://orbitx.example/ORBIT_X_v1428.html' },
    navigator: navigatorMock,
    AbortController,
    setTimeout,
    clearTimeout,
    window: { dispatchEvent() {}, orbitxSources: { normalize: () => [] } }
  };
  sandbox.fetch = (...args) => fetchImpl(...args);
  vm.runInNewContext(
    runtimeCode + '\n' +
    'globalThis.__setRemote=orbitSetRemote;' +
    'globalThis.__getConfig=()=>ORBIT_REMOTE_CONFIG;' +
    'globalThis.__isLocal=orbitIsLocalServerEndpoint;' +
    'globalThis.__addressSpace=orbitLocalEndpointAddressSpace;' +
    'globalThis.__reply=orbitRemoteReply;',
    sandbox,
    { filename: 'orbitx-offline-routing-runtime.js' }
  );
  return sandbox;
}

const localUrl = 'http://localhost:11434/v1/chat/completions';
const lanUrl = 'http://192.168.1.50:11434/v1/chat/completions';
{
  const sandbox = makeRuntime({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ reply: 'ok' }) }) });
  assert.equal(sandbox.__isLocal(localUrl), true);
  assert.equal(sandbox.__isLocal('http://127.0.0.1:1234/v1/chat'), true);
  assert.equal(sandbox.__isLocal('http://[::1]:1234/v1/chat'), true);
  assert.equal(sandbox.__addressSpace('http://192.168.1.50:11434/v1/chat'), 'local');
  assert.equal(sandbox.__addressSpace('http://10.0.0.8:8080/v1/chat'), 'local');
  assert.equal(sandbox.__addressSpace('http://172.20.0.3:8080/v1/chat'), 'local');
  assert.equal(sandbox.__addressSpace('http://router.local:8080/v1/chat'), 'local');
  assert.equal(sandbox.__addressSpace('http://203.0.113.8:8080/v1/chat'), '');
  assert.equal(sandbox.__isLocal('https://api.example.com/v1/chat'), false);
  sandbox.__setRemote({ endpoint: localUrl, model: 'qwen-local' });
  const config = sandbox.__getConfig();
  assert.equal(config.endpoint, '/api/chat', 'localhost must never be the online primary');
  assert.equal(config.model, '', 'the local model must not leak into the online provider request');
  assert.equal(config.offlineEndpoint, localUrl);
  assert.equal(config.offlineModel, 'qwen-local');
  assert.equal(config.enabled, true);
}

{
  const sandbox = makeRuntime({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ reply: 'ok' }) }) });
  sandbox.__setRemote({
    endpoint: 'https://primary.example/v1/chat',
    model: 'remote-model',
    offlineEndpoint: localUrl,
    offlineModel: 'local-model'
  });
  const config = sandbox.__getConfig();
  assert.equal(config.endpoint, 'https://primary.example/v1/chat');
  assert.equal(config.model, 'remote-model');
  assert.equal(config.offlineEndpoint, localUrl);
  assert.equal(config.offlineModel, 'local-model');
  assert.throws(() => sandbox.__setRemote({
    endpoint: 'https://primary.example/v1/chat',
    offlineEndpoint: 'https://other.example/v1/chat'
  }), /سرور پشتیبان آفلاین باید روی همین دستگاه یا شبکهٔ محلی/);
  sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: lanUrl, offlineModel: 'lan-model' });
  assert.equal(sandbox.__getConfig().offlineEndpoint, lanUrl, 'private LAN endpoints must be accepted as offline-only backups');
  assert.throws(() => sandbox.__setRemote({ endpoint: 'http://remote.example/v1/chat' }), /HTTPS/);
}

function providerUiConfig(slots, active) {
  let captured = null;
  const sandbox = {
    AIS: { slots, active },
    URL,
    location: { href: 'https://orbitx.example/' },
    navigator: { onLine: true },
    localStorage: { setItem() {} },
    panel: { querySelector: () => null },
    window: {
      ORBITAI: { configureRemote: config => { captured = { ...config }; } },
      addEventListener() {}
    }
  };
  const start = providerUi.indexOf('const aiSave=');
  const end = providerUi.indexOf('\nconst tray=el(', start);
  assert.ok(start >= 0 && end > start, 'AI provider selection block must exist');
  vm.runInNewContext(providerUi.slice(start, end), sandbox, { filename: 'orbitx-offline-provider-ui.js' });
  return captured;
}

{
  const config = providerUiConfig([{ n: 'Local', e: localUrl, m: 'qwen' }], 0);
  assert.equal(config.endpoint, '/api/chat', 'a selected local server must not replace the online primary');
  assert.equal(config.offlineEndpoint, localUrl);
  assert.equal(config.offlineModel, 'qwen');
}
{
  const config = providerUiConfig([
    { n: 'Local', e: lanUrl, m: 'qwen' },
    { n: 'Remote', e: 'https://primary.example/v1/chat', m: 'remote-v2' }
  ], 1);
  assert.equal(config.endpoint, 'https://primary.example/v1/chat');
  assert.equal(config.model, 'remote-v2');
  assert.equal(config.offlineEndpoint, lanUrl, 'saved private-LAN server should remain available as offline-only backup');
}
{
  const config = providerUiConfig([{ n: 'Local', e: localUrl, m: 'qwen' }], -1);
  assert.equal(config.endpoint, '/api/chat', 'the online server should be the default when no custom provider is selected');
  assert.equal(config.offlineEndpoint, localUrl);
}

function replyPayload(text) {
  return { ok: true, status: 200, json: async () => ({ reply: text }) };
}

{
  const calls = [];
  const sandbox = makeRuntime({
    online: true,
    permissionState: 'prompt',
    userGestureActive: true,
    fetchImpl: async url => {
      calls.push(String(url));
      if (url === '/api/chat') throw new TypeError('Network unavailable');
      if (url === '/healthz') throw new TypeError('Host unreachable');
      if (url === localUrl) return replyPayload('gesture-authorized local answer');
      throw new Error('unexpected request: ' + url);
    }
  });
  sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: localUrl, offlineModel: 'local-model' });
  assert.equal(await sandbox.__reply('سلام', { tools: [], attachments: [] }), 'gesture-authorized local answer');
  assert.deepEqual(calls, ['/api/chat', '/healthz', localUrl]);
  assert.equal(sandbox.__reply.usedOfflineLocal, true);
}
{
  const calls = [];
  const sandbox = makeRuntime({
    online: true,
    permissionState: 'granted',
    fetchImpl: async url => {
      calls.push(String(url));
      if (url === '/api/chat') throw new TypeError('Network unavailable');
      if (url === '/healthz') throw new TypeError('Host unreachable');
      if (url === localUrl) return replyPayload('granted offline recovery');
      throw new Error('unexpected request: ' + url);
    }
  });
  sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: localUrl, offlineModel: 'local-model' });
  assert.equal(await sandbox.__reply('سلام', { tools: [], attachments: [] }), 'granted offline recovery');
  assert.deepEqual(calls, ['/api/chat', '/healthz', localUrl]);
  assert.equal(sandbox.__reply.usedOfflineLocal, true);
}
{
  for (const permissionState of ['prompt', 'denied']) {
    const calls = [];
    const sandbox = makeRuntime({
      online: true,
      permissionState,
      fetchImpl: async url => {
        calls.push(String(url));
        if (url === '/api/chat') throw new TypeError('Network unavailable');
        if (url === '/healthz') throw new TypeError('Host unreachable');
        throw new Error('the browser permission gate must prevent a background localhost request');
      }
    });
    sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: localUrl, offlineModel: 'local-model' });
    await assert.rejects(sandbox.__reply('سلام', { tools: [], attachments: [] }), /Loopback|اجازهٔ اتصال/);
    assert.deepEqual(calls, ['/api/chat', '/healthz']);
  }
}
{
  const calls = [];
  const sandbox = makeRuntime({
    online: true,
    fetchImpl: async url => {
      calls.push(String(url));
      if (url === '/api/chat') return replyPayload('online answer');
      throw new Error('unexpected request: ' + url);
    }
  });
  sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: localUrl, offlineModel: 'local-model' });
  assert.equal(await sandbox.__reply('سلام', { tools: [], attachments: [] }), 'online answer');
  assert.deepEqual(calls, ['/api/chat']);
  assert.equal(sandbox.__reply.usedOfflineLocal, false, 'online requests must stay on the online provider');
}
{
  const calls = [];
  const sandbox = makeRuntime({
    online: false,
    permissionState: 'prompt',
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), targetAddressSpace: options?.targetAddressSpace });
      if (url === localUrl) return replyPayload('offline local answer');
      throw new Error('online route must not be called while offline');
    }
  });
  sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: localUrl, offlineModel: 'local-model' });
  assert.equal(await sandbox.__reply('سلام', { tools: [], attachments: [] }), 'offline local answer');
  assert.deepEqual(calls, [{ url: localUrl, targetAddressSpace: 'loopback' }], 'the first local request must be explicitly classified as loopback');
  assert.equal(sandbox.__reply.usedOfflineLocal, true);
}
{
  const calls = [];
  const sandbox = makeRuntime({
    online: true,
    permissionState: 'granted',
    fetchImpl: async url => {
      calls.push(String(url));
      if (url === '/api/chat') throw new TypeError('Network unavailable');
      if (url === '/healthz') throw new TypeError('Host unreachable');
      if (url === localUrl) return replyPayload('offline recovery answer');
      throw new Error('unexpected request: ' + url);
    }
  });
  sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: localUrl, offlineModel: 'local-model' });
  assert.equal(await sandbox.__reply('سلام', { tools: [], attachments: [] }), 'offline recovery answer');
  assert.deepEqual(calls, ['/api/chat', '/healthz', localUrl]);
  assert.equal(sandbox.__reply.usedOfflineLocal, true);
}
{
  const calls = [];
  const sandbox = makeRuntime({
    online: true,
    fetchImpl: async url => {
      calls.push(String(url));
      if (url === '/api/chat') return { ok: false, status: 429, json: async () => ({ error: 'quota exceeded' }) };
      throw new Error('HTTP errors must not activate local fallback');
    }
  });
  sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: localUrl, offlineModel: 'local-model' });
  await assert.rejects(sandbox.__reply('سلام', { tools: [], attachments: [] }), /quota exceeded/);
  assert.deepEqual(calls, ['/api/chat'], 'HTTP quota/auth/provider failures must not be treated as offline');
  assert.equal(sandbox.__reply.usedOfflineLocal, false);
}
{
  const calls = [];
  const sandbox = makeRuntime({
    online: true,
    fetchImpl: async url => {
      calls.push(String(url));
      if (url === '/api/chat') throw new TypeError('provider endpoint unreachable');
      if (url === '/healthz') return replyPayload('healthy');
      throw new Error('a reachable primary host must not switch to localhost');
    }
  });
  sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: localUrl, offlineModel: 'local-model' });
  await assert.rejects(sandbox.__reply('سلام', { tools: [], attachments: [] }), /provider endpoint unreachable/);
  assert.deepEqual(calls, ['/api/chat', '/healthz']);
  assert.equal(sandbox.__reply.usedOfflineLocal, false);
}

{
  const calls = [];
  const sandbox = makeRuntime({
    online: false,
    permissionState: 'prompt',
    permissionName: 'local-network',
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), targetAddressSpace: options?.targetAddressSpace });
      if (url === lanUrl) return replyPayload('offline LAN answer');
      throw new Error('online route must not be called while offline');
    }
  });
  sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: lanUrl, offlineModel: 'lan-model' });
  assert.equal(await sandbox.__reply('سلام', { tools: [], attachments: [] }), 'offline LAN answer');
  assert.deepEqual(calls, [{ url: lanUrl, targetAddressSpace: 'local' }], 'private LAN requests must declare the local address space');
  assert.equal(sandbox.__reply.usedOfflineLocal, true);
}

{
  const calls = [];
  const sandbox = makeRuntime({
    online: false,
    permissionState: 'denied',
    permissionName: 'local-network',
    fetchImpl: async url => {
      calls.push(String(url));
      throw new TypeError('Local network access blocked');
    }
  });
  sandbox.__setRemote({ endpoint: '/api/chat', offlineEndpoint: lanUrl, offlineModel: 'lan-model' });
  await assert.rejects(
    sandbox.__reply('سلام', { tools: [], attachments: [] }),
    /شبکهٔ محلی/
  );
  assert.deepEqual(calls, [lanUrl], 'a blocked LAN permission must not cause a remote request while offline');
}

const submitStart = runtime.indexOf('function submit(value)');
const submitDelay = runtime.indexOf('setTimeout(async()=>', submitStart);
const submitPreflight = runtime.indexOf('offlinePreflight=orbitRemoteReply', submitStart);
if (submitStart < 0 || submitPreflight < 0 || submitDelay < 0 || submitPreflight > submitDelay) {
  throw new Error('Offline localhost request must start during the send gesture, before the delayed chat animation.');
}
const submitEnd = runtime.indexOf("input.addEventListener('input',sync)", submitStart);
const submitCode = runtime.slice(submitStart, submitEnd);
const resetSourcesAt = submitCode.indexOf('orbitRemoteReply.sources=[]');
if (resetSourcesAt < 0 || resetSourcesAt > submitPreflight || submitCode.slice(submitCode.indexOf('setTimeout(async()=>')).includes('orbitRemoteReply.sources=[]')) {
  throw new Error('Fast offline preflight replies must keep their source/reasoning metadata.');
}
if (!runtime.includes('targetAddressSpace:localAddressSpace') ||
    !runtime.includes('navigator.permissions.query({name:permissionName})') ||
    !providerUi.includes('function aiLocalServerAddressSpace(value)')) {
  throw new Error('Browser local/loopback network permission handling is missing.');
}
if (!runtime.includes("url.protocol!=='https:'&&!(local&&url.protocol==='http:')") ||
    !providerUi.includes("U.protocol!=='https:'&&!(U.protocol==='http:'&&aiIsLocalServerEndpoint(U.href))")) {
  throw new Error('Only HTTPS external endpoints and HTTP verified-local endpoints may be configured.');
}

console.log('ORBIT X offline local-server checks passed: loopback permissions, gesture-triggered offline connection, online-primary routing, offline-only local fallback, and HTTP/provider error isolation.');
