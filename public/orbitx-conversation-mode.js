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
 *   OrbitConversation.bindStream(MediaStream|null)   its audio tracks follow the mute switch
 *
 * Layout (like Claude's voice mode): while a conversation is on, the chat composer fades away and a control dock
 * floats at the bottom of the screen: voice settings, speaker, the big mute / unmute microphone (live wave inside) and
 * end. Soft light halos rise from the very bottom edge across the full width and follow the voice:
 *   - listening = calm blue (follows the user's mic level), thinking = slow deep-blue breathing,
 *     speaking = bright light blue (follows the AI voice level);
 *   - a voice chip floats above the dock; the settings button / chip open a bottom sheet with the voices.
 *   OrbitConversation.setState('listening'|'thinking'|'speaking'|'')   drives the halos; '' = UI preview cycle
 *   OrbitConversation.setOutputLevel(0..1)   level of the AI's voice while it speaks (halos pulse with it)
 *   OrbitConversation.setSpeaker(bool) / isSpeakerOn()   + 'orbitx:conversation-speaker' { on }
 *   OrbitConversation.setVoices([{ id, name, desc, descEn, preview }])   preview = sample audio URL played on tap
 *   OrbitConversation.setVoicesState('loading'|'ready'|'error')   skeleton rows / retry row
 *   OrbitConversation.getVoice() / setVoice(id)   remembered on this device
 *   OrbitConversation.openSettings() / closeSettings()   the voice sheet
 *   'orbitx:conversation-voice' { id, voice, user, changed }, 'orbitx:conversation-voices-retry',
 *   'orbitx:conversation-preview' { playing }   (the engine mutes the mic while a sample plays)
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
/* During a conversation the composer steps aside; the dock at the bottom of the screen takes over. */
#botPanel .obot-compose.ob-vc{opacity:0!important;pointer-events:none!important;transition:opacity .25s}
#botPanel .obot-compose.ob-vc *{pointer-events:none!important}
/* ── bottom dock (fixed to the screen's bottom edge, like Claude's voice mode) ── */
.ob-dock{position:fixed;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + 26px);z-index:9001;display:grid;grid-template-columns:minmax(0,1fr) 54px 54px 78px 54px minmax(0,1fr);align-items:center;column-gap:clamp(8px,2vw,16px);direction:ltr;pointer-events:none;
 opacity:0;visibility:hidden;transition:opacity .3s ease,visibility 0s .45s}
.ob-dock.show{opacity:1;visibility:visible;transition-delay:0s}
.ob-dset{grid-column:2}.ob-dspk{grid-column:3}.ob-dmic{grid-column:4}.ob-dend{grid-column:5}.ob-dset,.ob-dspk,.ob-dmic,.ob-dend{justify-self:center}
.ob-db{--ob-mic-bg:color-mix(in srgb,var(--text,#f4f7ff) 13%,var(--bg2,#0b1220));position:relative;flex:none;display:grid;place-items:center;width:54px;height:54px;margin:0;padding:0;border:0;border-radius:50%;cursor:pointer;pointer-events:auto;
 color:var(--text,#f4f7ff);background:var(--ob-mic-bg);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);-webkit-tap-highlight-color:transparent;touch-action:manipulation;
 box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--text,#f4f7ff) 16%,transparent),0 8px 22px -10px rgba(0,0,0,.7);
 transition:scale .4s cubic-bezier(.34,1.6,.5,1),background .35s,color .35s,box-shadow .3s}
.ob-db:active{scale:.9}
.ob-db:focus-visible{outline:2px solid var(--a,#65eadb);outline-offset:3px}
.ob-db svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
.ob-dmic{width:78px;height:78px;
 box-shadow:0 0 0 calc(1.5px + var(--lv,0) * 5px) color-mix(in srgb,var(--a,#65eadb) calc(16% + var(--lv,0) * 44%),transparent),inset 0 0 0 1px color-mix(in srgb,var(--text,#f4f7ff) 16%,transparent),0 10px 26px -10px rgba(0,0,0,.7)}
.ob-dmic .ob-mw{position:absolute;left:50%;top:50%;width:42px;height:42px;margin:-21px 0 0 -21px;pointer-events:none;transition:opacity .25s,scale .4s cubic-bezier(.34,1.5,.5,1)}
.ob-dmic .ob-mw canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.ob-dmic>svg{position:absolute;width:30px;height:30px;opacity:0;transition:opacity .25s}
.ob-dmic.ob-muted{--ob-mic-bg:color-mix(in srgb,var(--bad,#ff8299) 72%,#2a0a10);color:#fff;
 box-shadow:inset 0 0 0 1px color-mix(in srgb,#fff 18%,transparent),0 8px 22px -10px color-mix(in srgb,var(--bad,#ff8299) 80%,transparent)}
.ob-dmic.ob-muted .ob-mw{opacity:0;scale:.6}
.ob-dmic.ob-muted>svg{opacity:1}
.ob-dmic .ob-slash,.ob-dmic .ob-slash-gap{fill:none;stroke-linecap:round;stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset .34s cubic-bezier(.3,.7,.2,1)}
.ob-dmic .ob-slash-gap{stroke:var(--ob-mic-bg);stroke-width:5.2}
.ob-dmic.ob-muted .ob-slash,.ob-dmic.ob-muted .ob-slash-gap{stroke-dashoffset:0}
.ob-dend{background:var(--text,#f4f7ff);color:var(--bg2,#0b1220)}
.ob-dspk[aria-pressed=true]{color:var(--muted,#8fa1bb)}
html.orbitx-reduce-motion .ob-dock,html.orbitx-reduce-motion .ob-db,html.orbitx-reduce-motion .ob-db *{transition:none!important}
@media(prefers-reduced-motion:reduce){.ob-dock,.ob-db,.ob-db *{transition:none!important}}
/* ── light halos: live inside the composer, behind its buttons, clipped by the bot panel (nothing covers the viewport) ── */
.ob-halo{--hl:0;--hv:0;--hc1:58,118,246;--hc2:104,150,255;--hc3:72,186,255;position:fixed;left:0;right:0;bottom:0;height:min(520px,66vh);pointer-events:none;z-index:9000;opacity:var(--hv);visibility:hidden;contain:strict}
.ob-halo.on{visibility:visible}
.ob-halo i{position:absolute;display:block;pointer-events:none;will-change:transform,opacity}
.ob-halo .hh-floor{left:-18%;right:-18%;bottom:-30%;height:100%;transform-origin:50% 100%;
 background:radial-gradient(52% 60% at 50% 100%,rgba(var(--hc1),1) 0,rgba(var(--hc1),.66) 30%,rgba(var(--hc1),.26) 56%,rgba(var(--hc1),.07) 74%,transparent 88%);
 transform:scale(calc(.86 + var(--hl) * .38),calc(.6 + var(--hl) * .62));opacity:calc(.62 + var(--hl) * .38)}
.ob-halo .hh-core{left:4%;right:4%;bottom:-10%;height:42%;transform-origin:50% 100%;
 background:radial-gradient(50% 100% at 50% 100%,rgba(var(--hc3),1) 0,rgba(var(--hc3),.55) 42%,transparent 78%);
 transform:scale(calc(.8 + var(--hl) * .3),calc(.55 + var(--hl) * 1.05));opacity:calc(.5 + var(--hl) * .5)}
.ob-halo .hh-a,.ob-halo .hh-b{bottom:-42%;width:92%;height:86%;transform-origin:50% 100%;
 transform:scale(calc(.72 + var(--hl) * .5),calc(.42 + var(--hl) * .8));opacity:calc(.32 + var(--hl) * .58)}
.ob-halo .hh-a{left:-34%;background:radial-gradient(50% 52% at 50% 100%,rgba(var(--hc2),.95),rgba(var(--hc2),.34) 48%,transparent 78%);animation:obHdA 9s ease-in-out infinite alternate}
.ob-halo .hh-b{right:-34%;background:radial-gradient(50% 52% at 50% 100%,rgba(var(--hc3),.9),rgba(var(--hc3),.3) 48%,transparent 78%);animation:obHdB 12s ease-in-out infinite alternate}
.ob-halo .hh-el,.ob-halo .hh-er{bottom:0;width:48%;height:94%;transform:scaleY(calc(.4 + var(--hl) * .82));opacity:calc(.36 + var(--hl) * .64)}
.ob-halo .hh-el{left:-8%;transform-origin:0 100%;background:radial-gradient(100% 66% at 0 100%,rgba(var(--hc2),.8),rgba(var(--hc2),.28) 46%,transparent 76%)}
.ob-halo .hh-er{right:-8%;transform-origin:100% 100%;background:radial-gradient(100% 66% at 100% 100%,rgba(var(--hc3),.76),rgba(var(--hc3),.26) 46%,transparent 76%)}
.ob-halo .hh-ring{left:50%;bottom:0;width:150%;aspect-ratio:1;translate:-50% 50%;border-radius:50%;opacity:0;
 background:radial-gradient(closest-side,transparent 56%,rgba(190,220,255,.55) 78%,rgba(190,220,255,.0) 100%)}
@keyframes obHdA{0%{translate:-8% 0}100%{translate:34% -3%}}
@keyframes obHdB{0%{translate:6% -2%}100%{translate:-36% 0}}
/* ── voice chip (above the composer) ── */
.ob-vchip{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 130px);translate:-50% 0;z-index:9002;display:flex;align-items:center;gap:9px;height:36px;padding:0 13px 0 11px;margin:0;border:0;border-radius:18px;
 font:inherit;font-size:13px;font-weight:600;line-height:1;color:var(--text,#f4f7ff);cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;white-space:nowrap;
 background:color-mix(in srgb,var(--bg2,#0b1220) 78%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--text,#f4f7ff) 15%,transparent),0 10px 26px -12px rgba(0,0,0,.75);
 opacity:0;scale:.82;pointer-events:none;visibility:hidden;transition:opacity .28s ease,scale .5s cubic-bezier(.34,1.5,.5,1),visibility 0s .5s,background .3s}
.ob-vchip.show{opacity:1;scale:1;pointer-events:auto;visibility:visible;transition-delay:0s}
.ob-vchip:active{scale:.94}
.ob-vchip svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;opacity:.62;flex:none}
.ob-vname{position:relative;display:grid;overflow:hidden;height:18px;align-items:center}
.ob-vname>span{grid-area:1/1;line-height:18px}
/* ── voice orbs: a glass sphere with liquid light inside — five soft colour bodies drift, stretch and merge on their own paths,
 *    two silk ribbons turn in opposite directions, a hot core breathes, and a fresnel rim + specular glints sit on top.
 *    All motion is driven from JS with an integrated clock, so it speeds up and swells with the voice and never jumps. ── */
.ob-vdot,.ob-vorb{--os:54px;--lv:0;--a1:0deg;--a2:0deg;position:relative;flex:none;border-radius:50%;overflow:hidden;isolation:isolate;transform:translateZ(0);background:radial-gradient(circle at 50% 66%,hsl(var(--vh,215) 72% 24%),hsl(calc(var(--vh,215) + 30) 88% 6%) 82%)}
.ob-vdot .pl,.ob-vorb .pl{position:absolute;inset:-16%;display:block;border-radius:50%;filter:blur(calc(var(--os) * .13)) saturate(calc(1.3 + var(--lv) * .5)) brightness(calc(1 + var(--lv) * .22))}
.ob-vdot .pl i,.ob-vorb .pl i{position:absolute;left:50%;top:50%;display:block;border-radius:50%;mix-blend-mode:screen;will-change:transform}
.ob-vdot .pl i:nth-child(1),.ob-vorb .pl i:nth-child(1){width:84%;height:84%;margin:-42% 0 0 -42%;background:radial-gradient(circle,hsla(calc(var(--vh,215) + 6),100%,60%,.95),hsla(calc(var(--vh,215) + 6),100%,52%,0) 70%)}
.ob-vdot .pl i:nth-child(2),.ob-vorb .pl i:nth-child(2){width:72%;height:72%;margin:-36% 0 0 -36%;background:radial-gradient(circle,hsla(calc(var(--vh,215) + 52),100%,64%,.92),hsla(calc(var(--vh,215) + 52),100%,56%,0) 70%)}
.ob-vdot .pl i:nth-child(3),.ob-vorb .pl i:nth-child(3){width:66%;height:66%;margin:-33% 0 0 -33%;background:radial-gradient(circle,hsla(calc(var(--vh,215) - 46),100%,60%,.9),hsla(calc(var(--vh,215) - 46),100%,52%,0) 70%)}
.ob-vdot .pl i:nth-child(4),.ob-vorb .pl i:nth-child(4){width:58%;height:58%;margin:-29% 0 0 -29%;background:radial-gradient(circle,hsla(calc(var(--vh,215) + 104),100%,72%,.8),hsla(calc(var(--vh,215) + 104),100%,62%,0) 70%)}
.ob-vdot .pl i:nth-child(5),.ob-vorb .pl i:nth-child(5){width:40%;height:40%;margin:-20% 0 0 -20%;background:radial-gradient(circle,hsla(calc(var(--vh,215) + 12),100%,92%,.95),hsla(calc(var(--vh,215) + 12),100%,76%,0) 72%)}
.ob-vdot .sw,.ob-vorb .sw{position:absolute;inset:-30%;display:block;border-radius:50%;mix-blend-mode:soft-light;filter:blur(calc(var(--os) * .05));will-change:transform}
.ob-vdot .s1,.ob-vorb .s1{rotate:var(--a1);opacity:.78;background:conic-gradient(from 0deg,transparent 0,hsla(calc(var(--vh,215) + 60),100%,82%,.95) 14%,transparent 31%,hsla(calc(var(--vh,215) - 40),100%,72%,.85) 52%,transparent 69%,hsla(calc(var(--vh,215) + 20),100%,90%,.9) 86%,transparent)}
.ob-vdot .s2,.ob-vorb .s2{rotate:var(--a2);scale:.8;opacity:.5;background:conic-gradient(from 150deg,transparent 0,hsla(calc(var(--vh,215) + 90),100%,80%,.9) 20%,transparent 44%,hsla(calc(var(--vh,215) - 20),100%,78%,.9) 70%,transparent 92%)}
.ob-vdot u,.ob-vorb u{position:absolute;inset:0;z-index:2;border-radius:50%;pointer-events:none;background:radial-gradient(ellipse 40% 24% at 32% 17%,rgba(255,255,255,.88),rgba(255,255,255,0) 72%),radial-gradient(ellipse 17% 10% at 68% 79%,rgba(255,255,255,.3),transparent 74%),radial-gradient(ellipse 58% 32% at 52% 104%,hsla(calc(var(--vh,215) + 20),100%,80%,.6),transparent 72%),radial-gradient(circle,transparent 52%,hsla(calc(var(--vh,215) + 10),100%,84%,.5) 100%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.22),inset 0 calc(var(--os) * -.16) calc(var(--os) * .3) rgba(0,0,0,.34)}
.ob-vdot{--os:18px;width:18px;height:18px;box-shadow:0 0 0 calc(1px + var(--lv,0) * 3px) color-mix(in srgb,hsl(var(--vh,215) 95% 70%) 40%,transparent)}
.ob-vorb{width:54px;height:54px;filter:saturate(1.1) brightness(.94);box-shadow:0 0 0 1px hsl(var(--vh,215) 95% 80%/.18),0 8px 20px -8px hsl(var(--vh,215) 90% 55%/.6),0 0 calc(8px + var(--lv,0) * 26px) hsl(var(--vh,215) 100% 62%/calc(.12 + var(--lv,0) * .5));transition:scale .6s cubic-bezier(.34,1.5,.5,1),filter .5s}
.ob-vrow[aria-checked=true] .ob-vorb{scale:1.08;filter:none;animation:obGlow 2.6s ease-in-out infinite alternate}
@keyframes obGlow{from{box-shadow:0 0 0 2px hsl(var(--vh,215) 95% 70%/.25),0 8px 22px -6px hsl(var(--vh,215) 90% 55%/.6)}to{box-shadow:0 0 0 5px hsl(var(--vh,215) 95% 70%/.12),0 10px 30px -4px hsl(var(--vh,215) 90% 58%/.9)}}
.ob-vrow.burst[aria-checked=true] .ob-vorb{animation:obBurst .8s cubic-bezier(.3,1.4,.5,1),obRing .95s ease-out}
@keyframes obBurst{0%{scale:.8;filter:brightness(1.7)}45%{scale:1.28;filter:brightness(1.4)}100%{scale:1.08;filter:none}}
@keyframes obRing{0%{box-shadow:0 0 0 0 hsl(var(--vh,215) 100% 72%/.7)}100%{box-shadow:0 0 0 30px hsl(var(--vh,215) 100% 72%/0)}}
.ob-vrow.playing .ob-vorb{animation:none;filter:brightness(calc(1 + var(--lv,0) * .3));scale:calc(1.08 + var(--lv,0) * .12);transition:none;box-shadow:0 0 0 calc(2px + var(--lv,0) * 5px) hsl(var(--vh,215) 100% 72%/calc(.2 + var(--lv,0) * .4)),0 0 calc(12px + var(--lv,0) * 30px) hsl(var(--vh,215) 100% 60%/.6)}
.ob-vrow:active .ob-vorb{scale:.94}
.ob-vrow{min-height:68px}
html.orbitx-reduce-motion .ob-vorb{animation:none!important}
/* WebGL liquid body: when it is running, the CSS blobs and ribbons below it are switched off (they stay as the fallback) */
.ob-vdot .gl-c,.ob-vorb .gl-c{position:absolute;inset:0;z-index:1;display:block;width:100%;height:100%;border-radius:50%;pointer-events:none}
.ob-vdot.gl .pl,.ob-vdot.gl .sw,.ob-vorb.gl .pl,.ob-vorb.gl .sw{display:none}
.ob-vorb.gl{filter:none}
@media(prefers-reduced-motion:reduce){.ob-vorb{animation:none!important}}
/* ── voice sheet ── */
.ob-vwrap{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;color:inherit;z-index:9100;pointer-events:none;overflow:hidden}
.ob-vwrap[hidden]{display:none}
.ob-vwrap.open{pointer-events:auto}
.ob-vbd{position:absolute;inset:0;background:rgba(3,7,15,.62);opacity:0}
.ob-vsheet{position:absolute;left:8px;right:8px;margin:0 auto;max-width:520px;bottom:calc(8px + env(safe-area-inset-bottom,0px));max-height:min(78vh,620px);display:flex;flex-direction:column;padding:8px 14px 16px;border-radius:26px;color:var(--text,#f4f7ff);
 background:linear-gradient(180deg,color-mix(in srgb,var(--bg2,#0b1220) 92%,#fff 3%),var(--bg2,#0b1220));box-shadow:inset 0 1px 0 color-mix(in srgb,#fff 12%,transparent),inset 0 0 0 1px color-mix(in srgb,var(--text,#f4f7ff) 9%,transparent),0 -22px 60px -18px rgba(0,0,0,.8);touch-action:none}
.ob-vgrab{align-self:center;width:38px;height:4.5px;margin:2px 0 10px;border-radius:3px;background:color-mix(in srgb,var(--text,#f4f7ff) 24%,transparent)}
.ob-vhead{display:flex;flex-direction:column;gap:3px;padding:2px 6px 12px}
.ob-vhead b{font-size:17px;font-weight:700}
.ob-vhead small{font-size:12.5px;color:var(--muted,#8fa1bb)}
.ob-vlist{position:relative;display:flex;flex-direction:column;gap:2px;overflow:auto;touch-action:pan-y;overscroll-behavior:contain}
.ob-vpill{position:absolute;left:0;right:0;top:0;height:0;border-radius:18px;pointer-events:none;
 background:color-mix(in srgb,var(--text,#f4f7ff) 9%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--text,#f4f7ff) 11%,transparent)}
.ob-vrow{position:relative;display:flex;align-items:center;gap:14px;min-height:62px;padding:8px 12px;margin:0;border:0;border-radius:18px;background:none;font:inherit;color:inherit;text-align:start;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:scale .35s cubic-bezier(.34,1.5,.5,1)}
.ob-vrow:active{scale:.975}
.ob-vrow:focus-visible{outline:2px solid color-mix(in srgb,var(--a,#65eadb) 70%,transparent);outline-offset:-2px}
.ob-vtxt{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1}
.ob-vtxt b{font-size:15.5px;font-weight:650;line-height:1.1}
.ob-vtxt small{font-size:12.5px;line-height:1.2;color:var(--muted,#8fa1bb);transition:color .3s}
.ob-vrow[aria-checked=true] small{color:color-mix(in srgb,var(--text,#f4f7ff) 70%,transparent)}
.ob-veq{display:flex;align-items:center;gap:2.5px;height:18px;opacity:0;transition:opacity .25s}
.ob-veq i{display:block;width:3px;height:6px;border-radius:2px;background:hsl(var(--vh,215) 95% 74%);transform-origin:50% 50%}
.ob-vrow.playing .ob-veq{opacity:1}
.ob-vrow.playing .ob-veq i{animation:obEq .7s ease-in-out infinite alternate}
.ob-vrow.playing .ob-veq i:nth-child(2){animation-delay:-.25s;animation-duration:.55s}
.ob-vrow.playing .ob-veq i:nth-child(3){animation-delay:-.45s;animation-duration:.82s}
@keyframes obEq{0%{scale:1 .5}100%{scale:1 2.7}}
.ob-vchk{flex:none;width:22px;height:22px;fill:none;stroke:hsl(var(--vh,215) 95% 76%);stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}
.ob-vchk path{stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset .4s cubic-bezier(.5,0,.2,1)}
.ob-vrow[aria-checked=true] .ob-vchk path{stroke-dashoffset:0;transition-delay:.08s}
.ob-vsk{height:62px;border-radius:18px;background:linear-gradient(100deg,transparent 20%,color-mix(in srgb,var(--text,#f4f7ff) 9%,transparent) 50%,transparent 80%) 0 0/220% 100%,color-mix(in srgb,var(--text,#f4f7ff) 5%,transparent);animation:obSk 1.3s linear infinite}
@keyframes obSk{from{background-position:120% 0,0 0}to{background-position:-120% 0,0 0}}
.ob-verr{display:flex;align-items:center;justify-content:center;min-height:62px;border:0;border-radius:18px;background:color-mix(in srgb,var(--bad,#ff8299) 14%,transparent);color:inherit;font:inherit;font-size:14px;cursor:pointer}
html.orbitx-reduce-motion .ob-halo i,html.orbitx-reduce-motion .ob-vrow *,html.orbitx-reduce-motion .ob-vchip{animation:none!important;transition:none!important}
@media(prefers-reduced-motion:reduce){.ob-halo i,.ob-vrow *,.ob-vchip{animation:none!important;transition:none!important}}

/* ── v6: orbs, auras, button motion ── */
.ob-vorb{width:58px;height:58px}
.ob-vorb.gl,.ob-vdot.gl{background:transparent}
.ob-vorb.gl u,.ob-vdot.gl u{opacity:.1}
.ob-vrow[aria-checked=true]::before{opacity:.72}
.ob-vrow:focus-visible{outline:1.5px solid color-mix(in srgb,var(--c2) 55%,transparent)}
.ob-vsheet{contain:paint}
.ob-vpill{will-change:translate}
.ob-vrow::before{filter:none;will-change:rotate,opacity;transition:opacity .35s ease,scale .5s cubic-bezier(.3,1.3,.5,1);
 -webkit-mask:radial-gradient(closest-side,transparent 52%,#000 68%,rgba(0,0,0,.45) 80%,transparent 100%);mask:radial-gradient(closest-side,transparent 52%,#000 68%,rgba(0,0,0,.45) 80%,transparent 100%)}
.ob-vrow.playing::before{scale:1.1}
.ob-vrow .ob-vorb,.ob-vrow[aria-checked=true] .ob-vorb,.ob-vrow.playing .ob-vorb{filter:none;will-change:scale;transition:scale .45s cubic-bezier(.3,1.35,.5,1);box-shadow:0 8px 22px -10px var(--c2)}
.ob-vrow.playing .ob-vorb{transition:none}
.ob-vrow.burst[aria-checked=true] .ob-vorb{animation:obPop .55s cubic-bezier(.3,1.3,.5,1)}
@keyframes obPop{0%{scale:.86}55%{scale:1.17}100%{scale:1.08}}
.ob-scrim{position:fixed;inset:0;z-index:8999;pointer-events:none;background:var(--bg2,#0b1220);opacity:0;transition:opacity .45s ease}
.ob-scrim.on{opacity:.86}
.ob-stage{--d:min(60vw,34vh,260px);position:fixed;left:50%;top:42%;width:var(--d);height:var(--d);margin:calc(var(--d) / -2) 0 0 calc(var(--d) / -2);z-index:9001;pointer-events:none;
 opacity:0;scale:.3;translate:0 22vh;visibility:hidden;transition:opacity .3s,scale .45s cubic-bezier(.4,0,.2,1),translate .45s cubic-bezier(.4,0,.2,1),visibility 0s .45s}
.ob-stage.show{opacity:1;scale:1;translate:0 0;visibility:visible;pointer-events:auto;transition:opacity .4s,scale .8s cubic-bezier(.3,1.3,.4,1),translate .8s cubic-bezier(.2,.9,.2,1),visibility 0s}
.ob-aura{position:absolute;inset:-34%;border-radius:50%;opacity:.3;will-change:scale,opacity;background:radial-gradient(closest-side,var(--c2) 40%,transparent 100%)}
.ob-stage .ob-vorb.ob-hero{position:absolute;inset:0;width:100%;height:100%;box-shadow:none;filter:none;will-change:scale;transition:none;cursor:pointer}
html.orbitx-reduce-motion .ob-stage,html.orbitx-reduce-motion .ob-scrim{transition:none}
.ob-vchip,.ob-vchip.side{position:fixed;right:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 143px);translate:-50% 0;z-index:9002;height:46px;border-radius:23px;-webkit-backdrop-filter:blur(16px) saturate(1.3);backdrop-filter:blur(16px) saturate(1.3);
 background:color-mix(in srgb,var(--text,#f4f7ff) 9%,color-mix(in srgb,var(--bg2,#0b1220) 72%,transparent));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--text,#f4f7ff) 13%,transparent),inset 0 1px 0 color-mix(in srgb,#fff 12%,transparent),0 10px 24px -12px rgba(0,0,0,.75)}
.ob-vchip,.ob-vchip.side{left:calc(50% + 102px);width:104px;padding:0 9px 0 7px;gap:7px;justify-content:flex-start;direction:ltr;touch-action:manipulation}
.ob-vchip>svg{display:none}
.ob-vchip .ob-vdot{--os:26px;width:26px;height:26px}
.ob-vmeta{display:flex;flex-direction:column;align-items:center;gap:3px;flex:1;min-width:0}
.ob-vmeta .ob-vname{width:100%;justify-items:center}
.ob-vmeta .ob-vname>span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ob-vdots{display:flex;gap:3px}
.ob-vdots i{width:4px;height:4px;border-radius:2px;background:currentColor;opacity:.28;transition:width .4s cubic-bezier(.3,1.4,.5,1),opacity .3s}
.ob-vdots i.on{width:10px;opacity:.95;background:hsl(var(--vh,215) 95% 78%)}
.ob-stage{touch-action:pan-y}
.ob-stage{width:92px;height:92px;margin:0 0 0 -46px;top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 120px)}
.ob-stage.show.big{scale:var(--k,2.5);translate:0 calc(166px - 58vh)}
.ob-scrim{top:auto;height:270px;background:linear-gradient(to top,var(--bg2,#0b1220) 38%,transparent)}
.ob-scrim.full{height:100%;background:var(--bg2,#0b1220)}
.ob-scrim.full.on{opacity:.88}
.ob-halo{height:min(230px,30vh);transition:height .5s}
.ob-halo.big{height:min(520px,66vh)}
.ob-halo{-webkit-mask:linear-gradient(to top,#000 25%,rgba(0,0,0,.5) 62%,transparent 98%);mask:linear-gradient(to top,#000 25%,rgba(0,0,0,.5) 62%,transparent 98%)}
.ob-halo .hh-ring{left:0;right:0;bottom:0;width:auto;height:100%;aspect-ratio:auto;translate:none;border-radius:0;background:radial-gradient(70% 80% at 50% 100%,rgba(190,215,255,.5),rgba(190,215,255,.2) 50%,transparent 100%)}
.ob-vchip{-webkit-touch-callout:none}
 
.ob-vrow{min-height:74px;isolation:isolate}
.ob-vrow::before{content:'';position:absolute;inset-inline-start:0;top:50%;width:82px;height:82px;margin-top:-41px;border-radius:50%;pointer-events:none;
 background:conic-gradient(var(--c1),var(--c2),var(--c3),var(--c1));filter:blur(7px);opacity:0;scale:.6;
 -webkit-mask:radial-gradient(closest-side,transparent 56%,#000 72%,transparent 100%);mask:radial-gradient(closest-side,transparent 56%,#000 72%,transparent 100%);
 transition:opacity .5s,scale .7s cubic-bezier(.34,1.5,.5,1)}
.ob-vrow[aria-checked=true]::before{opacity:.95;scale:1;animation:obAura 7s linear infinite}
.ob-vrow.playing::before{scale:calc(1.04 + var(--lv,0) * .2);animation-duration:2.6s}
.ob-vrow .ob-vorb,.ob-vrow[aria-checked=true] .ob-vorb{box-shadow:0 8px 24px -9px var(--c2);animation:none}
.ob-vrow.burst[aria-checked=true] .ob-vorb{animation:obBurst .8s cubic-bezier(.3,1.4,.5,1),obRing .95s ease-out}
@keyframes obAura{to{rotate:360deg}}
.ob-db,.ob-vchip,.ob-vrow{-webkit-user-select:none;user-select:none}
.ob-db{transition:scale .5s cubic-bezier(.34,1.7,.5,1),background .45s,color .45s,box-shadow .35s;
 transition:scale .65s linear(0,.35 9%,.92 19%,1.14 28%,1.09 38%,.98 52%,1 68%,1),background .45s,color .45s,box-shadow .35s}
.ob-db:active{scale:.87;transition:scale .11s ease-out}
@media(hover:hover){.ob-db:hover{scale:1.06}.ob-db:active{scale:.9}}
.ob-db::after{content:'';position:absolute;inset:1px;border-radius:50%;pointer-events:none;background:linear-gradient(165deg,rgba(255,255,255,.17),rgba(255,255,255,0) 46%)}
.ob-db svg{transition:rotate .55s cubic-bezier(.34,1.7,.5,1),scale .4s cubic-bezier(.34,1.7,.5,1),opacity .25s}
.ob-db:active svg{scale:.86}
.ob-dend:active svg{rotate:90deg}
.ob-dmic::before{content:'';position:absolute;inset:-9px;border-radius:50%;pointer-events:none;border:1.5px solid var(--a,#65eadb);opacity:calc(var(--lv,0) * .75);scale:calc(.92 + var(--lv,0) * .22)}
.ob-dmic.ob-muted::before{opacity:0}
.ob-rp{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none}
.ob-rp b{position:absolute;border-radius:50%;background:radial-gradient(closest-side,currentColor 45%,transparent);opacity:0}
html.orbitx-reduce-motion .ob-vrow::before{animation:none!important;transition:none!important}
@media(prefers-reduced-motion:reduce){.ob-vrow::before{animation:none!important;transition:none!important}}
/* ── living hero orb: the shader draws past the sphere (membrane, corona, sound rings) ── */
.ob-stage .ob-vorb.ob-hero.gl{overflow:visible;background:none}
.ob-stage .ob-hero.gl .gl-c{inset:-30%;width:160%;height:160%;max-width:none;border-radius:0}
.ob-stage .ob-hero.gl u{display:none}
.ob-stage .ob-hero{will-change:scale,translate}
.ob-stage .ob-aura{inset:-48%;background:radial-gradient(closest-side,var(--c2) 18%,color-mix(in srgb,var(--c2) 35%,transparent) 55%,transparent 100%)}
`;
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
    svg.append(r);
  });
  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  btn.append(svg);
  mic.insertAdjacentElement('beforebegin', btn);

  /* ───────── bottom dock: settings · speaker · mic (mute, live wave inside) · end ───────── */
  const mk = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const sv = inner => '<svg viewBox="0 0 24 24" aria-hidden="true">' + inner + '</svg>';
  const ICO = {
    set: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    spkOn: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    spkOff: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6M21 9l-5 6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/><line class="ob-slash-gap" x1="4.5" y1="4.5" x2="19.5" y2="19.5" pathLength="1"/><line class="ob-slash" x1="4.5" y1="4.5" x2="19.5" y2="19.5" pathLength="1"/>',
    end: '<path d="M6 6l12 12M18 6 6 18"/>'
  };
  const dock = mk('div', 'ob-dock');
  const dBtn = (cls, html, fn) => { const b = mk('button', 'ob-db ' + cls, html); b.type = 'button'; b.addEventListener('click', e => { e.preventDefault(); fn(); }); return b; };
  const dSet = dBtn('ob-dset', sv(ICO.set), () => openSheet());
  const dSpk = dBtn('ob-dspk', sv(ICO.spkOn), () => { setSpeaker(!spkOn); buzz(6); });
  const dMic = dBtn('ob-dmic', '<span class="ob-mw"></span>' + sv(ICO.mic), () => setMuted(!muted));
  const dEnd = dBtn('ob-dend', sv(ICO.end), () => set(false));
  dMic.setAttribute('aria-pressed', 'false');
  dMic.querySelector('.ob-mw').append(cv);
  dock.append(dSet, dSpk, dMic, dEnd);
  document.body.append(dock);

  const label = () => {
    const l = active ? T('پایان حالت مکالمه', 'End conversation mode') : T('حالت مکالمه', 'Conversation mode');
    btn.setAttribute('aria-label', l);
    btn.title = l;
    dockLabels();
  };
  const setLabel = (b, l) => { b.setAttribute('aria-label', l); b.title = l; };
  const micLabel = () => setLabel(dMic, muted ? T('باز کردن میکروفون', 'Unmute microphone') : T('قطع میکروفون', 'Mute microphone'));
  function dockLabels() {
    setLabel(dSet, T('تنظیمات صدای دستیار', 'Assistant voice settings'));
    micLabel();
    setLabel(dEnd, T('پایان مکالمه', 'End conversation'));
  }
  const paintSpk = () => {
    dSpk.innerHTML = sv(spkOn ? ICO.spkOn : ICO.spkOff);
    dSpk.setAttribute('aria-pressed', String(!spkOn));
    setLabel(dSpk, spkOn ? T('قطع صدای دستیار', 'Mute assistant voice') : T('پخش صدای دستیار', 'Unmute assistant voice'));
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
  let active = false, muted = false, mm = 0, hv = 0, hl = 0, raf = 0, last = 0, t0 = 0, L = 0, intro = 0, lastHist = 0, hq = -1;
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
    if (!active && intro < .003 && L < .003 && mm < .003 && hv < .003 && hl < .003) { raf = 0; ctx.clearRect(0, 0, cv.width, cv.height); return; }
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
    haloStep(now, t, dt);
    orbStep(t, dt);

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
    if (!sheetOpen && q !== hq) { hq = q; { const lv = (q / 40).toFixed(3); dock.style.setProperty('--lv', lv); compose.style.setProperty('--lv', lv); chip.style.setProperty('--lv', lv); } }
  }
  const run = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };

  const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (_) {} };
  const pop = () => {
    if (still() || !btn.animate) return;
    try { btn.animate([{ scale: 1 }, { scale: .86, offset: .28 }, { scale: 1.07, offset: .62 }, { scale: 1 }], { duration: 520, easing: 'cubic-bezier(.34,1.4,.5,1)' }); } catch (_) {}
  };

  /* ───────── the dock's microphone is Claude's mute / unmute toggle (the composer mic is never touched) ───────── */
  let stream = null;
  const popMic = () => {
    if (still() || !dMic.animate) return;
    try { dMic.animate([{ scale: 1 }, { scale: .86, offset: .3 }, { scale: 1.07, offset: .65 }, { scale: 1 }], { duration: 460, easing: 'cubic-bezier(.34,1.4,.5,1)' }); } catch (_) {}
  };
  function setMuted(m) {
    m = !!m;
    if (!active || m === muted) return muted;
    muted = m;
    dMic.classList.toggle('ob-muted', m);
    dMic.setAttribute('aria-pressed', String(m));
    if (stream) stream.getAudioTracks().forEach(tr => { tr.enabled = !m; });
    micLabel(); popMic(); buzz(m ? [8, 40, 8] : 7); run();
    btn.dispatchEvent(new CustomEvent('orbitx:conversation-mute', { bubbles: true, detail: { muted: m } }));
    return muted;
  }
  const ctr = r => [r.left + r.width / 2, r.top + r.height / 2];
  /* FLIP: from the composer's mic to the dock (and back). Falls back to a rise from below. */
  function fly(back) {
    if (still() || !dMic.animate) return;
    const a = mic.getBoundingClientRect(), b = dMic.getBoundingClientRect();
    const [ax, ay] = a.width ? ctr(a) : [innerWidth / 2, innerHeight - 40], [bx, by] = ctr(b);
    const s0 = a.width ? a.width / b.width : .5, dx = ax - bx, dy = ay - by;
    const ease = back ? 'cubic-bezier(.4,0,.2,1)' : 'cubic-bezier(.32,.72,0,1)';
    const mk2 = (el, frames, o) => { try { const an = el.animate(frames, o); an.finished.then(() => an.cancel(), () => {}); } catch (_) {} };
    const from = { translate: dx + 'px ' + dy + 'px', scale: s0 }, to = { translate: '0 0', scale: 1 };
    mk2(dMic, back ? [to, from] : [from, to], { duration: back ? 360 : 640, easing: ease, fill: 'both' });
    [dSpk, dEnd].forEach((el, i) => {
      const [cx, cy] = ctr(el.getBoundingClientRect()), o = { translate: (bx - cx) + 'px ' + (by - cy) + 'px', scale: .3, opacity: 0 }, n = { translate: '0 0', scale: 1, opacity: 1 };
      mk2(el, back ? [n, o] : [o, n], back ? { duration: 260, easing: ease, fill: 'both' } : { duration: 620, delay: 140 + i * 60, easing: 'cubic-bezier(.34,1.5,.5,1)', fill: 'both' });
    });
  }
  function enterVoice() {
    try { const c = window.orbitxVoiceCtl; if (c && c.state && c.state() !== 'idle' && window.orbitxVoiceCancel) window.orbitxVoiceCancel(); } catch (_) {}
    compose.classList.add('ob-vc');
    dMic.classList.remove('ob-muted');
    dMic.setAttribute('aria-pressed', 'false');
    dockLabels(); paintSpk();
    dock.classList.add('show');
    fly(false);
    const ae = document.activeElement;
    if (ae && ae.blur && ae !== document.body) ae.blur();
  }
  function leaveVoice() {
    compose.classList.remove('ob-vc');
    dMic.classList.remove('ob-muted');
    dMic.setAttribute('aria-pressed', 'false');
    fly(true);
    dock.classList.remove('show');
  }
  /* Leaving the bot screen ends the conversation unless the user opted into app-wide voice control. */
  let offT = 0;
  const preserveVoiceControl = () => {
    try { return !!window.OrbitXVoiceControl?.isEnabled?.(); } catch (_) { return false; }
  };
  const syncConversationPanel = () => {
    if (!active) return;
    if (panel.classList.contains('active') || preserveVoiceControl()) { clearTimeout(offT); offT = 0; return; }
    if (!offT) offT = setTimeout(() => {
      offT = 0;
      if (active && !panel.classList.contains('active') && !preserveVoiceControl()) set(false);
    }, 450);
  };
  new MutationObserver(syncConversationPanel).observe(panel, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('orbitx:voice-control-state', syncConversationPanel);

  function set(on) {
    on = !!on;
    if (on === active) return active;
    active = on;
    if (on) { size(); h = []; v = []; hist.fill(0); L = 0; t0 = 0; muted = false; mm = 0; kick = 0; lowQ = false; frameAvg = 16.7; enterVoice(); setTimeout(() => { if (active && !sheetOpen) chip.classList.add('show'); }, still() ? 0 : 320); }
    else { closeSheet(false); stopPreview(); chip.classList.remove('show'); muted = false; leaveVoice(); }
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
    label(); pop(); buzz(on ? 9 : 6);
    heroShow();
    run();
    btn.dispatchEvent(new CustomEvent('orbitx:conversation', { bubbles: true, detail: { active: on } }));
    return active;
  }
  btn.addEventListener('click', e => { e.preventDefault(); set(!active); });
  window.addEventListener('resize', () => { if (active) size(); });
  new MutationObserver(label).observe(root, { attributes: true, attributeFilter: ['lang'] });
  label();

  /* Appears with the same spring the other composer buttons use. */
  if (!still() && btn.animate) {
    try { btn.animate([{ opacity: 0, scale: .55 }, { opacity: 1, scale: 1 }], { duration: 560, delay: 140, easing: 'cubic-bezier(.34,1.5,.5,1)', fill: 'backwards' }); } catch (_) {}
  }

  /* ───────── voices, light halos and the voice sheet: all of it lives inside the bot composer ───────── */
  const VKEY = 'orbitx:conversation-voice';
  const BASE = [
    { id: 'sara', name: 'Sara', desc: 'صدای زنانه', descEn: 'Female voice', preview: '' },
    { id: 'myriam', name: 'Myriam', desc: 'صدای زنانه', descEn: 'Female voice', preview: '' },
    { id: 'javid', name: 'Javid', desc: 'صدای مردانه', descEn: 'Male voice', preview: '' },
    { id: 'kasra', name: 'Kasra', desc: 'صدای مردانه', descEn: 'Male voice', preview: '' }
  ];
  let voices = BASE.slice(), voiceId = '', voicesState = 'ready', spkOn = true, engineState = '', outExt = 0, outAt = 0;
  let wL = 1, wT = 0, wS = 0, kick = 0, sampleUntil = 0, hlq = -1, hvq = -1, hcs = '', sheetOpen = false, preview = null, sampleTimer = 0, closeTok = 0, drag = null;
  try { voiceId = localStorage.getItem(VKEY) || ''; } catch (_) {}
  if (!BASE.some(v => v.id === voiceId)) voiceId = BASE[0].id;
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const EASE = 'cubic-bezier(.32,.72,0,1)';
  const HUES = { sara: 262, myriam: 342, javid: 212, kasra: 164 };
  /* deep · body · accent · light — one signature palette per voice */
  const PALS = {
    sara: ['#2a1470', '#7b5cff', '#e58bff', '#e9ddff'],
    myriam: ['#6a1240', '#ff4f8b', '#ff9e6b', '#ffe6d6'],
    javid: ['#06246b', '#1f7cff', '#39d5ff', '#e8f8ff'],
    kasra: ['#043b3a', '#0fb89a', '#8fe36b', '#f1ffd9']
  };
  const hueOf = id => { if (HUES[id] != null) return HUES[id]; let x = 0; for (const c of String(id)) x = (x * 31 + c.charCodeAt(0)) % 360; return 160 + (x % 180); };
  const hsl = (h, s, l) => '#' + [0, 8, 4].map(n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
  const palHex = id => PALS[id] || [hsl(hueOf(id), .7, .22), hsl(hueOf(id), .95, .6), hsl((hueOf(id) + 50) % 360, .95, .66), hsl(hueOf(id), 1, .93)];
  const curVoice = () => voices.find(v => v.id === voiceId) || voices[0] || BASE[0];
  const vdesc = v => (isEn() && v.descEn) || v.desc || '';

  /* — halos — */
  const halo = el('div', 'ob-halo');
  halo.setAttribute('aria-hidden', 'true');
  ['hh-floor', 'hh-core', 'hh-a', 'hh-b', 'hh-el', 'hh-er', 'hh-ring'].forEach(c => halo.append(el('i', c)));
  document.body.append(halo);
  /* listening = calm blue, thinking = slow deep-blue breathing, speaking = bright light blue (three glows each) */
  const HC = {
    listening: [[58, 118, 246], [104, 150, 255], [72, 186, 255]],
    thinking: [[44, 40, 186], [92, 54, 202], [40, 66, 206]],
    speaking: [[128, 208, 255], [196, 242, 255], [150, 186, 255]]
  };
  function curState(t, now) {
    if (sampleUntil > now) return 'speaking';
    if (engineState) return engineState;
    const c = t % 9.6;
    return c < 3.4 ? 'listening' : c < 5.6 ? 'thinking' : 'speaking';
  }
  function haloStep(now, t, dt) {
    const st = curState(t, now), calm = still(), k = 1 - Math.exp(-dt / 360);
    wL += ((st === 'listening' ? 1 : 0) - wL) * k;
    wT += ((st === 'thinking' ? 1 : 0) - wT) * k;
    wS += ((st === 'speaking' ? 1 : 0) - wS) * k;
    let tg;
    if (st === 'thinking') tg = calm ? .26 : .24 + .15 * Math.sin(t * 1.5);
    else if (st === 'speaking') tg = Math.min(1, 1.12 * (now - outAt < 400 ? outExt : (calm ? .4 : demoLevel(t * .85 + 4.2))) + .06);
    else tg = muted ? 0 : L;
    voiceSig = st === 'thinking' || (muted && st === 'listening') ? 0
      : st === 'speaking' ? (now - outAt < 400 ? outExt : tg)
      : now - extAt < 400 ? external : L;
    tg = clamp(tg + kick * .5, 0, 1);
    hl += (tg - hl) * (1 - Math.exp(-dt / (tg > hl ? 50 : 240)));
    kick *= Math.exp(-dt / 520);
    hv += ((active ? 1 : 0) - hv) * (1 - Math.exp(-dt / (active ? 520 : 380)));
    const dim = 1 - .62 * mm * wL, ws = (wL + wT + wS) || 1, dull = mm * wL * .8, wh = kick * .32;
    const cols = [0, 1, 2].map(i => [0, 1, 2].map(j => {
      let x = (HC.listening[i][j] * wL + HC.thinking[i][j] * wT + HC.speaking[i][j] * wS) / ws;
      x += (118 - x) * dull;
      return Math.round(x + (255 - x) * wh);
    }).join(',')).join('|');
    const q = Math.round(hl * 90);
    if (!sheetOpen && q !== hlq) { hlq = q; halo.style.setProperty('--hl', (q / 90).toFixed(3)); }
    const vq = Math.round(hv * dim * 100);
    if (vq !== hvq) { hvq = vq; halo.style.setProperty('--hv', (vq / 100).toFixed(2)); halo.classList.toggle('on', vq > 0); }
    if (!sheetOpen && cols !== hcs) { hcs = cols; cols.split('|').forEach((c, i) => halo.style.setProperty('--hc' + (i + 1), c)); }
  }
  /* orb engine: every orb's colour swirls and light blobs are moved here (not by CSS keyframes) so their speed and swell follow the voice level */
  let orbs = [], fr = 0, stage = null, aura = null, heroOrb = null, voiceSig = 0, frameAvg = 16.7, lowQ = false;
  const scrim = el('div', 'ob-scrim');
  let big = false, room = null;
  function makeRoom(on) {
    if (!on) { if (room) { room.e.style.paddingBottom = room.p; room = null; } return; }
    if (room) return;
    const e = [...panel.querySelectorAll('*')].filter(n => !n.closest('.obot-compose') && n.clientHeight > panel.clientHeight * .35 && /auto|scroll/.test(getComputedStyle(n).overflowY)).sort((a, b) => b.clientHeight - a.clientHeight)[0];
    if (!e) return;
    const end = e.scrollHeight - e.scrollTop - e.clientHeight < 80;
    room = { e, p: e.style.paddingBottom };
    e.style.paddingBottom = Math.max(0, 232 - (innerHeight - e.getBoundingClientRect().bottom)) + 'px';
    if (end) e.scrollTop = e.scrollHeight;
  }
  function setBig(on) {
    big = on;
    stage.style.setProperty('--k', (Math.min(innerWidth * .6, innerHeight * .34, 260) / 92).toFixed(3));
    heroOrb.cw = on ? 370 : 148;
    heroShow();
  }
  function heroShow() {
    if (!stage) return;
    const on = active && !sheetOpen;
    scrim.classList.toggle('on', active);
    scrim.classList.toggle('full', big);
    halo.classList.toggle('big', big);
    chip.classList.toggle('side', !big);
    makeRoom(active);
    if (!active) big = false;
    stage.classList.toggle('show', on);
    stage.classList.toggle('big', big);
    if (on && still()) { heroOrb.pc = palTarget(heroOrb); glPaint(heroOrb, true); }
  }
  /* inside colours move with the sound: body leans to the accent, accent to the light; thinking slowly trades them */
  function heroPal(o) {
    const p = palTarget(o), m = Math.min(1, o.lv * 1.15), th = wT * (.5 + .5 * Math.sin(performance.now() / 620));
    const mix = (i, j, k) => [0, 1, 2].map(c => p[i * 3 + c] + (p[j * 3 + c] - p[i * 3 + c]) * k);
    return [...mix(0, 1, m * .28), ...mix(1, 2, Math.min(1, m * .8 + th * .7)), ...mix(2, wS > .5 ? 3 : 1, m * .5 + th * .5), ...mix(3, 2, m * .25)];
  }
  /* orb engine. Every orb has ONE integrated clock (o.t): the voice level only changes how fast it advances (and that speed is itself
   * eased), so nothing ever jumps when the level moves. Five colour bodies follow their own slow looping paths, stretch like liquid,
   * and spread / swell with the voice; the silk ribbons and the hot core follow the same clock. */
  const ORB_W = [[.37, .53, .61, .29, .43], [.51, .41, .33, .57, .47], [.31, .27, .39, .23, .35], [.43, .49, .37, .55, .29]];
  const ORB_R = [22, 27, 30, 24, 12];

  /* WebGL liquid body for every orb: domain-warped noise flows through the sphere, colours come from the voice hue (analogous +
   * complementary partners), bright veins and a breathing core react to the voice level. One tiny context per canvas size renders the
   * orb and it is copied into the orb's own canvas; if WebGL is missing or lost, the CSS blobs above simply keep running. */
  const GL_VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const GL_FS = `precision highp float;uniform vec2 uR,uG;uniform float uT,uE,uS,uK,uH,uZ,uO,uMu;uniform vec3 uA,uB,uC,uD,uW;
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1.,0.)),f.x),mix(hs(i+vec2(0.,1.)),hs(i+vec2(1.,1.)),f.x),f.y);}
float fb(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<3;i++){v+=a*nz(p);p=m*p;a*=.46;}return v*1.18;}
vec2 rot(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
/* a tilted halo orbiting inside the glass: a bright comet head, the near side brighter than the far side */
float halo(vec2 p,float tilt,float sq,float rad,float spin){vec2 q=rot(p,tilt);q.y/=sq;float e=abs(length(q)-rad);
 float head=pow(.5+.5*cos(atan(q.y,q.x)-spin),6.);return (exp(-e*e*1400.)*.7+exp(-e*13.)*.22)*(.18+1.5*head)*(.5+.5*smoothstep(-.3,.3,q.y));}
float dust(vec2 p){vec2 g=p*6.5+vec2(uT*.22,-uT*.5);vec2 i=floor(g),f=fract(g)-.5;float h=hs(i);vec2 o=vec2(hs(i+3.1),hs(i+7.7))-.5;
 float tw=.5+.5*sin(uT*2.6+h*40.);return step(.7,h)*tw*tw*exp(-dot(f-o*.6,f-o*.6)*110.);}
void main(){
 vec2 uv=(gl_FragCoord.xy/uR*2.-1.)*uZ;float an=atan(uv.y,uv.x);
 /* the membrane: whole numbers of waves around the circle, so the outline never has a seam */
 float Rs=.955+uE*.026*(sin(an*3.+uT*3.1)+.6*sin(an*5.-uT*4.3));
 float Rh=.958+.009*sin(an*2.+uT*1.3)+uE*(.026*sin(an*3.+uT*2.7)+.015*sin(an*5.-uT*3.9))+uO*.017*sin(an*8.+uT*7.)*sin(an*3.-uT*2.);
 float R=mix(Rs,Rh,uH);
 vec2 n=uv/R;float d=length(n);float z=sqrt(max(0.,1.-d*d));float px=2.*uZ/uR.x;
 float m=1.-smoothstep(1.-px*1.5,1.,d);
 vec3 col=vec3(0.);
 if(m>0.){
  float t=uT*.3;float sw=t*.45+(1.-d)*(.9+uS*1.2+uW.y*1.6);
  vec2 p=rot(n,sw)/(.64+.36*z);
  p+=n*sin(d*13.-uT*7.)*.022*uO*uH;
  vec2 q=vec2(fb(p*1.1+vec2(0.,t)),fb(p*1.1+vec2(5.2,1.3)-vec2(t*.8,0.)));
  vec2 w=vec2(fb(p+2.2*q+vec2(1.7,9.2)+t*.6),fb(p+2.2*q+vec2(8.3,2.8)-t*.5));
  col=mix(uA,uB,smoothstep(.3,.84,fb(p*.9+1.8*w)));
  col=mix(col,uC,smoothstep(.4,.78,w.x)*.92);
  float cl=smoothstep(.56,.98,fb(n*1.3+1.8*w-vec2(0.,t*.9))-n.y*.14);
  col=mix(col,mix(uC,uD,.62),cl*.55);
  col=mix(col,uA,smoothstep(-.1,1.1,-n.y+(q.x-.5)*1.2)*.46);
  float y1=p.y+(.3+.16*uE*uH)*sin(p.x*2.6+t*2.3+w.x*3.)+(q.x-.5)*.7;
  float y2=(p.x-p.y)*.7+.26*sin((p.x+p.y)*3.-t*2.8+w.y*3.)-.18;
  col+=uD*(exp(-y1*y1*40.)*(.13+.3*uE)+exp(-y1*y1*700.)*(.08+.28*uE)*uH);
  col+=mix(uC,uD,.45)*(exp(-y2*y2*75.)*(.13+.28*uE)+exp(-y2*y2*900.)*(.06+.22*uE)*uH);
  col+=uD*exp(-dot(n,n)*6.)*(.02+.3*uE+.035*sin(uT*2.2));
  float g=length(n+(q-.5)*.34);
  col=mix(col,mix(uC,uD,.4),exp(-g*g*mix(14.,3.2,uK))*uK*.55);
  col+=mix(uB,uD,.5)*exp(-pow((g-.2-.52*uK)*7.,2.))*uK*.34;
  col=mix(col,col.brg,smoothstep(.45,.9,w.y)*uS*.16);
  if(uH>.5){
   col+=mix(uD,vec3(1.),.2)*halo(n,-.5+.14*sin(uT*.37),.34,.7+.06*uE,uT*1.5)*(.34+.62*uE+.3*uW.y);
   col+=mix(uC,vec3(1.),.25)*halo(n,.9+.12*cos(uT*.29),.45,.52+.08*uE,2.-uT*1.15)*(.26+.66*uE+.3*uW.y);
   col+=mix(uB,uD,.6)*halo(n,2.2+uT*.09,.7,.36+.12*uE,uT*2.1)*(.12+.5*uE);
   col+=mix(uD,vec3(1.),.6)*(dust(p)+.6*dust(p*1.7+4.))*(.35+.9*uE);
   float c=length(n-vec2(.07*sin(uT*.9),.06*cos(uT*.71)));
   col+=mix(uD,vec3(1.),.5)*exp(-c*c*(38.-20.*uE))*(.14+.44*uE+.2*uO);
  }
  col*=1.-.24*smoothstep(.55,1.,d);
  col+=mix(uC,uD,.5+.5*sin(an*2.+uT*.8))*pow(1.-z,2.6)*(.52+.3*uE*uH);
  col+=mix(uC,uD,.35)*smoothstep(.66,.9,d)*(1.-smoothstep(.9,1.,d))*smoothstep(.25,.95,-n.y)*.34;
  col+=vec3(1.)*pow(smoothstep(.93,1.,d),3.)*(.1+.2*smoothstep(-.2,.9,dot(n,vec2(-.55,.83))))*uH;
  vec2 h=n-vec2(-.33,.47);col+=vec3(exp(-(h.x*h.x*24.+h.y*h.y*70.))*.34);
  vec2 h2=n-vec2(.46,-.5);col+=vec3(exp(-dot(h2,h2)*190.)*.22)*uH;
  col=max(mix(vec3(dot(col,vec3(.299,.587,.114))),col,1.14),0.);
  col=min(col,.8+.2*(1.-exp(-max(col-.8,0.)*5.)));
  col+=(hs(gl_FragCoord.xy)-.5)*.012;
  col=mix(col,vec3(dot(col,vec3(.299,.587,.114)))*.6,uMu*.75);
 }
 vec3 pm=col*m;float al=m;
 if(uH>.5&&m<1.){
  /* everything around the sphere: corona, sound rings (out while it speaks, in while it listens), comets while it thinks */
  float o=max(d-.985,0.);float fl=nz(vec2(cos(an),sin(an))*2.3+vec2(uT*.34,-uT*.27));
  vec3 hc=mix(uB,uC,.5+.5*sin(an*2.+uT*.9+fl*3.));hc=mix(hc,uD,smoothstep(.55,.9,fl)*.6);
  float k=(exp(-o/(.045+.07*uE))*(.2+.52*uE)+exp(-o/(.17+.16*uE))*(.07+.24*uE))*(.55+fl*.9);
  float rr=length(uv);float rg=0.;
  for(int i=0;i<2;i++){float g=i==0?uG.x:uG.y;float rad=mix(1.5-.45*g,1.02+.5*g,step(uW.x,uW.z));
   float e=rr-rad;rg+=exp(-e*e*mix(2600.,500.,g))*(1.-g)*(1.-g)*smoothstep(0.,.08,g);}
  k+=rg*.62*(1.-uW.y);
  float cm=0.;
  for(int i=0;i<2;i++){float s=float(i);float e=rr-(1.13+.12*s);float a=an-uT*(2.6-s*4.6)-s*2.4;
   cm+=exp(-e*e*1500.)*pow(.5+.5*cos(a),7.);}
  k+=cm*.85*uW.y;
  k*=(1.-smoothstep(1.3,1.58,rr))*(1.-uMu*.65);
  k=clamp(k,0.,1.);
  pm+=mix(hc,vec3(1.),clamp(rg*.3+cm*.3*uW.y,0.,.5))*k*(1.-m);al+=k*(1.-m);
 }
 gl_FragColor=vec4(pm,al);}`;
  const glCache = {};
  let glDead = false;
  function glFor(px) {
    if (glDead) return null;
    if (glCache[px]) return glCache[px].lost ? null : glCache[px];
    try {
      const cv = document.createElement('canvas');
      cv.width = cv.height = px;
      const gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
      if (!gl) throw 0;
      const sh = (ty, src) => { const x = gl.createShader(ty); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw 0; return x; };
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, GL_VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, GL_FS));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw 0;
      gl.useProgram(pr);
      const bf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, bf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, 'p');
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.viewport(0, 0, px, px);
      gl.uniform2f(gl.getUniformLocation(pr, 'uR'), px, px);
      const u = n => gl.getUniformLocation(pr, n);
      const G = { cv, gl, uT: u('uT'), uE: u('uE'), uS: u('uS'), uK: u('uK'), uH: u('uH'), uZ: u('uZ'), uO: u('uO'), uMu: u('uMu'), uW: u('uW'), uG: u('uG'), uP: ['uA', 'uB', 'uC', 'uD'].map(u) };
      cv.addEventListener('webglcontextlost', ev => { ev.preventDefault(); G.lost = true; glDead = true; }, false);
      return (glCache[px] = G);
    } catch (_) { glDead = true; return null; }
  }
  function glOff(o) {
    o.g = false;
    o.e.classList.remove('gl');
    if (o.gc) o.gc.remove();
  }
  function glInit(o) {
    if (glDead) return;
    try {
      o.gc = document.createElement('canvas');
      o.gc.className = 'gl-c';
      o.gc.setAttribute('aria-hidden', 'true');
      o.c2 = o.gc.getContext('2d');
      if (!o.c2) throw 0;
      o.e.insertBefore(o.gc, o.e.querySelector('u'));
      o.e.classList.add('gl');
      o.g = true;
    } catch (_) { glOff(o); }
  }
  function glPaint(o, force = false) {
    if (!o.g) return;
    const now = performance.now();
    // Keep the decorative WebGL layer below the realtime audio workload on mobile devices.
    // CSS orb motion continues at display refresh rate; only the expensive shader is throttled.
    /* The big orb follows the display; small ones (and slow devices) stay at the old cap. */
    const gap = o.hero && !lowQ ? 15 : 42;
    if (!force && o.lastGLPaintAt != null && now - o.lastGLPaintAt < gap) return;
    o.lastGLPaintAt = now;
    if (glDead) { glOff(o); return; }
    try {
      const d = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
      let px = Math.min(320, Math.round((o.cw || (o.cw = o.e.clientWidth)) * d * .8));
      if (o.hero && !lowQ) px = Math.min(440, Math.round(o.cw * d * .8));
      if (px < 8) return;
      const G = glFor(px);
      if (!G) { glOff(o); return; }
      if (o.gc.width !== px) { o.gc.width = px; o.gc.height = px; }
      const row = o.row, sel = row && row.getAttribute('aria-checked') === 'true';
      const e = Math.min(1, .14 + o.lv * 1.1 + (sel ? .2 : 0));
      G.gl.uniform1f(G.uT, o.t);
      G.gl.uniform1f(G.uE, e);
      G.gl.uniform1f(G.uS, o.hero ? o.es || 0 : o.lv);
      G.gl.uniform1f(G.uK, o.hero ? o.lv : 0);
      G.uP.forEach((uniform, i) => G.gl.uniform3f(uniform, o.pc[i * 3], o.pc[i * 3 + 1], o.pc[i * 3 + 2]));
      G.gl.uniform1f(G.uH, o.hero ? 1 : 0);
      G.gl.uniform1f(G.uZ, o.hero ? 1.6 : 1);
      G.gl.uniform1f(G.uO, o.hero ? o.on : 0);
      G.gl.uniform1f(G.uMu, o.hero ? mm : 0);
      G.gl.uniform3f(G.uW, o.hero ? wL : 0, o.hero ? wT : 0, o.hero ? wS : 0);
      G.gl.uniform2f(G.uG, o.hero ? o.ages[0] : 1, o.hero ? o.ages[1] : 1);
      G.gl.drawArrays(G.gl.TRIANGLE_STRIP, 0, 4);
      o.c2.clearRect(0, 0, px, px);
      o.c2.drawImage(G.cv, 0, 0);
    } catch (_) {
      // A lost/unsupported GPU context must never stop the voice UI or its audio event bridge.
      glDead = true;
      glOff(o);
    }
  }
  const hueTarget = o => hueOf(o.row ? o.row.dataset.id : curVoice().id);
  const palTarget = o => palHex(o.row ? o.row.dataset.id : curVoice().id).flatMap(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255));
  function mkOrb(e) {
    const id = (e.closest('.ob-vrow') || {}).dataset ? e.closest('.ob-vrow').dataset.id : '', seed = [...String(id || 'chip')].reduce((x, c) => (x * 31 + c.charCodeAt(0)) % 997, 7);
    const o = { e, pl: e.querySelector('.pl'), b: [...e.querySelectorAll('.pl i')], s1: e.querySelector('.s1'), s2: e.querySelector('.s2'), row: e.closest('.ob-vrow'),
      a1: (seed * 13) % 360, a2: (seed * 29) % 360, ph: [0, 1, 2, 3, 4].map(k => ((seed * (k + 3) * 0.61803) % 1) * 6.2832), t: (seed % 40) * 0.7, sp: .86 + (seed % 31) / 100, rate: 1, lv: 0, q: -1,
      env: 0, slow: 0, pos: 0, vel: 0, on: 0, hit: 0, ri: 0, ages: [1, 1], es: 0 };
    orbPlace(o);
    o.hc = o.hT = hueTarget(o);
    o.pc = palTarget(o);
    glInit(o);
    glPaint(o, true);
    return o;
  }
  function orbPlace(o) {
    const t = o.t, s = 1 + o.lv * .6;
    for (let k = 0; k < 5; k++) {
      const W = ORB_W, R = ORB_R[k] * s, p = o.ph[k];
      const x = Math.cos(t * W[0][k] + p) * R + Math.sin(t * W[2][k] * 1.7 + p * 2.3) * R * .35;
      const y = Math.sin(t * W[1][k] + p * 1.7) * R * .9 + Math.cos(t * W[3][k] * 1.3 + p) * R * .3;
      const sx = 1 + .24 * Math.sin(t * W[2][k] * 2.1 + p) + o.lv * .3, sy = 1 + .24 * Math.cos(t * W[3][k] * 1.8 + p * 1.4) + o.lv * .22;
      const core = k === 4 ? 1 + o.lv * .8 + .1 * Math.sin(t * 2.6 + p) : 1;
      o.b[k].style.transform = 'translate(' + x.toFixed(2) + '%,' + y.toFixed(2) + '%) rotate(' + ((t * W[1][k] * 40 + p * 57.3) % 360).toFixed(1) + 'deg) scale(' + (sx * core).toFixed(3) + ',' + (sy * core).toFixed(3) + ')';
    }
  }
  function orbStep(t, dt) {
    if (still()) return;
    const list_ = sheetOpen ? orbs.concat(dotOrb) : heroOrb && active ? [dotOrb, heroOrb] : [dotOrb], tt = performance.now() / 1000;
    fr++;
    frameAvg += (dt - frameAvg) * .04;
    if (frameAvg > 27 && fr > 90) lowQ = true;
    for (const [n, o] of list_.entries()) {
      const r = o.row, sel = r && r.getAttribute('aria-checked') === 'true', pl = r && r.classList.contains('playing');
      const tg = pl || o.hero ? hl : sel ? .1 + .06 * Math.sin(tt * 2.1 + o.ph[0]) : r ? 0 : hl * .8;
      if (o.hero) heroStep(o, tt, dt);
      else o.lv += (tg - o.lv) * (1 - Math.exp(-dt / 110));
      o.rate += ((1 + o.lv * 2.6 + (sel ? .55 : 0)) * o.sp - o.rate) * (1 - Math.exp(-dt / 420));
      o.t += dt * .001 * o.rate;
      o.a1 = (o.a1 + dt * .001 * 19 * o.rate) % 360; o.a2 = (o.a2 - dt * .001 * 27 * o.rate) % 360;
      if (!o.g) {
        o.s1.style.rotate = o.a1.toFixed(1) + 'deg'; o.s2.style.rotate = o.a2.toFixed(1) + 'deg';
        orbPlace(o);
      }
      if (o.g) {
        const ht = o.row ? o.hT : (o.hT = hueTarget(o)), dh = ((ht - o.hc + 540) % 360) - 180;
        o.hc = Math.abs(dh) < .05 ? ht : (o.hc + dh * (1 - Math.exp(-dt / 260)) + 360) % 360;
        const pt = o.hero ? heroPal(o) : palTarget(o), pk = 1 - Math.exp(-dt / (o.hero ? 130 : 260));
        o.pc = o.pc.map((c, i) => c + (pt[i] - c) * pk);
        if (!r || sel || pl || (fr + n) % 3 === 0) glPaint(o);
      }
      if (o.hero) heroMove(o, tt);
      if (r) o.e.style.scale = pl ? (1.08 + o.lv * .12).toFixed(3) : '';
      const q = Math.round(o.lv * 40);
      if (!o.g && q !== o.q) { o.q = q; o.e.style.setProperty('--lv', (q / 40).toFixed(2)); }
    }
  }
  /* The voice drives a fast envelope (syllables) and a slow one (phrases). Where the fast one jumps above the slow one a syllable has
   * started: a ring leaves and the membrane shivers. Size rides an underdamped spring, so it overshoots a little and settles. */
  function heroStep(o, tt, dt) {
    const x = Math.pow(clamp(voiceSig * 1.15, 0, 1), .65), now = tt * 1000;
    o.env += (x - o.env) * (1 - Math.exp(-dt / (x > o.env ? 34 : 160)));
    o.slow += (o.env - o.slow) * (1 - Math.exp(-dt / 280));
    if (o.env - o.slow > .075 && o.env > .22 && now - o.hit > 270) {
      o.hit = now; o.ri ^= 1; o.ages[o.ri] = 0;
      o.on = Math.min(1, o.on + .35 + (o.env - o.slow) * 2);
    }
    o.on *= Math.exp(-dt / 210);
    o.ages = o.ages.map(a => Math.min(1, a + dt / 1150));
    const goal = o.env * (1 - wT) + wT * (.16 + .07 * Math.sin(tt * 2.4));
    for (let left = Math.min(dt, 50) / 1000; left > 0; left -= .008) {
      const h = Math.min(.008, left);
      o.vel += ((goal - o.pos) * 300 - o.vel * 17) * h;
      o.pos += o.vel * h;
    }
    o.lv = clamp(o.pos, 0, 1.15);
    o.es += (o.slow - o.es) * (1 - Math.exp(-dt / 320));
  }
  function heroMove(o, tt) {
    const breathe = .012 * Math.sin(tt * 1.55) * (1 - Math.min(1, o.env * 2));
    const size = 1 + breathe + o.pos * .12 + o.on * .012, squash = clamp(o.vel * .008, -.032, .032);
    o.e.style.scale = (size * (1 + squash)).toFixed(4) + ' ' + (size * (1 - squash)).toFixed(4);
    o.e.style.translate = (Math.sin(tt * .83) * 1.1).toFixed(2) + 'px ' + (Math.sin(tt * 1.17) * 1.7 - o.pos * 2.4).toFixed(2) + 'px';
    aura.style.scale = (.88 + o.es * .26 + o.on * .05).toFixed(3);
    aura.style.opacity = ((.2 + o.es * .3 + o.on * .08) * (1 - mm * .6)).toFixed(3);
  }
  function bloom() {
    kick = .18; run();
    if (still()) return;
    const ring = halo.querySelector('.hh-ring');
    try { ring.animate([{ opacity: 0 }, { opacity: .14, offset: .35 }, { opacity: 0 }], { duration: 900, easing: 'ease-in-out' }); } catch (_) {}
  }

  /* — the voice chip: current voice, tap to open the list — */
  const chip = el('button', 'ob-vchip');
  chip.type = 'button';
  chip.setAttribute('aria-haspopup', 'dialog');
  chip.innerHTML = '<span class="ob-vdot"><em class="pl"><i></i><i></i><i></i><i></i><i></i></em><b class="sw s1"></b><b class="sw s2"></b><u></u></span><span class="ob-vmeta"><span class="ob-vname"><span></span></span><span class="ob-vdots"></span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>';
  const nameBox = chip.querySelector('.ob-vname');
  const dotOrb = mkOrb(chip.querySelector('.ob-vdot'));
  const setHue = () => {
    chip.style.setProperty('--vh', hueOf(curVoice().id));
    dotOrb.hT = hueTarget(dotOrb);
    if (still()) { dotOrb.hc = dotOrb.hT; dotOrb.pc = palTarget(dotOrb); glPaint(dotOrb, true); }
  };
  function paintChip(animate, dir) {
    const v = curVoice();
    while (nameBox.children.length > 1) nameBox.firstElementChild.remove();
    const old = nameBox.firstElementChild;
    old.getAnimations?.().forEach(a => a.cancel());
    old.style.cssText = '';
    chip.wa?.cancel();
    chip.setAttribute('aria-label', T('صدای بعدی، اکنون: ', 'Next voice, now: ') + v.name);
    chip.title = T('صدای بعدی', 'Next voice');
    setHue();
    if (stage) stageHue();
    const dots = chip.querySelector('.ob-vdots');
    while (dots.children.length < Math.min(voices.length, 6)) dots.append(el('i'));
    while (dots.children.length > Math.min(voices.length, 6)) dots.lastChild.remove();
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i === voices.indexOf(v)));
    if (old && old.textContent === v.name) return;
    if (!animate || still() || !nameBox.animate) { old.textContent = v.name; return; }
    const w0 = chip.offsetWidth, nu = el('span'), up = dir !== 'down';
    nu.textContent = v.name;
    nameBox.append(nu);
    old.style.cssText = 'position:absolute;left:0;right:0;text-align:center';
    const w1 = chip.offsetWidth;
    const o = { duration: 460, easing: EASE, fill: 'both' };
    try {
      old.animate([{ translate: '0 0', opacity: 1 }, { translate: '0 ' + (up ? -110 : 110) + '%', opacity: 0 }], o);
      nu.animate([{ translate: '0 ' + (up ? 110 : -110) + '%', opacity: 0 }, { translate: '0 0', opacity: 1 }], o).finished.then(() => { old.remove(); nu.getAnimations().forEach(a => a.cancel()); }, () => old.remove());
      chip.wa = chip.animate([{ width: w0 + 'px' }, { width: w1 + 'px' }], { duration: 460, easing: EASE });
    } catch (_) { old.textContent = v.name; nu.remove(); }
  }
  nameBox.firstElementChild.textContent = curVoice().name;
  paintChip(false);
  document.body.append(chip);

  /* — the big orb in the middle of the screen — */
  stage = el('div', 'ob-stage', '<i class="ob-aura"></i><span class="ob-vorb ob-hero"><em class="pl"><i></i><i></i><i></i><i></i><i></i></em><b class="sw s1"></b><b class="sw s2"></b><u></u></span>');
  aura = stage.firstChild;
  document.body.append(scrim, stage);
  const stageHue = () => {
    stage.style.setProperty('--vh', hueOf(curVoice().id));
    stage.style.setProperty('--c2', palHex(curVoice().id)[1]);
  };
  stageHue();
  heroOrb = mkOrb(stage.lastChild);
  heroOrb.hero = true;
  heroOrb.cw = 148;
  glPaint(heroOrb, true);
  let sx = null, swiped = false;
  stage.addEventListener('pointerdown', e => { sx = e.clientX; swiped = false; });
  stage.addEventListener('pointerup', e => {
    if (sx !== null && Math.abs(e.clientX - sx) > 32) { swiped = true; stepVoice(e.clientX < sx ? 1 : -1); }
    sx = null;
  });
  stage.addEventListener('click', e => { e.stopPropagation(); if (!swiped) setBig(!big); });

  /* — the sheet — */
  const wrap = el('div', 'ob-vwrap');
  wrap.hidden = true;
  const bd = el('div', 'ob-vbd');
  const sheet = el('div', 'ob-vsheet');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.innerHTML = '<div class="ob-vgrab"></div><div class="ob-vhead"><b></b><small></small></div>';
  const list = el('div', 'ob-vlist');
  list.setAttribute('role', 'radiogroup');
  const pill = el('i', 'ob-vpill');
  sheet.append(list);
  wrap.append(bd, sheet);
  document.body.append(wrap);
  /* The floating UI sits outside #botPanel; keep its taps and focus from reaching the page's own outside-click handlers. */
  ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'focusin', 'focusout'].forEach(ty =>
    [wrap, dock, chip].forEach(n => n.addEventListener(ty, e => e.stopPropagation())));
  const headB = sheet.querySelector('.ob-vhead b'), headS = sheet.querySelector('.ob-vhead small');
  const paintSheetText = () => {
    headB.textContent = T('صدای دستیار', 'Assistant voice');
    headS.textContent = T('صدایی را انتخاب کن تا نمونه‌اش را بشنوی', 'Pick a voice to hear a sample');
    sheet.setAttribute('aria-label', headB.textContent);
    list.setAttribute('aria-label', headB.textContent);
  };
  function placePill(anim) {
    const r = list.querySelector('.ob-vrow[aria-checked=true]');
    if (!r) { pill.style.height = '0px'; return; }
    pill.style.transition = anim && !still() ? 'translate .42s cubic-bezier(.3,1.18,.4,1)' : 'none';
    const ph = r.offsetHeight + 'px';
    if (pill.style.height !== ph) pill.style.height = ph;
    pill.style.translate = '0 ' + r.offsetTop + 'px';
  }
  function paintSelection(anim) {
    list.querySelectorAll('.ob-vrow').forEach(r => {
      const on = r.dataset.id === voiceId, was = r.getAttribute('aria-checked') === 'true';
      if (on && !was && anim && !still()) { r.classList.add('burst'); setTimeout(() => r.classList.remove('burst'), 950); }
      r.setAttribute('aria-checked', String(on));
      r.tabIndex = on ? 0 : -1;
    });
    placePill(anim);
  }
  function renderVoices() {
    list.textContent = '';
    orbs = [];
    list.append(pill);
    paintSheetText();
    if (voicesState === 'loading') {
      for (let i = 0; i < 4; i++) list.append(el('div', 'ob-vsk'));
      pill.style.height = '0px';
      return;
    }
    if (voicesState === 'error' || !voices.length) {
      const b = el('button', 'ob-verr', T('بارگذاری صداها انجام نشد، دوباره تلاش کن', 'Could not load voices, tap to retry'));
      b.type = 'button';
      b.addEventListener('click', () => btn.dispatchEvent(new CustomEvent('orbitx:conversation-voices-retry', { bubbles: true })));
      list.append(b);
      pill.style.height = '0px';
      return;
    }
    voices.forEach(v => {
      const r = el('button', 'ob-vrow');
      r.type = 'button';
      r.dataset.id = v.id;
      r.setAttribute('role', 'radio');
      r.style.setProperty('--vh', hueOf(v.id));
      palHex(v.id).slice(1).forEach((c, i) => r.style.setProperty('--c' + (i + 1), c));
      r.innerHTML = '<span class="ob-vorb"><em class="pl"><i></i><i></i><i></i><i></i><i></i></em><b class="sw s1"></b><b class="sw s2"></b><u></u></span><span class="ob-vtxt"><b></b><small></small></span><span class="ob-veq"><i></i><i></i><i></i></span>' +
        '<svg class="ob-vchk" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M5 12.5 10 17.5 19 7"/></svg>';
      r.querySelector('.ob-vtxt b').textContent = v.name;
      r.querySelector('small').textContent = vdesc(v);
      list.append(r);
    });
    orbs = [...list.querySelectorAll('.ob-vorb')].map(mkOrb);
    paintSelection(false);
  }
  const previewEvt = playing => btn.dispatchEvent(new CustomEvent('orbitx:conversation-preview', { bubbles: true, detail: { playing } }));
  function stopPreview() {
    const was = !!preview;
    clearTimeout(sampleTimer);
    sampleTimer = 0; sampleUntil = 0;
    if (preview) { try { preview.pause(); } catch (_) {} preview = null; }
    list.querySelectorAll('.playing').forEach(e => e.classList.remove('playing'));
    if (was) previewEvt(false);
  }
  /* A sample plays the real audio when the engine gave a URL; without one it is a short visual sample (halos speak, bars dance). */
  function playSample(v, row) {
    stopPreview();
    if (row) row.classList.add('playing');
    if (v.preview) {
      const a = new Audio(v.preview);
      preview = a;
      sampleUntil = Infinity;
      previewEvt(true);
      const end = () => { if (preview === a) stopPreview(); };
      a.addEventListener('ended', end); a.addEventListener('error', end);
      const p = a.play();
      if (p && p.catch) p.catch(end);
    } else {
      sampleUntil = performance.now() + 1800;
      sampleTimer = setTimeout(stopPreview, 1800);
    }
    run();
  }
  function pickVoice(id, user) {
    const v = voices.find(x => x.id === id);
    if (!v) return false;
    const changed = id !== voiceId, oi = voices.findIndex(x => x.id === voiceId), ni = voices.indexOf(v);
    voiceId = id;
    if (user) { try { localStorage.setItem(VKEY, id); } catch (_) {} }
    paintSelection(true);
    paintChip(true, ni < oi ? 'down' : 'up');
    if (changed) {
      if (active) { if (sheetOpen) { kick = .18; run(); buzz(8); } else bloom(); }
      btn.dispatchEvent(new CustomEvent('orbitx:conversation-voice', { bubbles: true, detail: { id, voice: v, user: !!user, changed } }));
    }
    return true;
  }
  function setVoices(listIn) {
    voices = (Array.isArray(listIn) ? listIn : []).filter(v => v && v.id != null && v.name).map(v => ({
      id: String(v.id), name: String(v.name), desc: String(v.desc || ''), descEn: String(v.descEn || ''), preview: v.preview ? String(v.preview) : ''
    }));
    if (!voices.some(v => v.id === voiceId)) {
      voiceId = voices[0]?.id || '';
      try {
        if (voiceId) localStorage.setItem(VKEY, voiceId);
        else localStorage.removeItem(VKEY);
      } catch (_) {}
    }
    if (voices.length && voicesState === 'loading') voicesState = 'ready';
    stopPreview(); renderVoices(); paintChip(false);
  }
  function setVoicesState(st) {
    voicesState = st === 'error' || st === 'ready' ? st : 'loading';
    renderVoices();
  }
  const cancelSheetMotion = () => {
    [sheet, bd].forEach(node => {
      if (!node || typeof node.getAnimations !== 'function') return;
      node.getAnimations().forEach(animation => { try { animation.cancel(); } catch (_) {} });
    });
  };
  function openSheet() {
    if (!active || sheetOpen) return;
    sheetOpen = true;
    heroShow();
    const tok = ++closeTok;
    cancelSheetMotion();
    wrap.hidden = false;
    wrap.classList.add('open');
    renderVoices();
    chip.classList.remove('show');
    sheet.style.translate = '';
    bd.style.opacity = '';
    if (!still() && sheet.animate) {
      try {
        sheet.animate([{ translate: '0 105%' }, { translate: '0 0' }], { duration: 560, easing: EASE });
        bd.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: 'ease-out', fill: 'forwards' });
        [...list.querySelectorAll('.ob-vrow')].forEach((r, i) => r.animate([{ opacity: 0, translate: '0 16px' }, { opacity: 1, translate: '0 0' }], { duration: 480, delay: 120 + i * 45, easing: EASE, fill: 'both' }));
      } catch (_) { bd.style.opacity = 1; }
    } else bd.style.opacity = 1;
    placePill(false);
    buzz(6);
    const f = list.querySelector('.ob-vrow[aria-checked=true]') || list.querySelector('.ob-vrow,.ob-verr');
    setTimeout(() => {
      if (sheetOpen && tok === closeTok && f && f.isConnected && f.focus) f.focus({ preventScroll: true });
    }, 260);
  }
  function closeSheet(refocus) {
    if (!sheetOpen) return;
    sheetOpen = false;
    heroShow();
    stopPreview();
    const tok = ++closeTok;
    wrap.classList.remove('open');
    const done = () => {
      if (tok !== closeTok) return;
      cancelSheetMotion();
      wrap.hidden = true;
      bd.style.opacity = '';
      sheet.style.translate = '';
    };
    if (active) chip.classList.add('show');
    if (still() || !sheet.animate) done();
    else {
      try {
        const from = drag ? drag.y : 0;
        const closing = sheet.animate([{ translate: '0 ' + from + 'px' }, { translate: '0 105%' }], { duration: 340, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
        bd.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
        closing.finished.then(done, done);
      } catch (_) { done(); }
    }
    drag = null;
    if (refocus && chip.focus) chip.focus({ preventScroll: true });
  }
  /* tap the voice pill (or swipe the orb) to switch; the round button opens the full list */
  const stepVoice = d => {
    if (voicesState !== 'ready' || voices.length < 2) { openSheet(); return; }
    const i = voices.findIndex(x => x.id === voiceId);
    stopPreview();
    pickVoice(voices[(i + d + voices.length) % voices.length].id, true);
  };
  chip.addEventListener('click', () => { if (held) { held = false; return; } stepVoice(1); });
  /* holding the pill opens the full voice list */
  let hold = 0, held = false;
  const unhold = () => clearTimeout(hold);
  chip.addEventListener('pointerdown', () => { held = false; unhold(); hold = setTimeout(() => { held = true; buzz(12); openSheet(); }, 450); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => chip.addEventListener(t, unhold));
  chip.addEventListener('contextmenu', e => e.preventDefault());
  bd.addEventListener('click', () => closeSheet(true));
  list.addEventListener('click', e => {
    const r = e.target.closest && e.target.closest('.ob-vrow');
    if (!r) return;
    const v = voices.find(x => x.id === r.dataset.id);
    if (!v) return;
    pickVoice(v.id, true);
    playSample(v, r);
  });
  list.addEventListener('keydown', e => {
    const rows = [...list.querySelectorAll('.ob-vrow')], i = rows.indexOf(document.activeElement);
    if (i < 0) return;
    const n = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : -1;
    if (n < 0) return;
    e.preventDefault();
    rows[(n + rows.length) % rows.length].focus();
  });
  /* Drag the handle / title down to dismiss, like a native sheet. */
  const dragZone = e => e.target.closest && e.target.closest('.ob-vgrab,.ob-vhead');
  sheet.addEventListener('pointerdown', e => {
    if (!dragZone(e)) return;
    drag = { id: e.pointerId, y0: e.clientY, y: 0, v: 0, ly: e.clientY, lt: performance.now() };
    try { sheet.setPointerCapture(e.pointerId); } catch (_) {}
  });
  sheet.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y0, now = performance.now();
    drag.y = dy > 0 ? dy : dy / 5;
    drag.v = (e.clientY - drag.ly) / Math.max(1, now - drag.lt); drag.ly = e.clientY; drag.lt = now;
    sheet.style.translate = '0 ' + drag.y + 'px';
    bd.style.opacity = String(clamp(1 - drag.y / 420, .25, 1));
  });
  const dragEnd = e => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag;
    if (d.y > 90 || d.v > .6) { closeSheet(true); return; }
    drag = null;
    try { sheet.animate([{ translate: '0 ' + d.y + 'px' }, { translate: '0 0' }], { duration: 420, easing: 'cubic-bezier(.34,1.4,.5,1)' }); } catch (_) {}
    sheet.style.translate = ''; bd.style.opacity = 1;
  };
  sheet.addEventListener('pointerup', dragEnd);
  sheet.addEventListener('pointercancel', dragEnd);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetOpen) { e.preventDefault(); closeSheet(true); } });
  new MutationObserver(() => { paintChip(false); paintSpk(); if (sheetOpen) renderVoices(); else paintSheetText(); }).observe(root, { attributes: true, attributeFilter: ['lang'] });
  paintSheetText();
  paintSpk();
  function setSpeaker(on) {
    on = !!on;
    if (on === spkOn) return spkOn;
    spkOn = on;
    paintSpk();
    btn.dispatchEvent(new CustomEvent('orbitx:conversation-speaker', { bubbles: true, detail: { on } }));
    return spkOn;
  }

  /* touch ripple from the finger, plus a small icon bounce on toggles */
  const ripple = e => {
    const b = e.target.closest && e.target.closest('.ob-db,.ob-vchip,.ob-vrow');
    if (!b || still() || !b.animate) return;
    const r = b.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const R = Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y)) * 1.5;
    const box = el('span', 'ob-rp'), dot = el('b');
    dot.style.cssText = 'left:' + (x - R) + 'px;top:' + (y - R) + 'px;width:' + 2 * R + 'px;height:' + 2 * R + 'px';
    box.append(dot); b.append(box);
    dot.animate([{ scale: .12, opacity: .3 }, { scale: 1, opacity: 0 }], { duration: 620, easing: 'cubic-bezier(.2,.7,.2,1)' }).finished.then(() => box.remove(), () => box.remove());
  };
  [dock, chip, list].forEach(n => n.addEventListener('pointerdown', ripple));
  [dSpk, dMic].forEach(b => b.addEventListener('click', () => {
    const i = b.querySelector(':scope>svg');
    if (i && !still() && i.animate) i.animate([{ scale: .5, rotate: '-18deg' }, { scale: 1.18, rotate: '7deg', offset: .55 }, { scale: 1, rotate: '0deg' }], { duration: 480, easing: 'ease-out' });
  }));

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
    setState(st) { engineState = ['listening', 'thinking', 'speaking'].includes(st) ? st : ''; run(); },
    setOutputLevel(x) { outExt = clamp(+x || 0, 0, 1); outAt = performance.now(); },
    setSpeaker,
    isSpeakerOn: () => spkOn,
    setVoices,
    setVoicesState,
    getVoice: () => voiceId,
    setVoice: id => pickVoice(String(id), true),
    openSettings: openSheet,
    closeSettings: () => closeSheet(true),
    isMuted: () => muted,
    mute: () => setMuted(true),
    unmute: () => setMuted(false),
    toggleMute: () => setMuted(!muted),
    setMuted,
    setLevel(x) { external = clamp(+x || 0, 0, 1); extAt = performance.now(); }
  };
})();
