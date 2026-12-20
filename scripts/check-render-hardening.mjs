import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { withExplicitVerifyFull } from '../src/memory.js';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
const pages = await readFile(new URL('../src/pages.js', import.meta.url), 'utf8');

/* The server starts fast; the checks run once, during the Render build. */
assert.equal(pkg.scripts.start, 'node server.js', 'start must not repeat the whole check suite');
assert.equal(pkg.scripts['check:quiet'], 'node scripts/run-checks.mjs');
assert.ok(pkg.scripts.check.includes('node scripts/check-render-hardening.mjs'), 'this check is part of npm run check');
assert.equal(pkg.scripts.postinstall, 'node scripts/build-gate.mjs');
assert.match(pkg.engines.node, /<27/, 'Node must stay on the major version the project was tested with');

/* Same behaviour as pg's own alias, said explicitly, so the start-up warning disappears. */
const base = 'postgresql://u:p@ep-a-pooler.example.neon.tech/db';
assert.equal(withExplicitVerifyFull(base + '?sslmode=require&channel_binding=require'), base + '?sslmode=verify-full&channel_binding=require');
assert.equal(withExplicitVerifyFull(base + '?sslmode=verify-full'), base + '?sslmode=verify-full');
assert.equal(withExplicitVerifyFull(base + '?sslmode=disable'), base + '?sslmode=disable');
assert.equal(withExplicitVerifyFull(base + '?sslmode=require&uselibpqcompat=true'), base + '?sslmode=require&uselibpqcompat=true');

/* Voice profiles that share one engine make a single live-event request, not several at once. */
const start = server.indexOf('const orbitVoiceEventSetups = new Map();');
const end = server.indexOf('async function ensureOrbitVoiceStreamingClientEventsOnce');
assert.ok(start > 0 && end > start, 'the shared-setup wrapper exists');
let calls = 0;
const ensure = new Function('ensureOrbitVoiceStreamingClientEventsOnce', server.slice(start, end) + '\nreturn ensureOrbitVoiceStreamingClientEvents;')(
  async (_key, _engine, config) => { calls++; await new Promise(r => setTimeout(r, 15)); return { ...config, done: true }; });
const results = await Promise.all([1, 2, 3, 4].map(() => ensure('k', 'engine-1', { conversation: {} })));
assert.equal(calls, 1, 'four concurrent profiles on one engine make one request');
assert.ok(results.every(r => r.done));
await ensure('k', 'engine-2', { conversation: {} });
assert.equal(calls, 2, 'a different engine gets its own request');
assert.match(server, /providerCode: error\?\.providerCode/, 'the provider reason is logged so a 400 can be diagnosed');

/* The live page is assembled once; simultaneous requests share the same promise. */
const livePageStart = pages.indexOf("app.get('/ORBIT_X_v1495.html'");
const livePageEnd = pages.indexOf('\n});', livePageStart);
assert.ok(livePageStart >= 0 && livePageEnd > livePageStart, 'live v1495 route exists');
const livePageRoute = pages.slice(livePageStart, livePageEnd);
assert.ok(pages.includes('let orbitV1495HtmlPromise = null;'), 'live page assembly promise is declared');
assert.ok(livePageRoute.includes('if (!orbitV1495HtmlPromise)'), 'live page builder uses a single-flight guard');
assert.ok(livePageRoute.includes('await orbitV1495HtmlPromise;'), 'every concurrent request awaits the shared builder');
assert.ok(livePageRoute.includes('orbitV1495HtmlPromise = null;'), 'failed assembly clears the promise so a later request can retry');

/* Keep legacy URLs working, but do not spend startup I/O assembling an unused page. */
assert.ok(pages.includes("app.get('/ORBIT_X_v1428.html'"), 'legacy v1428 route remains available');
const warmStart = server.indexOf('// Warm the live v1495 page first.');
const warmEnd = server.indexOf('void attachOrbitVoiceEngine(httpServer);', warmStart);
assert.ok(warmStart >= 0 && warmEnd > warmStart, 'serialized page warm-up block exists');
const warmSection = server.slice(warmStart, warmEnd);
const liveWarmIndex = warmSection.indexOf('fetch(`http://127.0.0.1:${port}/ORBIT_X_v1495.html`)');
const legacyWarmIndex = warmSection.indexOf('fetch(`http://127.0.0.1:${port}/ORBIT_X_v1428.html`)');
assert.ok(liveWarmIndex >= 0, 'startup warms the live v1495 route');
assert.ok(legacyWarmIndex > liveWarmIndex, 'legacy page warm-up follows the live page warm-up');
assert.ok(warmSection.includes('.then(prewarmLegacyPage)'), 'legacy warm-up runs after the live warm-up settles');

console.log('Render hardening checks passed: fast start, build-time checks, explicit TLS mode, shared voice-event setup, and single-flight page warm-up.');
