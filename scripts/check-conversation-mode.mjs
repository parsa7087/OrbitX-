import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../public/orbitx-conversation-mode.js', import.meta.url), 'utf8');
const server = (await readFile(new URL('../src/pages.js', import.meta.url), 'utf8')) + '\n' + (await readFile(new URL('../server.js', import.meta.url), 'utf8'));

assert.match(server, /<script src="\/orbitx-conversation-mode\.js\?v=16"><\/script>/,
  'the assembled page loads the newly cached conversation-mode script');
assert.equal((server.match(/orbitx-conversation-mode\.js\?v=16/g) || []).length, 1,
  'server injects exactly one conversation-mode script');
assert.ok(server.indexOf("orbitV1495Html = orbitV1495Html.replace('</body>'") >= 0,
  'conversation-mode script is injected at the end of the assembled HTML body');
assert.ok(server.indexOf('orbitx-attachment-store.js?v=1.2.0-chat-followup-file-context') < server.indexOf('orbitx-conversation-mode.js?v=16'),
  'conversation mode loads after the attachment store and page scripts');
assert.ok(server.indexOf('orbitx-conversation-mode.js?v=16') < server.indexOf('orbit-voice.js?v=1.9.2-live-audio-backpressure-latency'),
  'the voice engine remains loaded after the conversation UI module');
assert.ok(server.includes("const orbitVoiceScript = '<script type=\"module\" src=\"/orbit-voice.js?v=1.9.2-live-audio-backpressure-latency\"></script>';"),
  'the orbit-voice.js asset is versioned to refresh the live voice fixes');

