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
