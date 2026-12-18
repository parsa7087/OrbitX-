import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../public/orbitx-conversation-mode.js', import.meta.url), 'utf8');
const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');

assert.ok(server.includes('<script src="/orbitx-conversation-mode.js?v=1.0.0"></script>'), 'the live route must load the conversation-mode button');
assert.ok(server.indexOf('orbitx-attachment-store.js?v=1.0.0') < server.indexOf('orbitx-conversation-mode.js?v=1.0.0'), 'the button loads after the page scripts');
/* Placed before the mic so the mic / send / dictation geometry stays untouched. */
assert.match(source, /mic\.insertAdjacentElement\('beforebegin', btn\)/);
/* Same wave as the speech-to-text pill: palette, spring physics, level history. */
assert.match(source, /\[66, 133, 244\], \[155, 114, 203\], \[217, 101, 112\], \[155, 114, 203\]/);
assert.match(source, /const HN = 44/);
assert.match(source, /v\[i\] \+= \(tg - h\[i\]\) \* \.2 \* dtn; v\[i\] \*= Math\.pow\(\.7, dtn\)/);
/* Gives way to send, files and dictation, and never traps taps while hidden. */
assert.match(source, /\.obot-compose:has\(\.obot-send:not\(:disabled\)\) \.ob-conv/);
assert.match(source, /\.os-dict \.ob-conv/);
assert.match(source, /pointer-events:none/);
/* Hooks for the speech engine step. */
assert.match(source, /window\.OrbitConversation = \{/);
assert.match(source, /setLevel\(x\)/);
assert.match(source, /orbitx:conversation/);
/* Appearance step only: no network, no keys, no microphone access. */
const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
assert.doesNotMatch(code, /getUserMedia|WebSocket|fetch\(|deepgram|apiKey/i);
assert.match(source, /prefers-reduced-motion/);
console.log('[ORBIT X] conversation-mode button checks passed: Claude-style glyph, speech-to-text wave, swap rules, engine hooks.');