/* Conversation button and bottom dock. */
assert.match(source, /mic\.insertAdjacentElement\('beforebegin', btn\)/);
assert.match(source, /document\.body\.append\(dock\)/);
assert.match(source, /document\.body\.append\(chip\)/);
assert.match(source, /document\.body\.append\(wrap\)/);
assert.match(source, /document\.body\.append\(halo\)/);
assert.match(source, /\.obot-compose\.ob-vc\{opacity:0!important;pointer-events:none!important/);
assert.match(source, /dock\.classList\.add\('show'\)/);
assert.match(source, /dock\.classList\.remove\('show'\)/);

/* The dock microphone moves from the original composer position and returns on exit. */
assert.match(source, /function fly\(back\)/);
assert.match(source, /mic\.getBoundingClientRect\(\)/);
assert.match(source, /dMic\.getBoundingClientRect\(\)/);
assert.match(source, /fly\(false\)/);
assert.match(source, /fly\(true\)/);

/* The voice sheet uses one app-owned visibility state, not the browser Popover API. */
assert.match(source, /\.ob-vwrap\{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;color:inherit;z-index:9100;pointer-events:none;overflow:hidden\}/);
assert.match(source, /function openSheet\(\)/);
assert.match(source, /wrap\.hidden = false/);
assert.match(source, /wrap\.classList\.add\('open'\)/);
assert.match(source, /chip\.classList\.remove\('show'\)/);
assert.match(source, /function closeSheet\(refocus\)/);
assert.match(source, /wrap\.classList\.remove\('open'\)/);
assert.match(source, /wrap\.hidden = true/);
assert.match(source, /const cancelSheetMotion = \(\) =>/);
assert.match(source, /cancelSheetMotion\(\)/);
assert.match(source, /const tok = \+\+closeTok/);
assert.doesNotMatch(source, /showPopover|hidePopover|:popover-open|wrap\.popover/);
/* Quick tap cycles voices; long press opens the full sheet. The hero orb supports swipe switching and tap-to-expand. */
assert.match(source, /const stepVoice = d =>/);
assert.match(source, /chip\.addEventListener\('click', \(\) => \{ if \(held\) \{ held = false; return; \} stepVoice\(1\); \}\)/);
assert.match(source, /chip\.addEventListener\('pointerdown', \(\) => \{ held = false; unhold\(\); hold = setTimeout\(\(\) => \{ held = true; buzz\(12\); openSheet\(\); \}, 450\); \}\)/);
assert.match(source, /stage\.addEventListener\('pointerup', e =>/);
assert.match(source, /stage\.addEventListener\('click', e => \{ e\.stopPropagation\(\); if \(!swiped\) setBig\(!big\); \}\)/);

/* Prevent the page/bot outside-click handlers from treating dock, voice chip or sheet taps as outside taps. */
assert.match(source, /\['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'focusin', 'focusout'\]/);
assert.match(source, /\[wrap, dock, chip\]\.forEach\(n => n\.addEventListener\(ty, e => e\.stopPropagation\(\)\)\)/);
assert.match(source, /bd\.addEventListener\('click', \(\) => closeSheet\(true\)\)/);

/* Brief panel class changes during sheet/popover opening must not end the conversation. */
assert.match(source, /let offT = 0/);
assert.match(source, /const preserveVoiceControl = \(\) =>/);
assert.match(source, /window\.OrbitXVoiceControl\?\.isEnabled\?\.\(\)/);
assert.match(source, /document\.addEventListener\('orbitx:voice-control-state', syncConversationPanel\)/);
assert.match(source, /if \(panel\.classList\.contains\('active'\) \|\| preserveVoiceControl\(\)\)/);
assert.match(source, /if \(active && !panel\.classList\.contains\('active'\) && !preserveVoiceControl\(\)\) set\(false\)/);

/* Voice picker and event bridge remain intact. */
assert.match(source, /id: 'sara', name: 'Sara'[\s\S]*id: 'myriam', name: 'Myriam'[\s\S]*id: 'javid', name: 'Javid'[\s\S]*id: 'kasra', name: 'Kasra'/);
assert.match(source, /orbitx:conversation-voice/);
assert.match(source, /orbitx:conversation-voices-retry/);
assert.match(source, /orbitx:conversation-preview/);
assert.match(source, /orbitx:conversation-speaker/);
assert.match(source, /orbitx:conversation-mute/);
assert.match(source, /window\.OrbitConversation = \{/);
assert.match(source, /openSettings: openSheet/);
assert.match(source, /closeSettings: \(\) => closeSheet\(true\)/);
assert.match(source, /setVoices,/);
assert.match(source, /setVoicesState,/);
assert.match(source, /bindStream\(ms\)/);

/* Decorative WebGL must remain bounded and fail closed to CSS without breaking the voice UI. */
assert.ok(source.includes('function glPaint(o, force = false)'), 'shader renderer exposes a throttled paint path');
assert.ok(source.includes('o.hero && !lowQ ? 15 : 42'), 'only the hero orb paints every frame; small orbs and slow devices stay capped');
assert.ok(source.includes('Math.min(320, Math.round((o.cw || (o.cw = o.e.clientWidth)) * d * .8))'),
  'shader pixel work is bounded on mobile GPUs');
assert.ok(source.includes('glDead = true;\n      glOff(o);'),
  'a lost GPU context falls back to CSS without throwing through voice startup');

const engine = await readFile(new URL('../public/orbit-voice.js', import.meta.url), 'utf8');
/* The exact event names and detail keys sent by the new UI must be consumed by the engine. */
assert.ok(source.includes("detail: { active: on }"));
assert.ok(engine.includes("document.addEventListener('orbitx:conversation', event =>"));
assert.ok(engine.includes('event.detail?.active'));
assert.ok(source.includes('detail: { muted: m }'));
assert.ok(engine.includes("document.addEventListener('orbitx:conversation-mute', event =>"));
assert.ok(engine.includes('event.detail?.muted'));
assert.ok(source.includes('detail: { on }'));
assert.ok(engine.includes("document.addEventListener('orbitx:conversation-speaker', event =>"));
assert.ok(engine.includes('event.detail?.on'));
assert.ok(source.includes('detail: { playing }'));
assert.ok(engine.includes("document.addEventListener('orbitx:conversation-preview', event =>"));
assert.ok(engine.includes('event.detail?.playing'));
assert.ok(engine.includes("document.addEventListener('orbitx:conversation-voice', event =>"));
assert.ok(engine.includes('queueVoiceRestart()'));
assert.ok(engine.includes('S.session.setMicMuted(S.muted || S.previewing)'));
assert.ok(engine.includes('S.session.setVolume({ volume: S.speaker ? 1 : 0 })'));
assert.ok(engine.includes('OC.setLevel(S.muted ? 0 : Math.min(1, Math.max(0, input)))'));
assert.ok(engine.includes('OC.setOutputLevel(S.speaker ? Math.min(1, Math.max(0, output)) : 0)'));
assert.ok(engine.includes('OC.setState('));

/* This UI file does not acquire a microphone or make provider/network requests. */
const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
assert.doesNotMatch(code, /getUserMedia|WebSocket|fetch\(|apiKey/i);
assert.match(source, /prefers-reduced-motion/);

console.log('[ORBIT X] conversation-mode checks passed: UI/engine event bridge, mic/speaker control, realtime-safe WebGL rendering, voice selection, and script order.');
