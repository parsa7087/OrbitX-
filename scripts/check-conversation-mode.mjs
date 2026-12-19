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
/* The settings button is back: sliders icon at the top of the voice screen, opening a bottom sheet with the voice list. */
assert.match(source, /class="vs-sq vs-pop vs-cfg"/, 'the voice screen has the settings button');
assert.match(source, /settings: svgi\(/, 'the settings button draws Claude-style sliders');
assert.match(source, /class="vs-sheet"/, 'the voice list lives in a bottom sheet');
assert.match(source, /role="radiogroup"/, 'the voices are a radio group');
assert.match(source, /orbitx:conversation-voice'/, 'the chosen voice is announced to the engine');
assert.match(source, /setVoices,/);
assert.match(source, /getVoice: \(\) => voiceId/);
assert.match(source, /if \(sheetOpen\) closeSheet\(true\); else set\(false\)/, 'Escape closes the sheet first, then the conversation');
assert.match(source, /closeSheet\(\);\s*muted = false; leaveVoice\(\)/, 'ending a conversation closes the sheet');
assert.match(source, /\.sheet-open \.vs-v\{opacity:1/, 'voice rows rise one after another');
assert.match(source, /@keyframes vseq/, 'the playing voice shows an equaliser');
assert.doesNotMatch(source, /orbitx:conversation-ui/);
/* The four voices, in this order, and one highlight that glides between them. */
assert.match(source, /id: 'sara', name: 'Sara'[\s\S]*id: 'myriam', name: 'Myriam'[\s\S]*id: 'javid', name: 'Javid'[\s\S]*id: 'kasra', name: 'Kasra'/, 'the four voices are fixed');
assert.match(source, /\.vs-pill\{position:absolute/, 'one shared highlight');
assert.match(source, /function placePill\(anim\)/, 'the highlight glides to the chosen voice');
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
/* Appearance step only: no network, no keys, no microphone access (voice samples are played from URLs the engine hands over). */
const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
assert.doesNotMatch(code, /getUserMedia|WebSocket|fetch\(|deepgram|apiKey/i);
assert.match(source, /prefers-reduced-motion/);
/* Fullscreen regression: the voice UI is a body portal, not clipped to the bot panel. */
assert.match(source, /position:fixed;inset:0;z-index:2147482000;pointer-events:auto/, 'voice screen covers the whole viewport and intercepts background taps');
assert.match(source, /document\.body\.append\(vs\)/, 'voice surface is portaled to body so panel bounds cannot split it');
assert.match(source, /css\.replaceAll\('#botPanel \.ob-vs', 'body > \.ob-vs'\)/, 'voice styles follow the portal');
assert.match(source, /document\.body\.append\(el\)/, 'the flying mic ghost uses the same viewport layer');
assert.match(source, /position:fixed;z-index:2147482001/, 'the flying mic remains above the fullscreen overlay');
assert.match(source, /root\.classList\.add\('orbitx-conversation-open'\)/, 'background page scroll locks while voice mode is open');
assert.match(source, /root\.classList\.remove\('orbitx-conversation-open'\)/, 'background page scroll unlocks after closing');
assert.match(source, /#botPanel>\.gm-stage-aura/, 'the legacy fixed mic aura is hidden while conversation mode is active');
assert.match(source, /br\.left \+ br\.width \/ 2\) \+ 'px'/, 'circle reveal origin is measured in viewport coordinates');
console.log('[ORBIT X] conversation-mode button checks passed: Claude-style glyph, speech-to-text wave, swap rules, mic mute / unmute toggle, voice settings sheet, engine hooks.');