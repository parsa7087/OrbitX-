import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFluxConfig, buildFluxUrl, createFluxConversation } from '../deepgram-flux.js';

/* ── configuration and socket URL ── */
const def = readFluxConfig({ DEEPGRAM_API_KEY: 'k' });
assert.equal(def.model, 'flux-general-multi-v1.5', 'default model is multilingual (Persian is not in the English-only model)');
assert.deepEqual(def.languages, ['fa', 'en']);
const url = new URL(buildFluxUrl(def));
assert.equal(url.protocol, 'wss:');
assert.equal(url.host, 'api.deepgram.com');
assert.equal(url.pathname, '/v2/listen');
assert.equal(url.searchParams.get('encoding'), 'linear16');
assert.equal(url.searchParams.get('sample_rate'), '16000');
assert.equal(url.searchParams.get('eot_threshold'), '0.7');
assert.deepEqual(url.searchParams.getAll('language_hint'), ['fa', 'en']);
assert.equal(url.searchParams.has('eager_eot_threshold'), false);
assert.equal(url.searchParams.has('token'), false);

const en = readFluxConfig({ DEEPGRAM_FLUX_MODEL: 'flux-general-en', DEEPGRAM_LANGUAGE_HINTS: 'fa' });
assert.deepEqual(en.languages, [], 'language_hint is only valid for multi models');
assert.equal(readFluxConfig({ DEEPGRAM_FLUX_MODEL: 'nova-3' }).model, 'flux-general-multi-v1.5', 'unknown models fall back');
assert.equal(readFluxConfig({ DEEPGRAM_HOST: 'evil.example.com' }).host, 'api.deepgram.com', 'host is allow-listed');
const odd = readFluxConfig({ DEEPGRAM_EOT_THRESHOLD: '9', DEEPGRAM_EOT_TIMEOUT_MS: '5', DEEPGRAM_EAGER_EOT_THRESHOLD: '0.95' });
assert.equal(odd.eot, 1);
assert.equal(odd.eotTimeoutMs, 500);
assert.ok(odd.eager <= odd.eot, 'eager threshold never exceeds eot_threshold');
const kt = new URL(buildFluxUrl(readFluxConfig({ DEEPGRAM_KEYTERMS: 'ORBIT X, مشتق ,a;b' })));
assert.deepEqual(kt.searchParams.getAll('keyterm'), ['ORBIT X', 'مشتق']);

/* ── token endpoint ── */
function fakeRes() {
  return { code: 200, body: null, headers: {}, set(k, v) { this.headers[k] = v; return this; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
}
const KEY = 'dg_SECRET_KEY_123';
let call = null;
const okFetch = async (u, o) => { call = { u, o }; return { ok: true, status: 200, json: async () => ({ access_token: 'jwt.token.value', expires_in: 60 }) }; };
const quiet = { warn() {}, info() {} };
const flux = createFluxConversation({ env: { DEEPGRAM_API_KEY: KEY }, fetchImpl: okFetch, log: quiet });
let res = fakeRes();
await flux.token({}, res);
assert.equal(res.code, 200);
assert.equal(res.body.token, 'jwt.token.value');
assert.equal(res.body.protocol, 'bearer');
assert.equal(res.headers['Cache-Control'], 'no-store');
assert.equal(call.u, 'https://api.deepgram.com/v1/auth/grant');
assert.equal(call.o.method, 'POST');
assert.equal(call.o.headers.Authorization, 'Token ' + KEY);
assert.equal(JSON.parse(call.o.body).ttl_seconds, 60);
assert.ok(!JSON.stringify(res.body).includes(KEY), 'the API key is never sent to the browser');
res = fakeRes(); flux.status({}, res);
assert.deepEqual([res.body.enabled, JSON.stringify(res.body).includes(KEY)], [true, false]);

res = fakeRes();
await createFluxConversation({ env: {}, fetchImpl: okFetch, log: quiet }).token({}, res);
assert.equal(res.code, 503);
assert.equal(res.body.code, 'DEEPGRAM_NOT_CONFIGURED');
res = fakeRes();
await createFluxConversation({ env: { DEEPGRAM_API_KEY: KEY }, log: quiet, fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ err_code: 'FORBIDDEN' }) }) }).token({}, res);
assert.deepEqual([res.code, res.body.code], [502, 'DEEPGRAM_AUTH']);
res = fakeRes();
await createFluxConversation({ env: { DEEPGRAM_API_KEY: KEY }, log: quiet, fetchImpl: async () => { throw new Error('boom ' + KEY); } }).token({}, res);
assert.deepEqual([res.code, res.body.code], [502, 'DEEPGRAM_UNREACHABLE']);
assert.ok(!JSON.stringify(res.body).includes(KEY));

const routes = [];
flux.mount({ get: (p) => routes.push('GET ' + p), post: (p) => routes.push('POST ' + p) }, (_q, _r, n) => n());
assert.deepEqual(routes, ['GET /api/conversation/status', 'POST /api/conversation/token']);

/* ── wiring in server.js ── */
const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
assert.match(server, /import \{ createFluxConversation \} from '\.\/deepgram-flux\.js';/);
assert.match(server, /createFluxConversation\(\)\.mount\(app, fluxConversationLimiter\)/);
assert.ok(server.indexOf('createFluxConversation().mount') < server.indexOf("app.use(express.static(path.join(__dirname, 'public')"), 'routes are mounted before the static / catch-all handlers');
assert.match(server, /<script src="\/orbitx-conversation-engine\.js\?v=1\.\d+\.\d+"><\/script>/);
assert.ok(server.indexOf('orbitx-conversation-mode.js?v=') < server.indexOf('orbitx-conversation-engine.js?v='), 'the engine loads after the conversation screen');

/* ── browser engine ── */
const engine = await readFile(new URL('../public/orbitx-conversation-engine.js', import.meta.url), 'utf8');
const code = engine.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
assert.doesNotMatch(code, /Authorization|api\.deepgram\.com|Token\s+\$\{/i, 'no key or Deepgram host is hard-coded in the browser');
assert.match(code, /\/api\/conversation\/token/);
assert.match(code, /new WebSocket\(wsUrl, \[proto, wsToken\]\)/);
assert.match(code, /echoCancellation: true/);
assert.match(code, /registerProcessor\('orbitx-pcm16k'/);
assert.match(code, /m\.type === 'TurnInfo'/);
assert.match(code, /ev === 'EndOfTurn'/);
assert.match(code, /StartOfTurn/);
assert.match(code, /CloseStream/);
assert.match(code, /\/api\/tts\/persian/);
assert.match(code, /interrupt\(true\)/, 'speaking over the AI stops it');
assert.match(code, /orbitx:conversation-mute/);
assert.match(code, /orbitx:conversation-speaker/);
assert.match(code, /OC\.bindStream\(null\)/, 'the microphone is always released');
assert.match(code, /t\.stop\(\)/);
console.log('[ORBIT X] Deepgram Flux checks passed: token bridge, socket URL, key secrecy, browser engine.');