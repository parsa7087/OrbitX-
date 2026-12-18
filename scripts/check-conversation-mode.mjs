import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../public/orbitx-conversation-mode.js', import.meta.url), 'utf8');
const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');

assert.match(server, /<script src="\/orbitx-conversation-mode\.js\?v=1\.3\.\d+"><\/script>/, 'the live route must load the conversation-mode button');
assert.ok(server.indexOf('orbitx-attachment-store.js?v=1.0.0') < server.indexOf('orbitx-conversation-mode.js?v='), 'the button loads after the page scripts');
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
/* The mic button becomes mute / unmute while a conversation is on (Claude-style). */
assert.match(source, /compose\.addEventListener\(ty, guard, true\)/, 'mic taps are intercepted in the capture phase, so dictation cannot start');
assert.match(source, /compose\.classList\.add\('ob-vc'\)/);
assert.match(source, /compose\.classList\.remove\('ob-vc'\)/);
assert.match(source, /\.ob-vc #obotMic\.ob-muted/);
assert.match(source, /\.ob-slash/);
assert.match(source, /orbitx:conversation-mute/);
assert.match(source, /toggleMute: \(\) => setMuted\(!muted\)/);
assert.match(source, /muted = false; leaveVoice\(\)/, 'ending a conversation always unmutes and restores the mic');
assert.match(source, /!panel\.classList\.contains\('active'\)/, 'leaving the bot screen ends the conversation');
assert.match(source, /Mute microphone/);
/* Claude-style voice screen: circle reveal from the wave button, state halos, big mute, speaker, end. */
assert.match(source, /clip-path:circle\(0px at var\(--ox,50%\) var\(--oy,92%\)\)/, 'the screen opens as a circle out of the wave button');
assert.match(source, /@property --g1/, 'halo colours animate between states');
assert.match(source, /\.st-speak\{--g1:rgb\(84,160,255\)/, 'halos are a blue gradient in every state');
assert.doesNotMatch(source, /vs-set|orbitx:conversation-ui/, 'the settings button is gone');
assert.match(source, /vs-halo/);
assert.match(source, /\.st-listen\.is-muted/);
assert.match(source, /vs-edge/);
assert.match(source, /vs-mute/);
assert.match(source, /setState\(s\)/);
assert.match(source, /setOutputLevel\(x\)/);
assert.match(source, /orbitx:conversation-speaker/);
assert.match(source, /e\.key === 'Escape' && active/);
/* First open is smooth: keyboard closes first, layers are pre-painted, composer restyle waits until covered. */
assert.match(source, /function settle\(cb\)/, 'the screen opens only after the keyboard has finished resizing the page');
assert.match(source, /function warm\(\)/);
assert.match(source, /\.ob-vs\.warm\{visibility:visible;clip-path:none;opacity:\.003/);
assert.match(source, /function applyVc\(delay\)/);
assert.doesNotMatch(source, /micOrig = \{[^}]*\};\s*compose\.classList\.add\('ob-vc'\)/, 'the composer restyle is not applied at the tap');
/* The mic flies to the big mute button at the bottom and back (FLIP ghost), always cleaned up. */
assert.match(source, /function flyMic\(dir, tcx, tcy\)/);
assert.match(source, /function endFlight\(keepAway\)/);
assert.match(source, /ob-mic-away/);
assert.match(source, /vs-await/);
assert.match(source, /move\.onfinish = done/);
assert.match(source, /setTimeout\(done, dur \+ delay \+ 250\)/, 'a fallback timer always removes the ghost');
/* Appearance step only: no network, no keys, no microphone access. */
const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
assert.doesNotMatch(code, /getUserMedia|WebSocket|fetch\(|deepgram|apiKey/i);
assert.match(source, /prefers-reduced-motion/);
console.log('[ORBIT X] conversation-mode button checks passed: Claude-style glyph, speech-to-text wave, swap rules, mic mute / unmute toggle, engine hooks.');