import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  createFarsiHooshProvider, splitFarsiHooshText, isLikelyMp3, stripId3v2, farsiHooshCooldownMs,
  FARSIHOOSH_ENDPOINT, FARSIHOOSH_MAX_CHUNK_CHARS
} from '../src/farsihoosh-tts.js';
import { normalizeTtsProviderOrder } from '../src/tts-fallback.js';

const quiet = { warn() {}, info() {} };
const mp3 = (tag = 0) => { const b = Buffer.alloc(600, tag); b[0] = 0xff; b[1] = 0xfb; return b; };
const reply = (body, { status = 200, type = 'audio/mpeg', headers = {} } = {}) => ({
  ok: status >= 200 && status < 300, status,
  headers: { get: name => ({ 'content-type': type, ...headers })[name.toLowerCase()] ?? null },
  body: (async function* () { yield Buffer.isBuffer(body) ? body : Buffer.from(String(body)); })(),
  text: async () => String(body)
});

// --- pure helpers ---
assert.deepEqual(splitFarsiHooshText('سلام دنیا'), ['سلام دنیا']);
const long = ('این یک جمله‌ی آزمایشی است. ').repeat(200); // ~5400 chars
const pieces = splitFarsiHooshText(long);
assert.ok(pieces.length > 1 && pieces.every(p => p.length <= FARSIHOOSH_MAX_CHUNK_CHARS), 'every chunk must respect the API limit');
assert.ok(pieces.every(p => p.length >= 10), 'no chunk may be shorter than 10 chars');
assert.equal(splitFarsiHooshText('x'.repeat(3000)).length, 3, 'unbroken text is hard-split');
assert.ok(isLikelyMp3(mp3()) && !isLikelyMp3(Buffer.from('{"error":"x"}'.repeat(50))));
const id3 = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 4]), Buffer.from([1, 2, 3, 4]), mp3()]);
assert.equal(stripId3v2(id3).length, 600);
assert.equal(farsiHooshCooldownMs(401), 600_000);
assert.equal(farsiHooshCooldownMs(429, '{"error":"key_burst"}', '7'), 7_000);
assert.equal(farsiHooshCooldownMs(429, '{"error":"key_burst"}', null), 60_000);
const noon = Date.UTC(2026, 11, 17, 12, 0, 0);
assert.equal(farsiHooshCooldownMs(429, 'key_daily', null, noon), 12 * 3600_000 + 5_000);
assert.equal(farsiHooshCooldownMs(500), 0);

// --- provider ---
const base = { FARSIHOOSH_API_KEY: 'fh_live_TESTKEY1234567890' };
// not configured -> never calls fetch
let calls = 0;
let p = createFarsiHooshProvider({ env: {}, fetchImpl: () => { calls++; }, logger: quiet });
assert.equal(p.isConfigured(), false);
assert.equal(await p.synthesize('سلام دنیای من'), null);
assert.equal(calls, 0);

// success: correct URL, auth header, body
let seen;
p = createFarsiHooshProvider({ env: base, logger: quiet, fetchImpl: async (url, init) => { seen = { url, init }; return reply(mp3()); } });
let out = await p.synthesize('سلام این یک آزمایش است');
assert.equal(out.mimeType, 'audio/mpeg');
assert.equal(seen.url, FARSIHOOSH_ENDPOINT);
assert.equal(seen.init.headers.Authorization, 'Bearer fh_live_TESTKEY1234567890');
assert.deepEqual(JSON.parse(seen.init.body), { text: 'سلام این یک آزمایش است', model: 'omnivoice', instruct: 'female' });

// pocket model never sends instruct; invalid model/voice fall back to defaults
p = createFarsiHooshProvider({ env: { ...base, FARSIHOOSH_MODEL: 'pocket-v2' }, logger: quiet, fetchImpl: async (u, i) => { seen = JSON.parse(i.body); return reply(mp3()); } });
await p.synthesize('یک متن فارسی کافی');
assert.deepEqual(seen, { text: 'یک متن فارسی کافی', model: 'pocket-v2' });
p = createFarsiHooshProvider({ env: { ...base, FARSIHOOSH_MODEL: 'evil', FARSIHOOSH_VOICE: 'robot' }, logger: quiet, fetchImpl: async (u, i) => { seen = JSON.parse(i.body); return reply(mp3()); } });
await p.synthesize('یک متن فارسی کافی');
assert.equal(seen.model, 'omnivoice'); assert.equal(seen.instruct, 'female');

// long text -> several sequential requests, joined in order
const order = [];
p = createFarsiHooshProvider({ env: base, logger: quiet, fetchImpl: async (u, i) => { order.push(JSON.parse(i.body).text.length); return reply(mp3(order.length)); } });
out = await p.synthesize(long.slice(0, 4000));
assert.ok(out.chunks >= 3 && order.length === out.chunks && out.audio.length === 600 * out.chunks);

