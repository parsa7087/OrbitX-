import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../public/orbitx-conversation-mode.js', import.meta.url), 'utf8');
const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');

assert.match(server, /<script src="\/orbitx-conversation-mode\.js\?v=1\.3\.3"><\/script>/,
  'the live route must load conversation-mode version 1.3.3');
assert.ok(server.indexOf('orbitx-attachment-store.js?v=1.0.0') < server.indexOf('orbitx-conversation-mode.js?v=1.3.3'),
  'conversation mode loads after the attachment store and page scripts');

/* The voice-mode button stays inside the composer and before the existing mic. */
assert.match(source, /mic\.insertAdjacentElement\('beforebegin', btn\)/);
assert.match(source, /const SIZE = 42, N = 5/);
assert.match(source, /const STOPS = \[\[66, 133, 244\], \[155, 114, 203\], \[217, 101, 112\], \[155, 114, 203\]\]/);
assert.match(source, /const HN = 44/);
assert.match(source, /v\[i\] \+= \(tg - h\[i\]\) \* \.2 \* dtn; v\[i\] \*= Math\.pow\(\.7, dtn\)/);

/* It gives way to send, files and dictation without intercepting hidden composer actions. */
assert.match(source, /\.obot-compose:has\(\.obot-send:not\(:disabled\)\) \.ob-conv/);
assert.match(source, /\.obot-compose\.os-dict \.ob-conv/);
assert.match(source, /\.obot-compose\.op-files \.ob-conv/);
assert.match(source, /pointer-events:none/);

/* Mic mute / unmute is guarded in capture phase so speech-to-text cannot start accidentally. */
assert.match(source, /function guard\(e\)/);
assert.match(source, /compose\.addEventListener\(ty, guard, true\)/);
assert.match(source, /compose\.classList\.add\('ob-vc'\)/);
assert.match(source, /compose\.classList\.remove\('ob-vc'\)/);
assert.match(source, /\.ob-vc #obotMic\.ob-muted/);
assert.match(source, /\.ob-slash/);
assert.match(source, /orbitx:conversation-mute/);
assert.match(source, /toggleMute: \(\) => setMuted\(!muted\)/);
assert.match(source, /muted = false; leaveVoice\(\)/);
assert.match(source, /!panel\.classList\.contains\('active'\)/);
assert.match(source, /Mute microphone/);

/* Voice list, selection, sample preview and engine events remain available in the composer. */
assert.match(source, /class="ob-vchip"|el\('button', 'ob-vchip'\)/);
assert.match(source, /el\('div', 'ob-vwrap'\)/);
assert.match(source, /class="ob-vsheet"|el\('div', 'ob-vsheet'\)/);
assert.match(source, /role', 'radiogroup'/);
assert.match(source, /id: 'sara', name: 'Sara'[\s\S]*id: 'myriam', name: 'Myriam'[\s\S]*id: 'javid', name: 'Javid'[\s\S]*id: 'kasra', name: 'Kasra'/);
assert.match(source, /function placePill\(anim\)/);
assert.match(source, /orbitx:conversation-voice/);
assert.match(source, /orbitx:conversation-voices-retry/);
assert.match(source, /orbitx:conversation-preview/);
assert.match(source, /setVoices,/);
assert.match(source, /getVoice: \(\) => voiceId/);

/* Public engine hooks are present; this appearance layer does not open a mic or call a provider. */
assert.match(source, /window\.OrbitConversation = \{/);
assert.match(source, /setState\(st\)/);
assert.match(source, /setOutputLevel\(x\)/);
assert.match(source, /bindStream\(ms\)/);
assert.match(source, /setSpeaker,/);
assert.match(source, /setLevel\(x\)/);
assert.match(source, /orbitx:conversation-speaker/);
assert.match(source, /orbitx:conversation'/);
const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
assert.doesNotMatch(code, /getUserMedia|WebSocket|fetch\(|apiKey/i,
  'the appearance layer must not access the microphone or make provider requests');
assert.match(source, /prefers-reduced-motion/);

console.log('[ORBIT X] conversation-mode checks passed: composer button, waveform, send/files/dictation swap, mic mute toggle, voice picker, engine hooks, cache version 1.3.3.');
