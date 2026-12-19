/* ORBIT X conversation-mode button (appearance step).
 * A round voice-mode button in the bot composer, drawn like Claude's: a light circle with a five-bar
 * waveform glyph. While active, the bars come alive with the SAME sound-wave animation the speech-to-text
 * pill uses (palette, centre-weighted envelope, spring-damped bars, level history), scaled to the button.
 *
 * While a conversation is on, the composer's microphone button turns into Claude's mute / unmute toggle:
 * tap it to mute (a slash draws across the mic, the wave drops to quiet dots) and tap again to unmute.
 * Dictation is paused for that time, so the mic can never start speech-to-text by accident.
 *
 * The whole bot screen turns into Claude's voice screen: it opens as a circle growing out of the wave button,
 * the screen edges and the floor of the page glow with soft blue gradient halos whose shade and strength follow
 * the state (listening = calm blue, thinking = slow deep-blue breathing, AI speaking = bright light blue), and the
 * big round mute button, speaker and end buttons sit at the bottom exactly like Claude's.
 *
 * This step is UI only. The speech engine (Deepgram Flux) plugs in later through window.OrbitConversation:
 *   OrbitConversation.setLevel(0..1)   live microphone / voice level; without it a soft demo level plays
 *   OrbitConversation.start() / stop() / isActive()
 *   OrbitConversation.mute() / unmute() / toggleMute() / setMuted(bool) / isMuted()
 *   OrbitConversation.bindStream(MediaStream|null)   its audio tracks follow the mute switch
 *   OrbitConversation.setState('listening'|'thinking'|'speaking'|'')   drives the halos; '' = UI preview cycle
 *   OrbitConversation.setOutputLevel(0..1)   level of the AI's voice while it speaks (halos pulse with it)
 *   OrbitConversation.setSpeaker(bool) / isSpeakerOn()   the speaker button (AI voice on / off)
 *   'orbitx:conversation-speaker' CustomEvent, detail { on }
 *   Voice settings (the sliders button at the top of the voice screen opens a bottom sheet with the voice list):
 *   OrbitConversation.setVoices([{ id, name, desc, descEn, preview }])   fills the list (preview = audio URL played on tap)
 *   OrbitConversation.setVoicesState('loading'|'ready'|'error')   skeleton rows / retry row
 *   OrbitConversation.getVoice() / setVoice(id)   the chosen voice id (remembered on this device)
 *   OrbitConversation.openSettings() / closeSettings()
 *   'orbitx:conversation-voice' CustomEvent, detail { id, voice, user, changed }
 *   'orbitx:conversation-voices-retry' CustomEvent (the retry row was tapped)
 *   'orbitx:conversation-preview' CustomEvent, detail { playing }  (a voice sample starts / stops)
 *   'orbitx:conversation' CustomEvent on the button, detail { active }
 *   'orbitx:conversation-mute' CustomEvent on the button, detail { muted }  (the engine stops sending audio while muted) */
