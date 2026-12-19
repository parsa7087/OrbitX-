import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../public/orbitx-conversation-mode.js', import.meta.url), 'utf8');
const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');

assert.match(server, /<script src="\/orbitx-conversation-mode\.js\?v=1\.3\.4"><\/script>/,
  'the assembled v1495 page loads the refreshed conversation-mode asset');
assert.equal((server.match(/orbitx-conversation-mode\.js\?v=1\.3\.4/g) || []).length, 1,
  'the server injects exactly one conversation-mode script');
assert.ok(server.indexOf('orbitx-attachment-store.js?v=1.0.0') < server.indexOf('orbitx-conversation-mode.js?v=1.3.4'),
  'conversation mode loads after the page and attachment scripts');

/* The trigger stays beside the original microphone in the existing composer. */
assert.match(source, /mic\.insertAdjacentElement\('beforebegin', btn\)/);
assert.match(source, /const SIZE = 42, N = 5/);
assert.match(source, /const STOPS = \[\[66, 133, 244\], \[155, 114, 203\], \[217, 101, 112\], \[155, 114, 203\]\]/);
assert.match(source, /const HN = 44/);

/* During conversation the composer fades out and the bottom control dock takes over. */
assert.match(source, /\.obot-compose\.ob-vc\{opacity:0!important;pointer-events:none!important/);
assert.match(source, /\.ob-dock\{position:fixed;left:0;right:0;bottom:/);
assert.match(source, /document\.body\.append\(dock\)/);
assert.match(source, /dock\.classList\.add\('show'\)/);
assert.match(source, /dock\.classList\.remove\('show'\)/);

/* The dock contains settings/speaker, a live-wave mute button, and end conversation. */
assert.match(source, /dBtn\('ob-dspk'/);
assert.match(source, /dBtn\('ob-dmic'/);
assert.match(source, /dBtn\('ob-dend'/);
assert.match(source, /dMic\.querySelector\('\.ob-mw'\)\.append\(cv\)/);
assert.match(source, /function setMuted\(m\)/);
assert.match(source, /dMic\.classList\.toggle\('ob-muted', m\)/);
assert.match(source, /orbitx:conversation-mute/);

/* The microphone visibly flies from the composer to the central dock control, then returns. */
assert.match(source, /function fly\(back\)/);
assert.match(source, /mic\.getBoundingClientRect\(\)/);
assert.match(source, /dMic\.getBoundingClientRect\(\)/);
assert.match(source, /fly\(false\)/);
assert.match(source, /fly\(true\)/);
assert.match(source, /compose\.classList\.add\('ob-vc'\)/);
assert.match(source, /compose\.classList\.remove\('ob-vc'\)/);

/* Existing voice selection sheet and voice-engine integration remain supported. */
assert.match(source, /document\.body\.append\(chip\)/);
assert.match(source, /document\.body\.append\(wrap\)/);
assert.match(source, /document\.body\.append\(halo\)/);
assert.match(source, /id: 'sara', name: 'Sara'[\s\S]*id: 'myriam', name: 'Myriam'[\s\S]*id: 'javid', name: 'Javid'[\s\S]*id: 'kasra', name: 'Kasra'/);
assert.match(source, /orbitx:conversation-voice/);
assert.match(source, /orbitx:conversation-voices-retry/);
assert.match(source, /orbitx:conversation-preview/);
assert.match(source, /orbitx:conversation-speaker/);
assert.match(source, /window\.OrbitConversation = \{/);
assert.match(source, /bindStream\(ms\)/);
assert.match(source, /setState\(st\)/);
assert.match(source, /setOutputLevel\(x\)/);
assert.match(source, /setLevel\(x\)/);

/* The dock owns mute; the original composer mic is not intercepted or restyled as a mute toggle. */
assert.doesNotMatch(source, /function guard\(e\)|compose\.addEventListener\(ty, guard/);
assert.doesNotMatch(source, /\.ob-vc #obotMic|\.obot-compose\.ob-vc #obotMic/);

/* Appearance layer only: no getUserMedia, provider fetch or direct WebSocket. */
const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
assert.doesNotMatch(code, /getUserMedia|WebSocket|fetch\(|apiKey/i);
assert.match(source, /prefers-reduced-motion/);

console.log('[ORBIT X] conversation-mode checks passed: composer trigger, bottom dock, mic FLIP handoff, mute/speaker/end controls, voice settings, engine hooks, cache version 1.3.4.');
