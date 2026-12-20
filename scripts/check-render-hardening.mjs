import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { withExplicitVerifyFull } from '../src/memory.js';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');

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
console.log('Render hardening checks passed: fast start, build-time checks, explicit TLS mode, shared voice-event setup.');