(() => {
  'use strict';
  const panel = document.getElementById('botPanel');
  const compose = panel && panel.querySelector('.obot-compose');
  const mic = compose && compose.querySelector('.obot-mic');
  if (!compose || !mic || window.OrbitConversation || compose.querySelector('.ob-conv')) return;

  const root = document.documentElement;
  const isEn = () => root.lang === 'en';
  const T = (fa, en) => (isEn() ? en : fa);
  const still = () => root.classList.contains('orbitx-reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sm = f => f * f * (3 - 2 * f);

  /* Geometry shared by the static glyph and the canvas bars, in CSS px of the 42px button. */
  const SIZE = 42, N = 5, S = 4.9, BW = 2.8, DOT = 2.8, MAXH = 25;
  const GLYPH = [7, 13, 20, 11, 6];

  const css = `
#botPanel .obot-compose .ob-conv{position:relative;flex:0 0 42px;width:42px;height:42px;margin:0;padding:0;border:0;border-radius:50%;display:grid;place-items:center;cursor:pointer;z-index:3;overflow:visible;
 color:var(--bg2,#0b1220);background:var(--text,#f4f7ff);-webkit-tap-highlight-color:transparent;touch-action:manipulation;align-self:center;
 box-shadow:0 6px 16px -8px color-mix(in srgb,#000 70%,transparent),inset 0 1px 0 color-mix(in srgb,#fff 55%,transparent);
 transition:flex-basis .38s cubic-bezier(.32,.72,0,1),width .38s cubic-bezier(.32,.72,0,1),margin .38s cubic-bezier(.32,.72,0,1),opacity .25s,transform .45s cubic-bezier(.34,1.6,.5,1),background .4s,box-shadow .4s}
#botPanel .obot-compose .ob-conv svg,#botPanel .obot-compose .ob-conv canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;transition:opacity .22s}
#botPanel .obot-compose .ob-conv svg rect{fill:currentColor}
#botPanel .obot-compose .ob-conv canvas{opacity:0}
@media(hover:hover){#botPanel .obot-compose .ob-conv:hover{transform:scale(1.06)}}
#botPanel .obot-compose .ob-conv:active{transform:scale(.92);transition-duration:.38s,.38s,.38s,.25s,.1s,.4s,.4s}
#botPanel .obot-compose .ob-conv:focus-visible{outline:2px solid var(--a,#65eadb);outline-offset:3px}
#botPanel .obot-compose .ob-conv.on{background:color-mix(in srgb,var(--bg2,#0b1220) 88%,var(--a,#65eadb));
 box-shadow:0 0 0 calc(2px + var(--lv,0) * 3.5px) color-mix(in srgb,var(--a,#65eadb) calc(22% + var(--lv,0) * 34%),transparent),0 10px 24px -9px color-mix(in srgb,var(--a,#65eadb) 75%,transparent),inset 0 0 0 1px color-mix(in srgb,#fff 12%,transparent)}
#botPanel .obot-compose .ob-conv.on svg{opacity:0}
#botPanel .obot-compose .ob-conv.on canvas{opacity:1}
/* Same swap Claude does: once there is something to send (or files / dictation), the voice button gives way. */
#botPanel .obot-compose:has(.obot-send:not(:disabled)) .ob-conv,#botPanel .obot-compose.os-dict .ob-conv,#botPanel .obot-compose.op-files .ob-conv{
 flex-basis:0;width:0;margin-inline-start:-7px;opacity:0;transform:scale(.4);pointer-events:none;overflow:hidden}
#botPanel .obot-compose.os-dict .ob-conv{transition:none}
/* During a conversation the button stays put (it ends the conversation) and the mic becomes mute / unmute. */
#botPanel .obot-compose.ob-vc .ob-conv.on.ob-conv{flex-basis:42px;width:42px;margin-inline-start:0;opacity:1;transform:none;pointer-events:auto;overflow:visible}
#botPanel .obot-compose.ob-vc textarea{pointer-events:none;opacity:.45;transition:opacity .3s}
html body #botPanel .obot-compose.ob-vc .obot-send{opacity:0!important;visibility:hidden!important;pointer-events:none!important}
html body #botPanel .obot-compose.ob-vc #obotMic{--ob-mic-bg:color-mix(in srgb,var(--text,#f4f7ff) 13%,var(--bg2,#0b1220));opacity:1!important;visibility:visible!important;pointer-events:auto!important;scale:1;rotate:0deg;animation:none!important;\
 border-radius:50%;color:var(--text,#f4f7ff);background:var(--ob-mic-bg);\
 box-shadow:0 0 0 calc(1.5px + var(--lv,0) * 4px) color-mix(in srgb,var(--a,#65eadb) calc(14% + var(--lv,0) * 40%),transparent),inset 0 0 0 1px color-mix(in srgb,var(--text,#f4f7ff) 16%,transparent),0 6px 16px -8px color-mix(in srgb,#000 70%,transparent);\
 transition:border-radius .55s cubic-bezier(.34,1.45,.5,1),background .35s,color .35s,box-shadow .3s,transform .45s cubic-bezier(.34,1.6,.5,1),opacity .2s}
html body #botPanel .obot-compose.ob-vc #obotMic::before,html body #botPanel .obot-compose.ob-vc #obotMic::after{display:none}
html body #botPanel .obot-compose.ob-vc #obotMic svg{filter:none;transform:none;transition:none}
html body #botPanel .obot-compose.ob-vc #obotMic.ob-muted{--ob-mic-bg:color-mix(in srgb,var(--bad,#ff8299) 72%,#2a0a10);color:#fff;background:var(--ob-mic-bg);\
 box-shadow:inset 0 0 0 1px color-mix(in srgb,#fff 18%,transparent),0 8px 20px -9px color-mix(in srgb,var(--bad,#ff8299) 80%,transparent)}
#botPanel .obot-mic .ob-slash,#botPanel .obot-mic .ob-slash-gap{fill:none;stroke-linecap:round;stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset .34s cubic-bezier(.3,.7,.2,1)}
#botPanel .obot-mic .ob-slash-gap{stroke:var(--ob-mic-bg,transparent);stroke-width:5.2}
#botPanel .obot-mic.ob-muted .ob-slash,#botPanel .obot-mic.ob-muted .ob-slash-gap{stroke-dashoffset:0}
html.orbitx-reduce-motion #botPanel .obot-compose .ob-conv,html.orbitx-reduce-motion #botPanel .obot-compose .ob-conv *{transition:none!important}
html.orbitx-reduce-motion #botPanel .obot-mic .ob-slash,html.orbitx-reduce-motion #botPanel .obot-mic .ob-slash-gap{transition:none}
@media(prefers-reduced-motion:reduce){#botPanel .obot-compose .ob-conv,#botPanel .obot-compose .ob-conv *{transition:none!important}#botPanel .obot-mic .ob-slash,#botPanel .obot-mic .ob-slash-gap{transition:none}}

/* ───────── the voice screen (Claude-style): blue halos, big mute button, speaker, end ───────── */
@property --g1{syntax:'<color>';inherits:true;initial-value:rgb(56,128,255)}
@property --g2{syntax:'<color>';inherits:true;initial-value:rgb(96,172,255)}
@property --g3{syntax:'<color>';inherits:true;initial-value:rgb(30,84,222)}
html.orbitx-conversation-open,html.orbitx-conversation-open body{overflow:hidden!important;overscroll-behavior:none!important}
html.orbitx-conversation-open #botPanel>.gm-stage-aura{display:none!important;opacity:0!important}
#botPanel .ob-vs{position:fixed;inset:0;z-index:2147482000;pointer-events:auto;direction:ltr;overflow:hidden;isolation:isolate;background:color-mix(in srgb,var(--bg2,#0b1220) 94%,#050a14 6%);-webkit-tap-highlight-color:transparent;
 --g1:rgb(56,128,255);--g2:rgb(96,172,255);--g3:rgb(30,84,222);--gl:0;--lv:0;
 clip-path:circle(0px at var(--ox,50%) var(--oy,92%));visibility:hidden;
 transition:clip-path .62s cubic-bezier(.65,0,.35,1),visibility 0s .62s,--g1 1.5s ease,--g2 1.5s ease,--g3 1.5s ease}
#botPanel .ob-vs.on{clip-path:circle(160vmax at var(--ox,50%) var(--oy,92%));visibility:visible;
 transition:clip-path 1.15s cubic-bezier(.16,1,.3,1),visibility 0s,--g1 1.5s ease,--g2 1.5s ease,--g3 1.5s ease}
/* One blue family for every state, like Claude: deeper and calmer while thinking, lighter and brighter while it speaks. */
#botPanel .ob-vs.st-think{--g1:rgb(66,118,238);--g2:rgb(112,150,255);--g3:rgb(38,86,206)}
#botPanel .ob-vs.st-speak{--g1:rgb(84,160,255);--g2:rgb(152,208,255);--g3:rgb(44,108,250)}
#botPanel .ob-vs.st-listen.is-muted{--g1:rgb(72,92,146);--g2:rgb(56,72,120);--g3:rgb(72,92,146)}
#botPanel .ob-vs .vs-stage{position:absolute;left:0;right:0;bottom:0;height:min(46%,360px);pointer-events:auto;opacity:0;
 background:linear-gradient(to top,var(--bg2,#0b1220) 0,color-mix(in srgb,var(--bg2,#0b1220) 96%,transparent) 55%,transparent 100%);transition:opacity .45s ease}
#botPanel .ob-vs.on .vs-stage{opacity:1;transition:opacity .9s ease .05s}
#botPanel .ob-vs .vs-halo{position:absolute;inset:0;opacity:0;pointer-events:none;transition:opacity .5s ease}
#botPanel .ob-vs.on .vs-halo{opacity:1;transition:opacity 1.6s cubic-bezier(.3,0,.2,1) .1s}
#botPanel .ob-vs .vs-edge{position:absolute;inset:0;opacity:calc(.3 + var(--gl) * .7);
 box-shadow:inset 0 0 72px -8px color-mix(in srgb,var(--g1) 44%,transparent),inset 0 -120px 140px -70px color-mix(in srgb,var(--g2) 40%,transparent)}
#botPanel .ob-vs .vs-glow{position:absolute;left:0;right:0;bottom:0;height:64%;translate:0 34%;transition:translate .5s ease-in}
#botPanel .ob-vs.on .vs-glow{translate:0 0;transition:translate 1.7s cubic-bezier(.16,1,.3,1)}
#botPanel .ob-vs .vs-b{position:absolute;bottom:-34%;width:92%;aspect-ratio:1.45;border-radius:50%;display:block;will-change:translate,rotate,scale,opacity;
 opacity:calc(.32 + var(--gl) * .68);scale:calc(.8 + var(--gl) * .5);transform-origin:50% 62%;
 background:radial-gradient(closest-side,color-mix(in srgb,var(--c) 88%,transparent),color-mix(in srgb,var(--c) 34%,transparent) 55%,transparent)}
#botPanel .ob-vs .vs-b1{--c:var(--g1);left:4%;animation:vsd1 9s ease-in-out infinite}
#botPanel .ob-vs .vs-b2{--c:var(--g2);left:-40%;width:80%;animation:vsd2 12s ease-in-out infinite}
#botPanel .ob-vs .vs-b3{--c:var(--g3);right:-40%;width:80%;animation:vsd3 14.5s ease-in-out infinite}
@keyframes vsd1{0%,100%{translate:-5% 1%;rotate:-3deg}50%{translate:5% -5%;rotate:4deg}}
@keyframes vsd2{0%,100%{translate:0 3%;rotate:6deg}50%{translate:18% -6%;rotate:-5deg}}
@keyframes vsd3{0%,100%{translate:0 -2%;rotate:-6deg}50%{translate:-18% 5%;rotate:5deg}}
#botPanel .ob-vs .vs-top{position:absolute;top:calc(env(safe-area-inset-top,0px) + 14px);right:14px;display:flex;gap:6px;pointer-events:auto}
#botPanel .ob-vs .vs-ctl{position:absolute;left:0;right:0;bottom:0;display:flex;flex-direction:column;align-items:center;gap:22px;padding-bottom:calc(env(safe-area-inset-bottom,0px) + 26px)}
#botPanel .ob-vs .vs-row{display:flex;gap:12px;align-items:center}
#botPanel .ob-vs button{appearance:none;border:0;margin:0;padding:0;display:grid;place-items:center;cursor:pointer;pointer-events:auto;color:#f4f4f2;font:inherit;
 background:color-mix(in srgb,#fff 11%,transparent);-webkit-tap-highlight-color:transparent;touch-action:manipulation}
#botPanel .ob-vs button:focus-visible{outline:2px solid var(--g2);outline-offset:3px}
#botPanel .ob-vs .vs-sq{width:46px;height:46px;border-radius:18px}
#botPanel .ob-vs .vs-sq[aria-pressed=true]{background:color-mix(in srgb,#fff 24%,transparent)}
#botPanel .ob-vs .vs-round{width:44px;height:44px;border-radius:50%}
#botPanel .ob-vs .vs-end{background:#f4f4f2;color:#141414}
#botPanel .ob-vs .vs-mute{width:62px;height:62px;border-radius:50%;
 box-shadow:0 0 0 calc(2px + var(--lv) * 8px) color-mix(in srgb,var(--g2) calc(10% + var(--lv) * 34%),transparent)}
#botPanel .ob-vs.is-muted .vs-mute{background:#e4474b;color:#fff;box-shadow:0 10px 26px -8px rgba(228,71,75,.75)}
#botPanel .ob-vs .vs-mute svg{width:30px;height:30px}
#botPanel .ob-vs .vs-round svg,#botPanel .ob-vs .vs-sq svg{width:24px;height:24px}
#botPanel .ob-vs svg{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;overflow:visible;pointer-events:none}
#botPanel .ob-vs .vs-slash,#botPanel .ob-vs .vs-cut{stroke-dasharray:1;stroke-dashoffset:1;opacity:0;transition:stroke-dashoffset .5s cubic-bezier(.4,0,.2,1),opacity 0s .5s}
#botPanel .ob-vs .vs-cut{stroke:#000;stroke-width:5}
#botPanel .ob-vs.is-muted .vs-mute .vs-slash,#botPanel .ob-vs.is-muted .vs-mute .vs-cut,#botPanel .ob-vs.is-spk-off .vs-spk .vs-slash,#botPanel .ob-vs.is-spk-off .vs-spk .vs-cut{stroke-dashoffset:0;opacity:1;transition:stroke-dashoffset .5s cubic-bezier(.4,0,.2,1),opacity 0s}
/* Everything rises and settles one after another with a soft spring, like Claude's voice screen. */
#botPanel .ob-vs .vs-pop{opacity:0;scale:.6;translate:0 16px;
 transition:opacity .25s ease,scale .3s ease,translate .3s ease,background .5s cubic-bezier(.4,0,.2,1),color .5s cubic-bezier(.4,0,.2,1),box-shadow .35s ease}
#botPanel .ob-vs.on .vs-pop{opacity:1;scale:1;translate:0 0;
 transition:opacity .55s cubic-bezier(.4,0,.2,1) calc(.3s + var(--i,0) * .08s),scale .85s cubic-bezier(.22,1.25,.36,1) calc(.3s + var(--i,0) * .08s),translate .9s cubic-bezier(.16,1,.3,1) calc(.3s + var(--i,0) * .08s),background .5s cubic-bezier(.4,0,.2,1),color .5s cubic-bezier(.4,0,.2,1),box-shadow .35s ease}
#botPanel .ob-vs.on .vs-pop:active{scale:.93;transition:scale .2s cubic-bezier(.3,0,.3,1),background .5s cubic-bezier(.4,0,.2,1),color .5s cubic-bezier(.4,0,.2,1)}
#botPanel .obot-log{transition:opacity .5s ease}
#botPanel.ob-vc-hide-log .obot-log{opacity:0}
html.orbitx-reduce-motion #botPanel .ob-vs,html.orbitx-reduce-motion #botPanel .ob-vs *{transition-duration:.01s!important;transition-delay:0s!important;animation:none!important}
@media(prefers-reduced-motion:reduce){#botPanel .ob-vs,#botPanel .ob-vs *{transition-duration:.01s!important;transition-delay:0s!important;animation:none!important}}
/* First-open smoothness: the heavy layers are painted once in the background (.warm, invisible) and the blobs only move while the screen is on. */
#botPanel .ob-vs:not(.on):not(.warm) .vs-b{animation-play-state:paused}
#botPanel .ob-vs.warm{visibility:visible;clip-path:none;opacity:.003;pointer-events:none;transition:none!important}
#botPanel .ob-vs.warm *{transition:none!important;pointer-events:none!important}
#botPanel .ob-vs.warm .vs-stage,#botPanel .ob-vs.warm .vs-halo{opacity:1}
/* The microphone flies from the composer to the big mute button at the bottom (and back), like Claude's. */
#botPanel .ob-vs .vs-mute.vs-await{visibility:hidden}
html body #botPanel .obot-compose.ob-mic-away #obotMic,html body #botPanel .obot-compose.ob-vc.ob-mic-away #obotMic{visibility:hidden!important}
#botPanel .ob-gh{position:fixed;z-index:2147482001;pointer-events:none;border-radius:50%;display:grid;place-items:center;will-change:transform;transform-origin:50% 50%;direction:ltr}
#botPanel .ob-gh i{position:absolute;inset:0;display:block}
#botPanel .ob-gh .gh-to{border-radius:50%;background:color-mix(in srgb,#fff 11%,transparent)}
#botPanel .ob-gh.gh-muted .gh-to{background:#e4474b}
#botPanel .ob-gh svg{position:relative;width:30px;height:30px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;overflow:visible}
#botPanel .ob-gh .vs-slash,#botPanel .ob-gh .vs-cut{display:none}
/* ───────── voice settings: sliders button + bottom sheet with the voice list (Claude-style) ───────── */
#botPanel .ob-vs .vs-sheet-bd{position:absolute;inset:0;z-index:5;background:rgba(3,5,12,.58);opacity:0;visibility:hidden;pointer-events:none;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);transition:opacity .38s ease,visibility 0s .38s}
#botPanel .ob-vs.sheet-open .vs-sheet-bd{opacity:var(--sp,1);visibility:visible;pointer-events:auto;transition:opacity .5s ease,visibility 0s}
#botPanel .ob-vs.drag.sheet-open .vs-sheet-bd,#botPanel .ob-vs.drag.sheet-open .vs-sheet{transition:none!important}
#botPanel .ob-vs .vs-sheet{position:absolute;left:0;right:0;bottom:0;margin:0 auto;max-width:560px;z-index:6;max-height:min(76%,540px);display:flex;flex-direction:column;unicode-bidi:isolate;
 border-radius:30px 30px 0 0;color:#f4f4f2;outline:0;pointer-events:none;visibility:hidden;
 background:color-mix(in srgb,#fff 8%,var(--bg2,#0b1220));
 box-shadow:0 -24px 64px -24px rgba(0,0,0,.7),inset 0 1px 0 color-mix(in srgb,#fff 12%,transparent);
 transform:translateY(calc(100% + 28px));transition:transform .46s cubic-bezier(.5,0,.75,0),visibility 0s .46s}
#botPanel .ob-vs.sheet-open .vs-sheet{transform:translateY(var(--dy,0px));visibility:visible;pointer-events:auto;transition:transform .72s cubic-bezier(.16,1,.3,1),visibility 0s}
#botPanel .ob-vs .vs-grab{flex:none;display:grid;place-items:center;height:24px;cursor:grab;touch-action:none}
#botPanel .ob-vs .vs-grab i{display:block;width:38px;height:4.5px;border-radius:3px;background:color-mix(in srgb,#fff 26%,transparent)}
#botPanel .ob-vs .vs-sh-head{flex:none;display:grid;grid-template-columns:36px 1fr 36px;align-items:center;padding:0 14px 8px;touch-action:none}
#botPanel .ob-vs .vs-sh-title{grid-column:2;margin:0;text-align:center;font:inherit;font-size:17px;font-weight:600;letter-spacing:.1px}
#botPanel .ob-vs .vs-sh-x{grid-column:3;width:36px;height:36px;border-radius:50%}
#botPanel .ob-vs .vs-sh-x svg{width:18px;height:18px}
#botPanel .ob-vs .vs-sh-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 10px calc(env(safe-area-inset-bottom,0px) + 18px);scrollbar-width:none}
#botPanel .ob-vs .vs-sh-body::-webkit-scrollbar{display:none}
#botPanel .ob-vs .vs-sh-cap{padding:6px 14px 8px;font-size:13px;color:rgba(244,244,242,.55)}
#botPanel .ob-vs .vs-vlist{display:flex;flex-direction:column;gap:2px}
#botPanel .ob-vs .vs-v{width:100%;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:13px 14px;border-radius:20px;background:transparent;color:inherit;text-align:start;
 opacity:0;translate:0 14px;transition:opacity .2s ease,translate .2s ease,background .35s cubic-bezier(.4,0,.2,1),scale .25s cubic-bezier(.3,0,.3,1)}
#botPanel .ob-vs.sheet-open .vs-v{opacity:1;translate:0 0;transition:opacity .5s cubic-bezier(.4,0,.2,1) calc(.16s + var(--i,0) * .05s),translate .8s cubic-bezier(.16,1,.3,1) calc(.16s + var(--i,0) * .05s),background .35s cubic-bezier(.4,0,.2,1),scale .25s cubic-bezier(.3,0,.3,1)}
#botPanel .ob-vs.sheet-open .vs-v:active{scale:.975}
#botPanel .ob-vs .vs-v{position:relative;z-index:1}
#botPanel .ob-vs .vs-vlist{position:relative}
#botPanel .ob-vs .vs-pill{position:absolute;left:0;right:0;top:0;z-index:0;height:var(--ph,0px);transform:translateY(var(--py,0px));border-radius:20px;pointer-events:none;
 background:color-mix(in srgb,#fff 11%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,#fff 7%,transparent);opacity:0;
 transition:transform .62s cubic-bezier(.22,1.12,.36,1),height .5s cubic-bezier(.22,1.12,.36,1),opacity .25s ease}
#botPanel .ob-vs.sheet-open .vs-pill{opacity:1;transition:transform .62s cubic-bezier(.22,1.12,.36,1),height .5s cubic-bezier(.22,1.12,.36,1),opacity .55s ease .3s}
#botPanel .ob-vs .vs-pill.jump{transition:none!important}
#botPanel .ob-vs .vs-v-txt b{transition:color .35s ease}
#botPanel .ob-vs .vs-v:not(.sel) .vs-v-txt b{color:rgba(244,244,242,.86)}
@media(hover:hover){#botPanel .ob-vs.sheet-open .vs-v:not(.sel):hover{background:color-mix(in srgb,#fff 5%,transparent)}}
#botPanel .ob-vs .vs-v-txt{display:flex;flex-direction:column;gap:3px;min-width:0;align-items:flex-start;text-align:start}
#botPanel .ob-vs .vs-v-txt b{font-size:16.5px;font-weight:600;line-height:1.4}
#botPanel .ob-vs .vs-v-txt small{font-size:13.5px;line-height:1.5;color:rgba(244,244,242,.58)}
#botPanel .ob-vs .vs-v-mark{flex:none;display:grid;place-items:center;width:28px;height:28px;color:var(--g2)}
#botPanel .ob-vs .vs-v-mark>*{grid-area:1/1}
#botPanel .ob-vs .vs-v-mark svg{width:22px;height:22px;stroke-width:2.2;transition:opacity .2s}
#botPanel .ob-vs .vs-v-mark svg path{stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset .42s cubic-bezier(.4,0,.2,1) .05s}
#botPanel .ob-vs .vs-v.sel .vs-v-mark svg path{stroke-dashoffset:0}
#botPanel .ob-vs .vs-v.playing .vs-v-mark svg{opacity:0}
#botPanel .ob-vs .vs-eq{display:flex;align-items:center;gap:3px;height:18px;opacity:0;scale:.7;transition:opacity .2s ease,scale .3s ease}
#botPanel .ob-vs .vs-eq i{display:block;width:3px;height:100%;border-radius:2px;background:currentColor;transform:scaleY(.3);animation:vseq .9s ease-in-out infinite;animation-play-state:paused}
#botPanel .ob-vs .vs-eq i:nth-child(2){animation-delay:-.3s}
#botPanel .ob-vs .vs-eq i:nth-child(3){animation-delay:-.6s}
#botPanel .ob-vs .vs-eq i:nth-child(4){animation-delay:-.15s}
#botPanel .ob-vs .vs-v.playing .vs-eq{opacity:1;scale:1}
#botPanel .ob-vs .vs-v.playing .vs-eq i{animation-play-state:running}
@keyframes vseq{0%,100%{transform:scaleY(.3)}50%{transform:scaleY(1)}}
#botPanel .ob-vs .vs-v.vs-sk{pointer-events:none}
#botPanel .ob-vs .vs-sk b,#botPanel .ob-vs .vs-sk small{display:block;border-radius:8px;background:linear-gradient(90deg,rgba(255,255,255,.07),rgba(255,255,255,.16),rgba(255,255,255,.07));background-size:200% 100%;animation:vssk 1.3s linear infinite}
#botPanel .ob-vs .vs-sk b{width:96px;height:16px}
#botPanel .ob-vs .vs-sk small{width:150px;height:12px}
@keyframes vssk{to{background-position:-200% 0}}
#botPanel .ob-vs .vs-vmsg{display:flex;flex-direction:column;align-items:center;gap:12px;padding:18px 16px 8px;text-align:center;font-size:14px;color:rgba(244,244,242,.62)}
#botPanel .ob-vs .vs-retry{padding:10px 20px;border-radius:999px;font-size:14px}`;
  const style = document.createElement('style');
  style.id = 'orbitx-conversation-css';
  style.textContent = css.replaceAll('#botPanel .ob-vs', 'body > .ob-vs').replaceAll('#botPanel .ob-gh', 'body > .ob-gh');
  document.head.append(style);

  const NS = 'http://www.w3.org/2000/svg';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ob-conv';
  btn.setAttribute('aria-pressed', 'false');
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + SIZE + ' ' + SIZE);
  svg.setAttribute('aria-hidden', 'true');
  GLYPH.forEach((h, i) => {
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('x', (SIZE / 2 + (i - (N - 1) / 2) * S - BW / 2).toFixed(2));
    r.setAttribute('y', (SIZE / 2 - h / 2).toFixed(2));
    r.setAttribute('width', BW);
    r.setAttribute('height', h);
    r.setAttribute('rx', BW / 2);
    svg.append(r);
  });
  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  btn.append(svg, cv);
  mic.insertAdjacentElement('beforebegin', btn);

  const label = () => {
    const l = active ? T('پایان حالت مکالمه', 'End conversation mode') : T('حالت مکالمه', 'Conversation mode');
    btn.setAttribute('aria-label', l);
    btn.title = l;
    if (active) micLabel();
    vsLabels();
  };
  /* The mic keeps its own label while it is the mute toggle; the page's language hook may rewrite it, so we re-apply. */
  const micLabel = () => {
    const l = muted ? T('باز کردن میکروفون', 'Unmute microphone') : T('قطع میکروفون', 'Mute microphone');
    if (mic.getAttribute('aria-label') !== l) mic.setAttribute('aria-label', l);
    if (mic.title !== l) mic.title = l;
  };

  /* ───────── the wave: same maths and palette as the speech-to-text pill, at button scale ───────── */
  const STOPS = [[66, 133, 244], [155, 114, 203], [217, 101, 112], [155, 114, 203]];
  const pal = (u, w) => {
    u = ((u % 1) + 1) % 1 * 4;
    const k = u | 0, f = sm(u - k), a = STOPS[k % 4], b = STOPS[(k + 1) % 4];
    return [a[0] + (b[0] - a[0]) * f + (255 - a[0]) * w | 0, a[1] + (b[1] - a[1]) * f + (255 - a[1]) * w | 0, a[2] + (b[2] - a[2]) * f + (255 - a[2]) * w | 0];
  };
  const HN = 44;
  const ctx = cv.getContext('2d');
  let G = 0, gq = -1, engineState = '', stShown = '', stateAt = 0, outExt = 0, outAt = 0, spkOn = true;
  let active = false, muted = false, mm = 0, raf = 0, last = 0, t0 = 0, L = 0, intro = 0, lastHist = 0, hq = -1;
  let hist = new Array(HN).fill(0), h = [], v = [];
  let external = 0, extAt = 0, dpr = 1;

  function size() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.round(SIZE * dpr);
    if (cv.width !== px) { cv.width = px; cv.height = px; }
  }

  /* Soft speech-like level used until a real source calls setLevel() (UI preview only). */
  function demoLevel(t) {
    const syl = Math.max(0, Math.sin(t * 5.3) * .6 + Math.sin(t * 2.1 + 1.3) * .5 + Math.sin(t * .7) * .3);
    const gate = Math.sin(t * .9 + .6) > -.35 ? 1 : .08;
    return clamp(.12 + syl * .62 * gate, 0, 1);
  }

  function frame(now) {
    if (!active && intro < .003 && L < .003 && mm < .003 && G < .003) { raf = 0; ctx.clearRect(0, 0, cv.width, cv.height); return; }
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = 0; return; }
    if (!t0) t0 = now;
    const dt = Math.min(64, last ? now - last : 16.7), dtn = dt / 16.67;
    last = now;
    const calm = still(), t = calm ? 0 : (now - t0) / 1000;
    const live = now - extAt < 400;
    const raw = active && !muted ? (live ? external : demoLevel(t)) : 0;
    mm += ((muted ? 1 : 0) - mm) * (1 - Math.exp(-dt / 140));
    L += (raw - L) * (1 - Math.exp(-dt / (raw > L ? 38 : 150)));
    if (now - lastHist >= 46) { lastHist = now; hist.push(L); hist.shift(); }
    intro += ((active ? 1 : 0) - intro) * (1 - Math.exp(-dt / (active ? 300 : 160)));

    /* Halo strength follows who is talking: the user's own level while listening, the AI's voice while it speaks. */
    const st = voiceState(t);
    let gt = 0;
    if (active) {
      if (st === 'speaking') gt = .2 + .8 * (now - outAt < 400 ? outExt : demoLevel(t + 2.4));
      else if (st === 'thinking') gt = .24 + .1 * Math.sin(t * 2.2);
      else gt = muted ? .04 : .14 + L * .86;
    }
    G += (gt - G) * (1 - Math.exp(-dt / (gt > G ? 90 : 420)));
    const gn = Math.round(G * 200);
    if (gn !== gq) { gq = gn; vs.style.setProperty('--gl', (gn / 200).toFixed(3)); }
    if (st !== stShown) paintState(st);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    const cy = SIZE / 2, mid = (N - 1) / 2, sig = .55 + .5 * L, flow = t * .07 + L * .04;
    for (let i = 0; i < N; i++) {
      const off = i - mid, ad = Math.abs(off), d = mid ? ad / mid : 0;
      const lag = Math.min(HN - 1, Math.round(ad * .8)), lh = hist[HN - 1 - lag];
      const env = Math.exp(-(d * d) / (2 * sig * sig));
      const m = calm ? .8 : .5 + .5 * Math.sin(t * 4.4 - ad * .72 + Math.sin(i * 1.3 + t * 1.6) * 1.1);
      const idle = calm ? 0 : (.5 + .5 * Math.sin(t * 2.3 - ad * .55)) * (1 - Math.min(1, L * 3)) * 1.7 * (1 - d * .4) * (1 - mm);
      let tg = DOT + (MAXH - DOT) * Math.min(1, lh * 1.12) * (.22 + .78 * env) * (.28 + .72 * m) + idle;
      /* Blend from the static glyph heights so the icon wakes up instead of jumping. */
      tg = GLYPH[i] + (tg - GLYPH[i]) * sm(clamp(intro * 1.5, 0, 1));
      if (h[i] === undefined) { h[i] = GLYPH[i]; v[i] = 0; }
      v[i] += (tg - h[i]) * .2 * dtn; v[i] *= Math.pow(.7, dtn); h[i] += v[i] * dtn;
      const hh = Math.max(0, h[i]);
      if (hh < .3) continue;
      const act = clamp((hh - DOT) / (MAXH * .55), 0, 1);
      const c = pal(i / (N - 1) * .8 + flow, L * .16 + act * .08);
      if (mm > .003) for (let k = 0; k < 3; k++) c[k] = c[k] + (150 - c[k]) * mm * .8 | 0;
      ctx.fillStyle = 'rgba(' + c + ',' + ((.78 + .22 * act) * (1 - .45 * mm)).toFixed(3) + ')';
      const bw = BW * (.9 + .25 * act), x = SIZE / 2 + off * S;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x - bw / 2, cy - hh / 2, bw, hh, bw / 2); else ctx.rect(x - bw / 2, cy - hh / 2, bw, hh);
      ctx.fill();
    }
    const q = Math.round(L * 40);
    if (q !== hq) { hq = q; compose.style.setProperty('--lv', (q / 40).toFixed(3)); vs.style.setProperty('--lv', (q / 40).toFixed(3)); }
  }
  const run = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };

  const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (_) {} };
  const pop = () => {
    if (still() || !btn.animate) return;
    try { btn.animate([{ scale: 1 }, { scale: .86, offset: .28 }, { scale: 1.07, offset: .62 }, { scale: 1 }], { duration: 520, easing: 'cubic-bezier(.34,1.4,.5,1)' }); } catch (_) {}
  };

  /* ───────── the microphone button becomes Claude's mute / unmute toggle ───────── */
  const GUARD = ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'contextmenu', 'click'];
  let slash = null, micOrig = null, stream = null;
  let micLook = null, flight = null, composeAnim = null, vcTimer = 0, openTok = 0, warmed = false, settleRaf = 0, scrollUnlockTimer = 0;
  const FLY = 'cubic-bezier(.32,.72,0,1)';
  const vv = () => window.visualViewport;
  const kbIsOpen = () => {
    const ae = document.activeElement;
    if (ae && compose.contains(ae) && /^(TEXTAREA|INPUT)$/.test(ae.tagName)) return true;
    const v = vv();
    return !!v && window.innerHeight - v.height > 120;
  };
  /* The keyboard is closed first and the screen opens only after the page has stopped resizing, so nothing jumps under the animation. */
  function settle(cb) {
    cancelAnimationFrame(settleRaf);
    const v = vv(), t0 = performance.now();
    let hh = v ? v.height : innerHeight, since = t0;
    const step = now => {
      const h2 = v ? v.height : innerHeight;
      if (Math.abs(h2 - hh) > .5) { hh = h2; since = now; }
      if (now - since >= 140 || now - t0 >= 520) { settleRaf = 0; cb(); } else settleRaf = requestAnimationFrame(step);
    };
    settleRaf = requestAnimationFrame(step);
  }
  /* Runs before the mic's own handlers (capture on the composer), so dictation never starts while talking. */
  function guard(e) {
    const m = e.target && e.target.closest && e.target.closest('.obot-mic');
    if (!m || m !== mic) return;
    e.stopPropagation(); e.stopImmediatePropagation();
    if (e.type === 'click') { e.preventDefault(); setMuted(!muted); }
    else if (e.type === 'contextmenu') e.preventDefault();
  }
  const popMic = () => {
    if (still() || !mic.animate) return;
    try { mic.animate([{ scale: 1 }, { scale: .82, offset: .3 }, { scale: 1.08, offset: .65 }, { scale: 1 }], { duration: 460, easing: 'cubic-bezier(.34,1.4,.5,1)' }); } catch (_) {}
  };
  function setMuted(m) {
    m = !!m;
    if (!active || m === muted) return muted;
    muted = m;
    mic.classList.toggle('ob-muted', m);
    mic.setAttribute('aria-pressed', String(m));
    if (stream) stream.getAudioTracks().forEach(tr => { tr.enabled = !m; });
    vsSync(); micLabel(); popMic(); popVs(vsMute); buzz(m ? [8, 40, 8] : 7); run();
    btn.dispatchEvent(new CustomEvent('orbitx:conversation-mute', { bubbles: true, detail: { muted: m } }));
    return muted;
  }
  function enterVoice() {
    try { const c = window.orbitxVoiceCtl; if (c && c.state && c.state() !== 'idle' && window.orbitxVoiceCancel) window.orbitxVoiceCancel(); } catch (_) {}
    micOrig = { l: mic.getAttribute('aria-label'), t: mic.title };
    captureLook();
    const sv = mic.querySelector('svg');
    if (sv && !sv.querySelector('.ob-slash')) {
      slash = document.createElementNS(NS, 'g');
      ['ob-slash-gap', 'ob-slash'].forEach(c => {
        const ln = document.createElementNS(NS, 'line');
        ln.setAttribute('class', c);
        [['x1', 4.5], ['y1', 4.5], ['x2', 19.5], ['y2', 19.5], ['pathLength', 1]].forEach(a => ln.setAttribute(a[0], a[1]));
        slash.append(ln);
      });
      sv.append(slash);
    }
    mic.setAttribute('aria-pressed', 'false');
    micLabel(); popMic();
    GUARD.forEach(ty => compose.addEventListener(ty, guard, true));
    const ae = document.activeElement;
    if (ae && compose.contains(ae) && ae.blur) ae.blur();
  }
  /* The composer's voice-mode restyle is applied only once the voice screen covers it, so it never flashes. */
  function applyVc(delay) {
    clearTimeout(vcTimer);
    if (!delay || btn.offsetWidth < 10) compose.classList.add('ob-vc');
    else vcTimer = setTimeout(() => { if (active) compose.classList.add('ob-vc'); }, delay);
  }
  function leaveVoice() {
    GUARD.forEach(ty => compose.removeEventListener(ty, guard, true));
    clearTimeout(vcTimer);
    compose.classList.remove('ob-vc');
    mic.classList.remove('ob-muted');
    mic.removeAttribute('aria-pressed');
    if (slash) { slash.remove(); slash = null; }
    if (micOrig) {
      if (micOrig.l == null) mic.removeAttribute('aria-label'); else mic.setAttribute('aria-label', micOrig.l);
      mic.title = micOrig.t || '';
      micOrig = null;
    }
  }
  new MutationObserver(() => { if (active) micLabel(); }).observe(mic, { attributes: true, attributeFilter: ['aria-label', 'title'] });
  /* Leaving the bot screen ends the conversation, so nothing keeps listening in the background. */
  new MutationObserver(() => { if (active && !panel.classList.contains('active')) set(false); else if (!active) warm(); }).observe(panel, { attributes: true, attributeFilter: ['class'] });

  /* ───────── the voice screen: opens as a circle out of the wave button, like Claude's ───────── */
  const svgi = (inner, extra) => '<svg viewBox="0 0 24 24" aria-hidden="true"' + (extra || '') + '>' + inner + '</svg>';
  const slashLn = (cls, id) => '<line class="' + cls + '" x1="4.5" y1="4.5" x2="19.5" y2="19.5" pathLength="1"/>';
  const maskOf = id => '<mask id="' + id + '" maskUnits="userSpaceOnUse" x="-2" y="-2" width="28" height="28"><rect x="-2" y="-2" width="28" height="28" fill="#fff" stroke="none"/>' + slashLn('vs-cut') + '</mask>';
  const ICO = {
    transcript: svgi('<path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h6.2L18 7.3v12.2a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19.5z"/><path d="M13.5 3v3.8c0 .3.2.5.5.5H18"/>'),
    mic: svgi(maskOf('vsm-mask') + '<g mask="url(#vsm-mask)"><rect x="9" y="3" width="6" height="11.5" rx="3"/><path d="M5.5 11.2a6.5 6.5 0 0 0 13 0M12 17.7V21M8.8 21h6.4"/></g>' + slashLn('vs-slash')),
    speaker: svgi(maskOf('vss-mask') + '<g mask="url(#vss-mask)"><path d="M11 5 6.5 9H3.2v6h3.3L11 19z"/><path d="M15 9.4a3.6 3.6 0 0 1 0 5.2M17.9 6.8a7.3 7.3 0 0 1 0 10.4"/></g>' + slashLn('vs-slash')),
    end: svgi('<path d="M6 6l12 12M18 6 6 18"/>'),
    settings: svgi('<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>'),
    check: svgi('<path d="M5 12.5 10 17.5 19 7" pathLength="1"/>')
  };
  const vs = document.createElement('div');
  vs.className = 'ob-vs st-listen';
  vs.setAttribute('role', 'group');
  vs.innerHTML = '<div class="vs-stage"></div>' +
    '<div class="vs-halo" aria-hidden="true"><div class="vs-edge"></div><div class="vs-glow"><i class="vs-b vs-b1"></i><i class="vs-b vs-b2"></i><i class="vs-b vs-b3"></i></div></div>' +
    '<div class="vs-top"><button type="button" class="vs-sq vs-pop vs-tr" style="--i:1" aria-pressed="false">' + ICO.transcript + '</button>' +
    '<button type="button" class="vs-sq vs-pop vs-cfg" style="--i:2" aria-haspopup="dialog" aria-expanded="false">' + ICO.settings + '</button>' +
    '</div>' +
    '<div class="vs-ctl"><button type="button" class="vs-mute vs-pop" style="--i:0" aria-pressed="false">' + ICO.mic + '</button>' +
    '<div class="vs-row"><button type="button" class="vs-round vs-pop vs-spk" style="--i:3">' + ICO.speaker + '</button>' +
    '<button type="button" class="vs-round vs-end vs-pop" style="--i:4">' + ICO.end + '</button></div></div>' +
    '<div class="vs-sheet-bd"></div>' +
    '<div class="vs-sheet" role="dialog" aria-modal="true" tabindex="-1"><div class="vs-grab" aria-hidden="true"><i></i></div>' +
    '<div class="vs-sh-head"><h2 class="vs-sh-title"></h2><button type="button" class="vs-sh-x">' + ICO.end + '</button></div>' +
    '<div class="vs-sh-body"><div class="vs-sh-cap"></div><div class="vs-vlist" role="radiogroup"></div></div></div>';
  /* The voice surface is a body-level portal: it must cover the viewport, not only #botPanel. */
  document.body.append(vs);
  const q1 = s => vs.querySelector(s);
  const popVs = el => {
    if (still() || !el.animate) return;
    try { el.animate([{ scale: 1 }, { scale: .9, offset: .28 }, { scale: 1.05, offset: .68 }, { scale: 1 }], { duration: 560, easing: 'cubic-bezier(.22,1.2,.36,1)' }); } catch (_) {}
  };
  const vsMute = q1('.vs-mute'), vsSpk = q1('.vs-spk'), vsTr = q1('.vs-tr'), vsCfg = q1('.vs-cfg');
  const sheet = q1('.vs-sheet'), sheetBd = q1('.vs-sheet-bd'), vList = q1('.vs-vlist');
  const VKEY = 'orbitx:conversation-voice';
  /* The four ORBIT X voices. The names are fixed, so the sheet is complete from the first frame;
     the engine only adds the sample URLs through setVoices(). */
  const BASE = [
    { id: 'sara', name: 'Sara', desc: 'صدای زنانه', descEn: 'Female voice', preview: '' },
    { id: 'myriam', name: 'Myriam', desc: 'صدای زنانه', descEn: 'Female voice', preview: '' },
    { id: 'javid', name: 'Javid', desc: 'صدای مردانه', descEn: 'Male voice', preview: '' },
    { id: 'kasra', name: 'Kasra', desc: 'صدای مردانه', descEn: 'Male voice', preview: '' }
  ];
  let voices = BASE.slice(), voiceId = '', voicesState = 'ready', sheetOpen = false, preview = null, drag = null;
  try { voiceId = localStorage.getItem(VKEY) || ''; } catch (_) {}
  if (!BASE.some(v => v.id === voiceId)) voiceId = BASE[0].id;
  const vsLabels = () => {
    const set1 = (el, l) => { el.setAttribute('aria-label', l); el.title = l; };
    set1(vsMute, muted ? T('باز کردن میکروفون', 'Unmute microphone') : T('قطع میکروفون', 'Mute microphone'));
    set1(q1('.vs-end'), T('پایان مکالمه', 'End conversation'));
    set1(vsSpk, spkOn ? T('قطع صدای هوش مصنوعی', 'Mute AI voice') : T('پخش صدای هوش مصنوعی', 'Unmute AI voice'));
    set1(vsTr, T('متن گفتگو', 'Transcript'));
    set1(vsCfg, T('تنظیمات صدا', 'Voice settings'));
    set1(q1('.vs-sh-x'), T('بستن', 'Close'));
    paintSheetText();
    vs.setAttribute('aria-label', T('مکالمهٔ صوتی', 'Voice conversation'));
  };
  const vsSync = () => {
    vs.classList.toggle('is-muted', muted);
    vs.classList.toggle('is-spk-off', !spkOn);
    vsMute.setAttribute('aria-pressed', String(muted));
    vsLabels();
  };
  /* Who is talking decides the halo colours: the engine reports it, otherwise a looping preview plays. */
  function voiceState(t) {
    if (engineState) return engineState;
    const c = t % 12.6;
    return c < 5 ? 'listening' : c < 6.6 ? 'thinking' : 'speaking';
  }
  function paintState(st) {
    stShown = st;
    vs.classList.toggle('st-listen', st === 'listening');
    vs.classList.toggle('st-think', st === 'thinking');
    vs.classList.toggle('st-speak', st === 'speaking');
  }
  function captureLook() {
    const cs = getComputedStyle(mic), sv = mic.querySelector('svg');
    micLook = { bi: cs.backgroundImage, bc: cs.backgroundColor, bs: cs.boxShadow, col: cs.color, br: cs.borderRadius, icon: sv ? sv.getBoundingClientRect().width : 0 };
  }
  function endFlight(keepAway) {
    const f = flight;
    flight = null;
    if (f) { clearTimeout(f.tm); try { f.anim.cancel(); } catch (_) {} f.el.remove(); }
    vsMute.classList.remove('vs-await');
    if (!keepAway) compose.classList.remove('ob-mic-away');
  }
  /* FLIP flight of a mic "ghost" between the composer mic and the big mute button. dir: 'in' | 'out'. */
  function flyMic(dir, tcx, tcy) {
    endFlight(dir === 'in');
    if (!micLook) captureLook();
    if (still() || !panel.animate) { if (dir === 'in') compose.classList.add('ob-mic-away'); else compose.classList.remove('ob-mic-away'); return; }
    const mr = mic.getBoundingClientRect();
    const W = vsMute.offsetWidth || 62, s0 = (mr.width || 42) / W;
    /* The composer may still be sliding (its own fade animation); measure the mic where it will come to rest. */
    const tl = (getComputedStyle(compose).translate || '').split(' '), lift = tl.length > 1 ? parseFloat(tl[1]) || 0 : 0;
    const dx = mr.left + mr.width / 2 - tcx, dy = mr.top + mr.height / 2 - lift - tcy;
    const el = document.createElement('div');
    el.className = 'ob-gh' + (muted ? ' gh-muted' : '');
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'left:' + (tcx - W / 2) + 'px;top:' + (tcy - W / 2) + 'px;width:' + W + 'px;height:' + W + 'px;color:' + micLook.col;
    const from = document.createElement('i'), to = document.createElement('i');
    from.className = 'gh-from'; to.className = 'gh-to';
    const px = parseFloat(micLook.br);
    from.style.cssText = 'background-image:' + micLook.bi + ';background-color:' + micLook.bc + ';box-shadow:' + micLook.bs + ';border-radius:' + (/%/.test(micLook.br) || !px ? '50%' : (px / s0).toFixed(1) + 'px');
    el.append(from, to);
    el.insertAdjacentHTML('beforeend', ICO.mic.replace(/vsm-mask/g, 'vsg-mask'));
    const ico = el.querySelector('svg');
    if (micLook.icon) ico.style.width = ico.style.height = Math.round(micLook.icon / s0) + 'px';
    document.body.append(el);
    vsMute.classList.add('vs-await');
    compose.classList.add('ob-mic-away');
    const near = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + s0.toFixed(4) + ')', far = 'none';
    const inn = dir === 'in', dur = inn ? 780 : 640, delay = inn ? 90 : 0;
    const move = el.animate(inn ? [{ transform: near }, { transform: far }] : [{ transform: far }, { transform: near }], { duration: dur, delay, easing: FLY, fill: 'both' });
    from.animate(inn ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], { duration: dur * .6, delay: delay + (inn ? 0 : dur * .4), easing: 'ease', fill: 'both' });
    to.animate(inn ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: dur * .6, delay: delay + (inn ? 0 : dur * .4), easing: 'ease', fill: 'both' });
    const done = () => { if (flight && flight.el === el) endFlight(inn); };
    flight = { el, anim: move, tm: setTimeout(done, dur + delay + 250) };
    move.onfinish = done;
  }
  const composeFade = on => {
    try { composeAnim && composeAnim.cancel(); } catch (_) {}
    composeAnim = null;
    if (still() || !compose.animate) return;
    const a = compose.animate(on ? [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '0 14px' }] : [{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }],
      { duration: on ? 360 : 460, delay: on ? 110 : 240, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' });
    composeAnim = a;
    if (!on) { const clr = () => { if (composeAnim === a) { try { a.cancel(); } catch (_) {} composeAnim = null; } }; a.onfinish = clr; setTimeout(clr, 1100); }
  };
  function showVs(on) {
    if (on) {
      const br = btn.getBoundingClientRect();
      vs.style.setProperty('--ox', Math.round(br.left + br.width / 2) + 'px');
      vs.style.setProperty('--oy', Math.round(br.top + br.height / 2) + 'px');
      vs.classList.remove('warm');
      vsSync();
      /* The mute button's resting spot, read before the entrance transforms start (they are still at their start values). */
      const tr = vsMute.getBoundingClientRect();
      const cx = tr.left + tr.width / 2, cy = tr.top + tr.height / 2 - (vs.classList.contains('on') ? 0 : 16);
      flyMic('in', cx, cy);
      composeFade(true);
      applyVc(still() ? 0 : 700);
    } else {
      panel.classList.remove('ob-vc-hide-log');
      if (vs.classList.contains('on')) {
        const tr = vsMute.getBoundingClientRect();
        flyMic('out', tr.left + tr.width / 2, tr.top + tr.height / 2);
        composeFade(false);
      } else { endFlight(); try { composeAnim && composeAnim.cancel(); } catch (_) {} composeAnim = null; }
    }
    vs.classList.toggle('on', on);
  }
  /* Paint the heavy glow layers once while idle, invisibly, so the first real opening has nothing left to compile. */
  function warm() {
    if (warmed || active || !panel.classList.contains('active') || !panel.offsetParent) return;
    warmed = true;
    const go = () => {
      if (active) return;
      vs.classList.add('warm');
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => vs.classList.remove('warm'))));
    };
    (window.requestIdleCallback || (f => setTimeout(f, 400)))(go, { timeout: 1500 });
  }
  vsMute.addEventListener('click', () => setMuted(!muted));
  q1('.vs-end').addEventListener('click', () => { buzz(6); set(false); });
  vsSpk.addEventListener('click', () => setSpeaker(!spkOn));
  vsTr.addEventListener('click', () => {
    const hide = !panel.classList.contains('ob-vc-hide-log');
    panel.classList.toggle('ob-vc-hide-log', hide);
    vsTr.setAttribute('aria-pressed', String(hide));
  });
  /* ───────── voice settings sheet ───────── */
  const pickDesc = v => (isEn() && v.descEn) || v.desc || '';
  function paintSheetText() {
    sheet.setAttribute('dir', isEn() ? 'ltr' : 'rtl');
    sheet.setAttribute('aria-label', T('تنظیمات صدا', 'Voice settings'));
    q1('.vs-sh-title').textContent = T('تنظیمات صدا', 'Voice settings');
    q1('.vs-sh-cap').textContent = T('صدای دستیار را انتخاب کنید', 'Choose a voice');
    vList.querySelectorAll('.vs-v[data-id]').forEach(r => {
      const v = voices.find(x => x.id === r.dataset.id), sm1 = r.querySelector('small');
      if (v && sm1) sm1.textContent = pickDesc(v);
    });
    placePill(false);
    const msg = vList.querySelector('.vs-vmsg');
    if (msg) { msg.firstChild.textContent = T('صداها بارگذاری نشد.', 'Couldn’t load voices.'); msg.querySelector('button').textContent = T('تلاش دوباره', 'Try again'); }
  }
  /* One highlight glides from voice to voice (soft spring), instead of each row lighting up on its own. */
  function placePill(anim) {
    const pill = vList.querySelector('.vs-pill'), r = vList.querySelector('.vs-v.sel');
    if (!pill || !r || !r.offsetHeight) return;
    if (!anim) pill.classList.add('jump');
    pill.style.setProperty('--py', r.offsetTop + 'px');
    pill.style.setProperty('--ph', r.offsetHeight + 'px');
    if (!anim) { void pill.offsetWidth; pill.classList.remove('jump'); }
  }
  function paintSelection(anim) {
    vList.querySelectorAll('.vs-v[data-id]').forEach(r => {
      const on = r.dataset.id === voiceId;
      r.classList.toggle('sel', on);
      r.setAttribute('aria-checked', String(on));
    });
    placePill(anim !== false && !still());
  }
  function renderVoices() {
    vList.textContent = '';
    if (!voices.length && voicesState !== 'error') {
      for (let i = 0; i < 4; i++) {
        const r = document.createElement('div');
        r.className = 'vs-v vs-sk';
        r.style.setProperty('--i', i);
        r.innerHTML = '<span class="vs-v-txt"><b></b><small></small></span>';
        vList.append(r);
      }
      return;
    }
    const pill = document.createElement('i');
    pill.className = 'vs-pill'; pill.setAttribute('aria-hidden', 'true');
    vList.append(pill);
    voices.forEach((v, i) => {
      const b = document.createElement('button'), tx = document.createElement('span'), nm = document.createElement('b'), ds = document.createElement('small'), mk = document.createElement('span');
      b.type = 'button'; b.className = 'vs-v'; b.dataset.id = v.id; b.setAttribute('role', 'radio');
      b.style.setProperty('--i', i);
      tx.className = 'vs-v-txt'; nm.textContent = v.name; ds.textContent = pickDesc(v); tx.append(nm, ds);
      mk.className = 'vs-v-mark'; mk.innerHTML = ICO.check + '<span class="vs-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
      b.append(tx, mk);
      vList.append(b);
    });
    if (voicesState === 'error') {
      const m = document.createElement('div'), rt = document.createElement('button');
      m.className = 'vs-vmsg'; rt.type = 'button'; rt.className = 'vs-retry';
      m.append(document.createTextNode(''), rt);
      rt.addEventListener('click', () => { setVoicesState('loading'); btn.dispatchEvent(new CustomEvent('orbitx:conversation-voices-retry', { bubbles: true })); });
      vList.append(m);
    }
    paintSelection(false); paintSheetText();
  }
  /* The engine mutes the microphone while a sample plays, so the assistant never answers its own preview. */
  const previewEvt = playing => btn.dispatchEvent(new CustomEvent('orbitx:conversation-preview', { bubbles: true, detail: { playing } }));
  function stopPreview() {
    const was = !!preview;
    if (preview) { try { preview.pause(); } catch (_) {} preview = null; }
    vList.querySelectorAll('.playing').forEach(e => e.classList.remove('playing'));
    if (was) previewEvt(false);
  }
  function playPreview(v, row) {
    stopPreview();
    if (!v.preview) return;
    const a = new Audio(v.preview);
    preview = a;
    row.classList.add('playing');
    previewEvt(true);
    const end = () => { if (preview === a) stopPreview(); };
    a.addEventListener('ended', end); a.addEventListener('error', end);
    const p = a.play();
    if (p && p.catch) p.catch(end);
  }
  function pickVoice(id, user) {
    const v = voices.find(x => x.id === id);
    if (!v) return false;
    const changed = id !== voiceId;
    voiceId = id;
    if (user) { try { localStorage.setItem(VKEY, id); } catch (_) {} }
    paintSelection(true);
    if (changed) btn.dispatchEvent(new CustomEvent('orbitx:conversation-voice', { bubbles: true, detail: { id, voice: v, user: !!user, changed } }));
    return true;
  }
  function setVoices(list) {
    voices = (Array.isArray(list) ? list : []).filter(v => v && v.id != null && v.name).map(v => ({
      id: String(v.id), name: String(v.name), desc: String(v.desc || ''), descEn: String(v.descEn || ''), preview: v.preview ? String(v.preview) : ''
    }));
    if (voices.length && !voices.some(v => v.id === voiceId)) voiceId = voices[0].id;
    if (voices.length && voicesState === 'loading') voicesState = 'ready';
    stopPreview(); renderVoices();
  }
  function setVoicesState(s) {
    voicesState = s === 'error' || s === 'ready' ? s : 'loading';
    renderVoices();
  }
  function openSheet() {
    if (sheetOpen || !active) return;
    sheetOpen = true;
    paintSheetText(); paintSelection(false);
    vs.style.removeProperty('--sp'); sheet.style.removeProperty('--dy');
    vs.classList.add('sheet-open');
    vsCfg.setAttribute('aria-expanded', 'true');
    buzz(6);
    setTimeout(() => {
      if (!sheetOpen) return;
      const sel = vList.querySelector('.vs-v.sel');
      if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
      try { (sel || sheet).focus({ preventScroll: true }); } catch (_) {}
    }, 120);
  }
  function closeSheet(refocus) {
    if (!sheetOpen) return;
    sheetOpen = false; drag = null;
    stopPreview();
    vs.classList.remove('sheet-open', 'drag');
    vs.style.removeProperty('--sp'); sheet.style.removeProperty('--dy');
    vsCfg.setAttribute('aria-expanded', 'false');
    if (refocus) { try { vsCfg.focus({ preventScroll: true }); } catch (_) {} }
  }
  vsCfg.addEventListener('click', () => { popVs(vsCfg); sheetOpen ? closeSheet() : openSheet(); });
  sheetBd.addEventListener('click', () => closeSheet(true));
  q1('.vs-sh-x').addEventListener('click', () => closeSheet(true));
  vList.addEventListener('click', e => {
    const r = e.target.closest('.vs-v[data-id]');
    if (!r) return;
    const v = voices.find(x => x.id === r.dataset.id);
    if (!v) return;
    buzz(6);
    if (r.classList.contains('playing')) { stopPreview(); return; }
    pickVoice(v.id, true);
    playPreview(v, r);
  });
  vList.addEventListener('keydown', e => {
    const k = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!k) return;
    const rows = [...vList.querySelectorAll('.vs-v[data-id]')], i = rows.indexOf(document.activeElement);
    if (!rows.length) return;
    e.preventDefault();
    rows[clamp((i < 0 ? 0 : i + k), 0, rows.length - 1)].focus();
  });
  /* Drag the handle / title down to dismiss, like a native sheet. */
  const dragDown = e => {
    if (!sheetOpen || (e.target.closest && e.target.closest('.vs-sh-x'))) return;
    drag = { y: e.clientY, t: performance.now(), dy: 0 };
    vs.classList.add('drag');
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
  };
  const dragMove = e => {
    if (!drag) return;
    drag.dy = Math.max(0, e.clientY - drag.y);
    sheet.style.setProperty('--dy', drag.dy + 'px');
    vs.style.setProperty('--sp', clamp(1 - drag.dy / Math.max(1, sheet.offsetHeight), 0, 1).toFixed(3));
  };
  const dragUp = () => {
    if (!drag) return;
    const d = drag, speed = d.dy / Math.max(1, performance.now() - d.t);
    drag = null;
    vs.classList.remove('drag');
    if (d.dy > sheet.offsetHeight * .3 || speed > .6) closeSheet(true);
    else { sheet.style.setProperty('--dy', '0px'); vs.style.removeProperty('--sp'); }
  };
  [q1('.vs-grab'), q1('.vs-sh-head')].forEach(el => {
    el.addEventListener('pointerdown', dragDown);
    el.addEventListener('pointermove', dragMove);
    el.addEventListener('pointerup', dragUp);
    el.addEventListener('pointercancel', dragUp);
  });
  renderVoices();
  if (window.ResizeObserver) new ResizeObserver(() => placePill(false)).observe(vList);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && active) { if (sheetOpen) closeSheet(true); else set(false); } });
  function setSpeaker(on) {
    on = !!on;
    if (on === spkOn) return spkOn;
    spkOn = on; vsSync(); popVs(vsSpk); buzz(7);
    btn.dispatchEvent(new CustomEvent('orbitx:conversation-speaker', { bubbles: true, detail: { on } }));
    return spkOn;
  }

  function set(on) {
    on = !!on;
    if (on === active) return active;
    active = on;
    clearTimeout(scrollUnlockTimer);
    scrollUnlockTimer = 0;
    if (on) root.classList.add('orbitx-conversation-open');
    const tok = ++openTok;
    cancelAnimationFrame(settleRaf);
    if (on) {
      size(); h = []; v = []; hist.fill(0); L = 0; t0 = 0; muted = false; mm = 0;
      const kb = kbIsOpen();
      enterVoice();
      if (kb) settle(() => { if (tok === openTok && active) showVs(true); });
      else showVs(true);
    } else {
      closeSheet();
      muted = false; leaveVoice();
      showVs(false);
      scrollUnlockTimer = setTimeout(() => {
        scrollUnlockTimer = 0;
        if (!active) root.classList.remove('orbitx-conversation-open');
      }, 850);
    }
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
    label(); pop(); buzz(on ? 9 : 6);
    run();
    btn.dispatchEvent(new CustomEvent('orbitx:conversation', { bubbles: true, detail: { active: on } }));
    return active;
  }
  btn.addEventListener('click', e => { e.preventDefault(); set(!active); });
  window.addEventListener('resize', () => { if (active) size(); });
  panel.addEventListener('pointerenter', warm, { once: true, passive: true });
  warm();
  new MutationObserver(label).observe(root, { attributes: true, attributeFilter: ['lang'] });
  label();

  /* Appears with the same spring the other composer buttons use. */
  if (!still() && btn.animate) {
    try { btn.animate([{ opacity: 0, scale: .55 }, { opacity: 1, scale: 1 }], { duration: 560, delay: 140, easing: 'cubic-bezier(.34,1.5,.5,1)', fill: 'backwards' }); } catch (_) {}
  }

  window.OrbitConversation = {
    button: btn,
    isActive: () => active,
    start: () => set(true),
    stop: () => set(false),
    /* Hand over the live microphone MediaStream: its audio tracks are switched off while muted. */
    bindStream(ms) {
      stream = ms && typeof ms.getAudioTracks === 'function' ? ms : null;
      if (stream && muted) stream.getAudioTracks().forEach(tr => { tr.enabled = false; });
    },
    isMuted: () => muted,
    mute: () => setMuted(true),
    unmute: () => setMuted(false),
    toggleMute: () => setMuted(!muted),
    setMuted,
    setState(s) { engineState = ['listening', 'thinking', 'speaking'].includes(s) ? s : ''; stateAt = performance.now(); },
    setOutputLevel(x) { outExt = clamp(+x || 0, 0, 1); outAt = performance.now(); },
    setSpeaker,
    isSpeakerOn: () => spkOn,
    setLevel(x) { external = clamp(+x || 0, 0, 1); extAt = performance.now(); },
    setVoices,
    setVoicesState,
    getVoice: () => voiceId,
    setVoice: id => pickVoice(String(id), true),
    openSettings: openSheet,
    closeSettings: () => closeSheet(true)
  };
})();