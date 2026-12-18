/* ORBIT X conversation-mode button (appearance step).
 * A round voice-mode button in the bot composer, drawn like Claude's: a light circle with a five-bar
 * waveform glyph. While active, the bars come alive with the SAME sound-wave animation the speech-to-text
 * pill uses (palette, centre-weighted envelope, spring-damped bars, level history), scaled to the button.
 *
 * This step is UI only. The speech engine (Deepgram Flux) plugs in later through window.OrbitConversation:
 *   OrbitConversation.setLevel(0..1)   live microphone / voice level; without it a soft demo level plays
 *   OrbitConversation.start() / stop() / isActive()
 *   'orbitx:conversation' CustomEvent on the button, detail { active } */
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
html.orbitx-reduce-motion #botPanel .obot-compose .ob-conv,html.orbitx-reduce-motion #botPanel .obot-compose .ob-conv *{transition:none!important}
@media(prefers-reduced-motion:reduce){#botPanel .obot-compose .ob-conv,#botPanel .obot-compose .ob-conv *{transition:none!important}}`;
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
  btn.append(svg, cv);
  mic.insertAdjacentElement('beforebegin', btn);

  const label = () => {
    const l = active ? T('پایان حالت مکالمه', 'End conversation mode') : T('حالت مکالمه', 'Conversation mode');
    btn.setAttribute('aria-label', l);
    btn.title = l;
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
  let active = false, raf = 0, last = 0, t0 = 0, L = 0, intro = 0, lastHist = 0, hq = -1;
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
    if (!active && intro < .003 && L < .003) { raf = 0; ctx.clearRect(0, 0, cv.width, cv.height); return; }
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = 0; return; }
    if (!t0) t0 = now;
    const dt = Math.min(64, last ? now - last : 16.7), dtn = dt / 16.67;
    last = now;
    const calm = still(), t = calm ? 0 : (now - t0) / 1000;
    const live = now - extAt < 400;
    const raw = active ? (live ? external : demoLevel(t)) : 0;
    L += (raw - L) * (1 - Math.exp(-dt / (raw > L ? 38 : 150)));
    if (now - lastHist >= 46) { lastHist = now; hist.push(L); hist.shift(); }
    intro += ((active ? 1 : 0) - intro) * (1 - Math.exp(-dt / (active ? 300 : 160)));

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    const cy = SIZE / 2, mid = (N - 1) / 2, sig = .55 + .5 * L, flow = t * .07 + L * .04;
    for (let i = 0; i < N; i++) {
      const off = i - mid, ad = Math.abs(off), d = mid ? ad / mid : 0;
      const lag = Math.min(HN - 1, Math.round(ad * .8)), lh = hist[HN - 1 - lag];
      const env = Math.exp(-(d * d) / (2 * sig * sig));
      const m = calm ? .8 : .5 + .5 * Math.sin(t * 4.4 - ad * .72 + Math.sin(i * 1.3 + t * 1.6) * 1.1);
      const idle = calm ? 0 : (.5 + .5 * Math.sin(t * 2.3 - ad * .55)) * (1 - Math.min(1, L * 3)) * 1.7 * (1 - d * .4);
      let tg = DOT + (MAXH - DOT) * Math.min(1, lh * 1.12) * (.22 + .78 * env) * (.28 + .72 * m) + idle;
      /* Blend from the static glyph heights so the icon wakes up instead of jumping. */
      tg = GLYPH[i] + (tg - GLYPH[i]) * sm(clamp(intro * 1.5, 0, 1));
      if (h[i] === undefined) { h[i] = GLYPH[i]; v[i] = 0; }
      v[i] += (tg - h[i]) * .2 * dtn; v[i] *= Math.pow(.7, dtn); h[i] += v[i] * dtn;
      const hh = Math.max(0, h[i]);
      if (hh < .3) continue;
      const act = clamp((hh - DOT) / (MAXH * .55), 0, 1);
      const c = pal(i / (N - 1) * .8 + flow, L * .16 + act * .08);
      ctx.fillStyle = 'rgba(' + c + ',' + (.78 + .22 * act).toFixed(3) + ')';
      const bw = BW * (.9 + .25 * act), x = SIZE / 2 + off * S;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x - bw / 2, cy - hh / 2, bw, hh, bw / 2); else ctx.rect(x - bw / 2, cy - hh / 2, bw, hh);
      ctx.fill();
    }
    const q = Math.round(L * 40);
    if (q !== hq) { hq = q; btn.style.setProperty('--lv', (q / 40).toFixed(3)); }
  }
  const run = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };

  const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (_) {} };
  const pop = () => {
    if (still() || !btn.animate) return;
    try { btn.animate([{ scale: 1 }, { scale: .86, offset: .28 }, { scale: 1.07, offset: .62 }, { scale: 1 }], { duration: 520, easing: 'cubic-bezier(.34,1.4,.5,1)' }); } catch (_) {}
  };

  function set(on) {
    on = !!on;
    if (on === active) return active;
    active = on;
    if (on) { size(); h = []; v = []; hist.fill(0); L = 0; t0 = 0; }
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
    label(); pop(); buzz(on ? 9 : 6);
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

  window.OrbitConversation = {
    button: btn,
    isActive: () => active,
    start: () => set(true),
    stop: () => set(false),
    setLevel(x) { external = clamp(+x || 0, 0, 1); extAt = performance.now(); }
  };
})();
