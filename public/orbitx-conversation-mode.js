/* ORBIT X conversation-mode button (appearance step).
 * A round voice-mode button in the bot composer, drawn like Claude's: a light circle with a five-bar
 * waveform glyph. While active, the bars come alive with the SAME sound-wave animation the speech-to-text
 * pill uses (palette, centre-weighted envelope, spring-damped bars, level history), scaled to the button.
 *
 * While a conversation is on, the composer's microphone button turns into Claude's mute / unmute toggle:
 * tap it to mute (a slash draws across the mic, the wave drops to quiet dots) and tap again to unmute.
 * Dictation is paused for that time, so the mic can never start speech-to-text by accident.
 *
 * This step is UI only. The speech engine (Deepgram Flux) plugs in later through window.OrbitConversation:
 *   OrbitConversation.setLevel(0..1)   live microphone / voice level; without it a soft demo level plays
 *   OrbitConversation.start() / stop() / isActive()
 *   OrbitConversation.mute() / unmute() / toggleMute() / setMuted(bool) / isMuted()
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
html body #botPanel .obot-compose.ob-vc #obotMic{opacity:1!important;visibility:visible!important;pointer-events:auto!important;scale:1;rotate:0deg;animation:none!important;\
 color:var(--text,#f4f7ff);background:color-mix(in srgb,var(--text,#f4f7ff) 13%,var(--bg2,#0b1220));\
 box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--text,#f4f7ff) 16%,transparent),0 6px 16px -8px color-mix(in srgb,#000 70%,transparent);\
 transition:background .35s,color .35s,box-shadow .35s,transform .45s cubic-bezier(.34,1.6,.5,1),opacity .2s}
html body #botPanel .obot-compose.ob-vc #obotMic::before,html body #botPanel .obot-compose.ob-vc #obotMic::after{display:none}
html body #botPanel .obot-compose.ob-vc #obotMic svg{filter:none;transform:none;transition:none}
html body #botPanel .obot-compose.ob-vc #obotMic.ob-muted{color:#fff;background:color-mix(in srgb,var(--bad,#ff8299) 72%,#2a0a10);\
 box-shadow:inset 0 0 0 1px color-mix(in srgb,#fff 18%,transparent),0 8px 20px -9px color-mix(in srgb,var(--bad,#ff8299) 80%,transparent)}
#botPanel .obot-mic .ob-slash{fill:none;stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset .34s cubic-bezier(.3,.7,.2,1)}
#botPanel .obot-mic.ob-muted .ob-slash{stroke-dashoffset:0}
html.orbitx-reduce-motion #botPanel .obot-compose .ob-conv,html.orbitx-reduce-motion #botPanel .obot-compose .ob-conv *{transition:none!important}
html.orbitx-reduce-motion #botPanel .obot-mic .ob-slash{transition:none}
@media(prefers-reduced-motion:reduce){#botPanel .obot-compose .ob-conv,#botPanel .obot-compose .ob-conv *{transition:none!important}#botPanel .obot-mic .ob-slash{transition:none}}`;
  const style = document.createElement('style');
  style.id = 'orbitx-conversation-css';
  style.textContent = css;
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