// one failing chunk -> null (never half-spoken audio)
let n = 0;
p = createFarsiHooshProvider({ env: base, logger: quiet, fetchImpl: async () => (++n === 2 ? reply('{"error":"caller_busy"}', { status: 503 }) : reply(mp3())) });
assert.equal(await p.synthesize(long.slice(0, 4000)), null);

// daily quota -> cooldown until UTC midnight, later calls skip the network
calls = 0;
let clock = noon;
p = createFarsiHooshProvider({ env: base, logger: quiet, now: () => clock, fetchImpl: async () => { calls++; return reply('{"error":"key_daily"}', { status: 429 }); } });
assert.equal(await p.synthesize('سلام این یک آزمایش است'), null);
assert.equal(await p.synthesize('سلام این یک آزمایش است'), null);
assert.equal(calls, 1, 'cooldown must prevent repeated calls');
clock += 13 * 3600_000; // after UTC midnight
await p.synthesize('سلام این یک آزمایش است');
assert.equal(calls, 2, 'cooldown must expire after the quota reset');

// JSON / HTML / garbage 200 responses are rejected
for (const bad of [reply('{"ok":true}', { type: 'application/json' }), reply('x'.repeat(900), { type: 'audio/mpeg' })]) {
  p = createFarsiHooshProvider({ env: base, logger: quiet, fetchImpl: async () => bad });
  assert.equal(await p.synthesize('سلام این یک آزمایش است'), null);
}

// client disconnect stops further chunks
const ac = new AbortController(); n = 0;
p = createFarsiHooshProvider({ env: base, logger: quiet, fetchImpl: async () => { n++; ac.abort(); return reply(mp3()); } });
assert.equal(await p.synthesize(long.slice(0, 4000), { signal: ac.signal }), null);
assert.equal(n, 1);

// logs must never contain the key or user text
const logs = []; const spy = { warn: (...a) => logs.push(JSON.stringify(a)), info: (...a) => logs.push(JSON.stringify(a)) };
p = createFarsiHooshProvider({ env: base, logger: spy, fetchImpl: async () => reply('{"error":"bad_key"}', { status: 401 }) });
await p.synthesize('متن محرمانه‌ی کاربر');
assert.ok(logs.length && !logs.join('').includes('TESTKEY') && !logs.join('').includes('محرمانه'));

// --- wiring in server.js ---
const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
const route = server.slice(server.indexOf("app.post('/api/tts/persian'"), server.indexOf("app.post('/api/chat', chatLimiter"));
assert.deepEqual(
  normalizeTtsProviderOrder(''),
  ['gemini', 'cilla', 'farsihoosh', 'elevenlabs'],
  'default provider order must be Gemini -> Cilla -> FarsiHoosh -> ElevenLabs'
);
assert.deepEqual(
  normalizeTtsProviderOrder('Cilla > Gemini > ElevenLabs'),
  ['cilla', 'gemini', 'elevenlabs', 'farsihoosh'],
  'a configured provider order must override the default priority'
);
assert.ok(server.includes('normalizeTtsProviderOrder(process.env.TTS_PROVIDER_ORDER)'), 'Render provider-order configuration must be used at runtime');
assert.ok(server.includes('for (const providerName of providerOrder)'), 'the dispatcher must attempt providers in the configured order');
assert.ok(server.includes('TTS_PROVIDER_HANDLERS[providerName]'), 'the dispatcher must resolve configured names to provider handlers');
const handlerStart = server.indexOf('const TTS_PROVIDER_HANDLERS = Object.freeze({');
const handlerEnd = server.indexOf('});', handlerStart);
assert.ok(handlerStart >= 0 && handlerEnd > handlerStart, 'TTS provider handler registry must exist');
const handlerRegistry = server.slice(handlerStart, handlerEnd);
const providerPositions = ['gemini:', 'cilla:', 'farsihoosh:', 'elevenlabs:'].map(name => handlerRegistry.indexOf(name));
assert.ok(providerPositions.every(position => position >= 0), 'all four Persian TTS providers must be registered');
assert.ok(providerPositions.every((position, index) => index === 0 || providerPositions[index - 1] < position), 'default provider registry order must be Gemini -> Cilla -> FarsiHoosh -> ElevenLabs');
assert.ok(server.includes('farsiHooshTts.synthesize(speechText'), 'FarsiHoosh must receive the current rendered speech text');
assert.ok(route.includes('normalizeTtsProviderOrder(process.env.TTS_PROVIDER_ORDER)'), 'the registered TTS route must use the runtime priority');
assert.ok(!server.includes('FARSIHOOSH_API_KEY'), 'the API key must only be read inside farsihoosh-tts.js');
console.log('FarsiHoosh TTS checks passed: chunking, MP3 joining, cooldowns, abort, redaction, provider order.');