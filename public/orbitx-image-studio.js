/* ORBIT X image studio: shows generated images in the bot chat and keeps them.
 * The card is a SIBLING placed before the bot message, never a child of it, so the
 * message formatter/streamer (which rewrites the message) cannot remove it.
 * The image is stored in IndexedDB; chat history keeps only a small marker. */
(() => {
  'use strict';
  const panel = document.getElementById('botPanel');
  const log = panel && panel.querySelector('.obot-log');
  if (!log || window.OrbitImages) return;

  const MARK = /\s*⟦oximg:([a-z0-9]{6,32})⟧/;
  const MARK_ALL = /\s*⟦oximg:[a-z0-9]{6,32}⟧/g;
  const DB = 'orbitx-images', STORE = 'images', MAX_STORED = 60;
  const memory = new Map();
  const fa = () => document.documentElement.lang !== 'en';
  const t = (a, b) => (fa() ? a : b);
  const strip = value => String(value == null ? '' : value).replace(MARK_ALL, '');

  /* ---------- storage ---------- */
  let dbPromise = null;
  const openDb = () => dbPromise || (dbPromise = new Promise(resolve => {
    try {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => resolve(null);
    } catch (_) { resolve(null); }
  }));

  async function put(record) {
    memory.set(record.id, record);
    const db = await openDb();
    if (!db) return;
    try {
      const tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE);
      store.put(record);
      const all = store.getAll();
      all.onsuccess = () => all.result.sort((a, b) => b.at - a.at).slice(MAX_STORED).forEach(old => store.delete(old.id));
    } catch (error) { console.warn('[ORBIT X] image could not be saved on this device:', error?.name); }
  }

  async function get(id) {
    if (memory.has(id)) return memory.get(id);
    const db = await openDb();
    if (!db) return null;
    return new Promise(resolve => {
      try {
        const request = db.transaction(STORE).objectStore(STORE).get(id);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  }

  function toBlob(dataUrl) {
    const [head, body] = String(dataUrl).split(',');
    const binary = atob(body), bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: head.slice(5).split(';')[0] });
  }

  /* ---------- styles ---------- */
  const style = document.createElement('style');
  style.textContent = `
.oxim{flex:none;width:min(88%,420px);margin:4px 0 8px;border-radius:20px;overflow:hidden;position:relative;background:rgba(127,127,127,.1);border:1px solid rgba(127,127,127,.2);animation:oxim-in .45s cubic-bezier(.22,1,.36,1) both}
.oxim-stage{position:relative;width:100%;aspect-ratio:1/1;background:#090c1c}
.oxim-dust{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;transition:opacity .6s ease}
.oxim-status{position:absolute;inset-inline:0;bottom:0;padding:26px 14px 14px;text-align:center;font-size:13px;color:#e8e6ff;background:linear-gradient(transparent,rgba(9,12,28,.82));animation:oxim-breathe 2.4s ease-in-out infinite}
.obot-dots.oxim-hosted{display:none!important}
.oxim-view{position:relative;overflow:hidden;background:#090c1c}
.oxim-view.reveal::after{content:'';position:absolute;inset:0;pointer-events:none;background:linear-gradient(115deg,transparent 35%,rgba(255,255,255,.42) 50%,transparent 65%);transform:translateX(-110%);animation:oxim-sweep 1.1s .15s ease-out forwards}
@keyframes oxim-sweep{to{transform:translateX(110%)}}
@keyframes oxim-breathe{50%{opacity:.6}}
.oxim-view{display:block;width:100%;padding:0;margin:0;border:0;background:none;cursor:zoom-in}
.oxim-view img{display:block;width:100%;height:auto;opacity:0;transition:opacity .35s ease}
.oxim-view img.on{opacity:1}
.oxim-bar{display:flex;gap:6px;justify-content:flex-end;padding:8px;direction:ltr}
.oxim-btn{width:40px;height:40px;display:grid;place-items:center;border:0;border-radius:12px;background:rgba(127,127,127,.14);color:inherit;cursor:pointer}
.oxim-btn:active{transform:scale(.92)}
.oxim-btn svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.oxim-missing{padding:22px 16px;text-align:center;font-size:13px;opacity:.75}
.oxim-zoom{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.93);display:grid;place-items:center;padding:16px;animation:oxim-fade .2s ease both}
.oxim-zoom img{max-width:100%;max-height:100%;border-radius:12px}
@keyframes oxim-in{from{opacity:0;transform:translateY(10px) scale(.97)}}
@keyframes oxim-fade{from{opacity:0}}
html.orbitx-reduce-motion .oxim,html.orbitx-reduce-motion .oxim-zoom{animation:none}
@media (prefers-reduced-motion:reduce){.oxim,.oxim-zoom,.oxim-status{animation:none}.oxim-view.reveal::after{display:none}}`;
  document.head.append(style);

  /* ---------- powder particles ---------- */
  const calm = () => document.documentElement.classList.contains('orbitx-reduce-motion') ||
    matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DUST = [[124,108,255],[64,196,255],[72,232,196],[255,184,92],[255,112,176]];
  const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  const ease = p => (p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

  /* Grains orbit a glowing core while the server works; assemble() then flies each grain
   * to its own cell of the finished picture. */
  function createPowder(cssSize, ratio) {
    const canvas = document.createElement('canvas');
    canvas.className = 'oxim-dust';
    canvas.setAttribute('aria-hidden', 'true');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.max(160, Math.round(cssSize * dpr)), H = Math.max(160, Math.round(W / (ratio || 1)));
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { canvas, assemble: () => Promise.resolve(), stop() {} };

    const cols = (navigator.hardwareConcurrency || 4) <= 4 ? 56 : 72;
    const rows = Math.max(24, Math.round(cols * H / W)), count = cols * rows;
    const cw = W / cols, ch = H / rows, R = Math.min(W, H);
    const grains = new Array(count);
    for (let i = 0; i < count; i++) {
      const ring = i % 3, spread = Math.pow(Math.random(), 1.6) * (Math.random() < .5 ? -1 : 1);
      const color = DUST[(ring * 2 + (Math.random() * 1.6 | 0)) % DUST.length];
      grains[i] = {
        ring,
        angle: Math.random() * Math.PI * 2,
        radius: R * (.17 + ring * .1 + spread * .09),
        speed: (.55 - ring * .12) * (.7 + Math.random() * .6),
        wobble: Math.random() * Math.PI * 2,
        size: (Math.random() < .06 ? 2.6 : .7 + Math.random() * 1.1) * dpr,
        r: color[0], g: color[1], b: color[2],
        css: 'rgba(' + color.join(',') + ',.62)',
        x: Math.random() * W, y: Math.random() * H
      };
    }

    let frame = 0, last = performance.now(), clock = 0, target = null, done = null, dead = false, shown = false;

    function orbit(grain, dt) {
      grain.angle += grain.speed * dt;
      const tilt = -.5 + grain.ring * .52 + Math.sin(clock * .25) * .18;
      const radius = grain.radius * (1 + .06 * Math.sin(clock * 1.7 + grain.wobble));
      const ex = Math.cos(grain.angle) * radius * 1.25, ey = Math.sin(grain.angle) * radius * .52;
      const x = W / 2 + ex * Math.cos(tilt) - ey * Math.sin(tilt) + Math.sin(clock * 2.1 + grain.wobble * 3) * 2.5 * dpr;
      const y = H / 2 + ex * Math.sin(tilt) + ey * Math.cos(tilt) + Math.cos(clock * 1.8 + grain.wobble * 2) * 2.5 * dpr;
      const pull = 1 - Math.pow(.06, dt);
      grain.x += (x - grain.x) * pull; grain.y += (y - grain.y) * pull;
    }

    function draw(now) {
      if (dead) return;
      /* Stop for good once the card has left the page (chat switched or cleared). */
      if (canvas.isConnected) shown = true; else if (shown) { stop(); return; }
      frame = requestAnimationFrame(draw);
      const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now; clock += dt;
      const t01 = target ? (now - target.start) / 1000 : 0;

      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(9,12,28,' + (target ? .34 + .66 * clamp01((t01 - 1.5) / .8) : .3) + ')';
      ctx.fillRect(0, 0, W, H);

      const coreAlpha = target ? 1 - clamp01(t01 / .9) : 1;
      if (coreAlpha > 0) {
        const pulse = R * (.2 + .035 * Math.sin(clock * 2.4));
        const core = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, pulse);
        core.addColorStop(0, 'rgba(190,180,255,' + .2 * coreAlpha + ')');
        core.addColorStop(1, 'rgba(90,80,220,0)');
        ctx.fillStyle = core;
        ctx.fillRect(W / 2 - pulse, H / 2 - pulse, pulse * 2, pulse * 2);
      }

      let finished = true;
      ctx.globalCompositeOperation = target && t01 > .3 ? 'source-over' : 'lighter';
      for (let i = 0; i < count; i++) {
        const grain = grains[i];
        if (!target) {
          orbit(grain, dt);
          ctx.fillStyle = grain.css;
          ctx.fillRect(grain.x, grain.y, grain.size, grain.size);
          continue;
        }
        const p = clamp01((t01 - grain.delay) / grain.duration);
        if (p < 1) finished = false;
        if (p === 0) {
          orbit(grain, dt);
          grain.fromX = grain.x; grain.fromY = grain.y;
          ctx.fillStyle = grain.css;
          ctx.fillRect(grain.x, grain.y, grain.size, grain.size);
          continue;
        }
        const e = ease(p), arc = Math.sin(p * Math.PI) * grain.bend;
        const dx = grain.tx - grain.fromX, dy = grain.ty - grain.fromY;
        grain.x = grain.fromX + dx * e - dy * arc;
        grain.y = grain.fromY + dy * e + dx * arc;
        const mix = clamp01((p - .25) / .65);
        const w = grain.size + (cw + 1 - grain.size) * e * e, h = grain.size + (ch + 1 - grain.size) * e * e;
        ctx.fillStyle = 'rgba(' + (grain.r + (grain.tr - grain.r) * mix | 0) + ',' + (grain.g + (grain.tg - grain.g) * mix | 0) + ',' +
          (grain.b + (grain.tb - grain.b) * mix | 0) + ',' + (.62 + .38 * mix) + ')';
        ctx.fillRect(grain.x, grain.y, w, h);
      }

      if (target && finished && t01 > 2.3 && done) {
        const resolve = done; done = null;
        cancelAnimationFrame(frame);
        resolve();
      }
    }

    function assemble(source) {
      if (dead) return Promise.resolve();
      let data;
      try {
        const sample = document.createElement('canvas');
        sample.width = cols; sample.height = rows;
        const sc = sample.getContext('2d', { willReadFrequently: true });
        sc.drawImage(source, 0, 0, cols, rows);
        data = sc.getImageData(0, 0, cols, rows).data;
      } catch (_) { return Promise.resolve(); }
      /* Grains are handed to cells in random order, so every ring feeds the whole picture. */
      const order = Array.from({ length: count }, (_, i) => i);
      for (let i = count - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [order[i], order[j]] = [order[j], order[i]]; }
      const reach = Math.hypot(cols, rows) / 2;
      for (let cell = 0; cell < count; cell++) {
        const grain = grains[order[cell]], col = cell % cols, row = cell / cols | 0;
        grain.tx = col * cw; grain.ty = row * ch;
        grain.tr = data[cell * 4]; grain.tg = data[cell * 4 + 1]; grain.tb = data[cell * 4 + 2];
        grain.fromX = grain.x; grain.fromY = grain.y;
        /* The picture grows from the centre outwards. */
        grain.delay = Math.hypot(col - cols / 2, row - rows / 2) / reach * .75 + Math.random() * .3;
        grain.duration = .85 + Math.random() * .45;
        grain.bend = (Math.random() - .35) * .55;
      }
      return new Promise(resolve => {
        done = resolve;
        target = { start: performance.now() };
        /* A hidden tab pauses animation frames; never keep the picture waiting for them. */
        setTimeout(() => { if (done) { done = null; resolve(); } }, 4500);
      });
    }

    function stop() {
      dead = true;
      cancelAnimationFrame(frame);
      if (done) { const resolve = done; done = null; resolve(); }
    }

    frame = requestAnimationFrame(draw);
    return { canvas, assemble, stop };
  }

  /* ---------- waiting card ---------- */
  let pending = null;
  const PHRASES = () => [
    t('در حال ساخت تصویر…', 'Creating your image…'),
    t('ذرات رنگ جمع می‌شوند…', 'Gathering colour dust…'),
    t('شکل‌ها کم‌کم پیدا می‌شوند…', 'Shapes are forming…'),
    t('کمی دیگر صبر کن…', 'Just a moment longer…')
  ];

  function dropPending(card) {
    if (!card) return;
    clearInterval(card._ticker);
    card._powder?.stop();
    card._owner?.classList.remove('oxim-hosted');
    card._owner = null;
    card.remove();
    if (pending === card) pending = null;
  }

  function showPending() {
    const dots = [...log.querySelectorAll('.obot-dots:not(.leaving)')].pop();
    if (!dots) return null;
    dropPending(pending);
    const stick = nearBottom();
    const card = document.createElement('div'), stage = document.createElement('div'), status = document.createElement('div');
    card.className = 'oxim oxim-making';
    stage.className = 'oxim-stage';
    status.className = 'oxim-status';
    status.setAttribute('role', 'status');
    const phrases = PHRASES();
    status.textContent = phrases[0];
    card._owner = dots;
    card.append(stage);
    dots.before(card);
    card.style.alignSelf = getComputedStyle(dots).alignSelf;
    if (!calm()) {
      card._powder = createPowder(stage.clientWidth || 320, 1);
      stage.append(card._powder.canvas);
    }
    stage.append(status);
    dots.classList.add('oxim-hosted');
    let step = 0;
    card._ticker = setInterval(() => {
      if (!card.isConnected) { clearInterval(card._ticker); return; }
      step = Math.min(step + 1, phrases.length - 1);
      status.textContent = phrases[step];
    }, 3500);
    pending = card;
    if (stick) log.scrollTop = log.scrollHeight;
    return card;
  }

  /* ---------- card ---------- */
  const ICONS = {
    save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0-5-5m5 5 5-5M5 20h14"/></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v6h14v-6"/></svg>'
  };
  const button = (icon, label, action) => {
    const node = document.createElement('button');
    node.type = 'button'; node.className = 'oxim-btn'; node.innerHTML = ICONS[icon];
    node.setAttribute('aria-label', label); node.title = label; node.onclick = action;
    return node;
  };

  function zoom(view, image, alt) {
    if (!view?.isConnected || !image?.isConnected || image.parentNode !== view) return;
    const parent = image.parentNode, placeholder = document.createComment('ORBIT X image preview source');
    parent.insertBefore(placeholder, image);
    const layer = document.createElement('div');
    layer.className = 'oxim-zoom';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-label', alt || t('پیش‌نمایش تصویر', 'Image preview'));
    layer.tabIndex = -1;
    layer.append(image);
    document.body.append(layer);
    layer.focus();
    let closed = false;
    const restore = () => {
      if (placeholder.parentNode) placeholder.parentNode.replaceChild(image, placeholder);
      else view.append(image);
      layer.remove();
    };
    const close = () => {
      if (closed) return;
      closed = true;
      window.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey, true);
      if (!calm() && layer.animate) {
        const fade = layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out' });
        fade.onfinish = restore;
      } else restore();
    };
    const onClick = event => {
      event.stopImmediatePropagation();
      event.preventDefault();
      close();
    };
    const onKey = event => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
      }
    };
    setTimeout(() => { if (layer.isConnected) window.addEventListener('click', onClick, true); }, 0);
    document.addEventListener('keydown', onKey, true);
  }

  const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 160;

  function fill(card, record, powder) {
    if (!card.isConnected) { powder?.stop(); return; }
    if (!record?.blob) {
      const note = document.createElement('div');
      note.className = 'oxim-missing';
      note.textContent = t('این تصویر دیگر روی این دستگاه ذخیره نیست.', 'This image is no longer stored on this device.');
      card.replaceChildren(note);
      return;
    }
    const url = URL.createObjectURL(record.blob);
    card._url = url;
    const extension = record.blob.type === 'image/png' ? 'png' : record.blob.type === 'image/webp' ? 'webp' : 'jpg';
    const name = 'ORBIT-X-' + record.id + '.' + extension;
    const alt = record.prompt || 'ORBIT X image';
    const view = document.createElement('button'), image = document.createElement('img');
    view.type = 'button'; view.className = 'oxim-view'; view.setAttribute('aria-label', t('بزرگ‌نمایی تصویر', 'Enlarge image'));
    image.alt = alt; image.decoding = 'async';
    if (record.width && record.height) { image.width = record.width; image.height = record.height; }
    const stick = nearBottom();
    image.onload = () => {
      if (!powder) { image.classList.add('on'); if (stick) log.scrollTop = log.scrollHeight; return; }
      powder.assemble(image).then(() => {
        image.classList.add('on');
        view.classList.add('reveal');
        powder.canvas.style.opacity = '0';
        setTimeout(() => { powder.stop(); powder.canvas.remove(); view.classList.remove('reveal'); }, 1400);
      });
    };
    image.onerror = () => { powder?.stop(); powder?.canvas.remove(); };
    image.src = url;
    view.append(image);
    if (powder) view.append(powder.canvas);
    view.onclick = () => zoom(view, image, alt);

    const bar = document.createElement('div');
    bar.className = 'oxim-bar';
    let file = null;
    try { file = new File([record.blob], name, { type: record.blob.type }); } catch (_) {}
    if (file && navigator.canShare?.({ files: [file] })) {
      bar.append(button('share', t('اشتراک‌گذاری', 'Share'), () => {
        navigator.share({ files: [file] }).catch(() => {});
      }));
    }
    bar.append(button('save', t('ذخیرهٔ تصویر', 'Save image'), () => {
      const link = document.createElement('a');
      link.href = url; link.download = name;
      document.body.append(link); link.click(); link.remove();
    }));
    card.replaceChildren(view, bar);

  }

  function mount(message, id, record, waiting) {
    if (message._oxim?.isConnected) return;
    let powder = null;
    let card = waiting;
    if (card) {
      /* The same card carries on, so the grains flow straight into the picture. */
      clearInterval(card._ticker);
      card._owner?.classList.remove('oxim-hosted');
      powder = card._powder || null;
      card._powder = null;
      card.classList.remove('oxim-making');
      if (pending === card) pending = null;
    } else {
      card = document.createElement('div');
      card.className = 'oxim';
    }
    card._owner = message;
    message._oxim = card;
    message.dataset.oxImg = id;
    message.before(card);
    card.style.alignSelf = getComputedStyle(message).alignSelf;
    if (record) fill(card, record, powder);
    else get(id).then(found => fill(card, found));
  }

  /* Restored messages (chat switch, reload, server history) carry only the marker. */
  function hydrate(message) {
    if (!message.classList.contains('bot') || !message.isConnected) return;
    const raw = message.dataset.src ?? message.textContent;
    const match = MARK.exec(raw || '');
    if (!match) {
      if (message.dataset.oxImg) mount(message, message.dataset.oxImg);
      return;
    }
    message.dataset.orbitRaw = raw;
    if (message.dataset.src != null) message.dataset.src = strip(raw);
    const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode());) {
      if (node.nodeValue.includes('⟦oximg:')) node.nodeValue = strip(node.nodeValue);
    }
    mount(message, match[1]);
  }

  function sweep() {
    log.querySelectorAll('.oxim').forEach(card => {
      const owner = card._owner;
      if (owner && owner.isConnected) {
        /* Hidden (not removed) while the message is animating away, so an undo keeps it. */
        const hidden = owner.classList.contains('obu-gone') || owner.classList.contains('ocx-leave');
        if (card.hidden !== hidden) card.hidden = hidden;
        return;
      }
      if (card.classList.contains('oxim-making')) { dropPending(card); return; }
      if (card._url) URL.revokeObjectURL(card._url);
      if (owner) owner._oxim = null;
      card.remove();
    });
    log.querySelectorAll('.obot-msg.bot').forEach(hydrate);
  }

  new MutationObserver(sweep).observe(log, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  sweep();

  /* Keep the marker out of what is sent to the AI as conversation history.
   * This script loads before the memory bridge, so the bridge's requests pass through here. */
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input?.url || '';
    if (url.startsWith('/api/chat') && typeof init?.body === 'string' && init.body.includes('⟦oximg:')) {
      try {
        const payload = JSON.parse(init.body);
        if (Array.isArray(payload.history)) {
          payload.history = payload.history.map(item => ({ ...item, content: strip(item.content) }));
          init = { ...init, body: JSON.stringify(payload) };
        }
      } catch (_) {}
    }
    if (url !== '/api/images/cloudflare') return nativeFetch(input, init);
    let card = null;
    try { card = showPending(); } catch (error) { console.warn('[ORBIT X] image animation unavailable:', error?.name); }
    /* Stop button or timeout: take the waiting card away at once. */
    init?.signal?.addEventListener('abort', () => dropPending(card), { once: true });
    return nativeFetch(input, init).then(
      response => { if (!response.ok) dropPending(card); return response; },
      error => { dropPending(card); throw error; }
    );
  };

  /* "یه عکس گربه بساز" should create an image even without choosing the Image mode. */
  const NOUN = '(?:عکس|تصویر|نقاشی|پوستر|لوگو)';
  const VERB = '(?:بساز|بکش|طراحی کن|تولید کن|درست کن)(?:ید|ی)?';
  const REQUEST = [
    new RegExp(NOUN + '[^.!?؟\\n]{0,120}?' + VERB + '(?![\\u0600-\\u06FF])'),
    new RegExp('^(?:لطفا|لطفاً)?\\s*' + VERB + '\\s+(?:برام |برای من )?(?:یک |یه )?' + NOUN),
    /^\s*(?:please\s+)?(?:generate|create|draw|make)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo|drawing|poster|logo)\b/i
  ];
  const NOT_REQUEST = /چطور|چگونه|آموزش|راهنما|نمودار|تابع|معادله|کد |برنامه|how (?:do|to|can)/i;

  function intent(prompt, extra) {
    const text = String(prompt || '').trim().replace(/ي/g, 'ی').replace(/ك/g, 'ک');
    if (!extra || !Array.isArray(extra.tools) || extra.tools.length || extra.attachments?.length) return;
    if (text.length > 2048 || NOT_REQUEST.test(text) || !REQUEST.some(pattern => pattern.test(text))) return;
    extra.tools.push('image');
  }

  /* Called right after a successful generation. */
  function attach(message, data, prompt) {
    const id = /^[a-z0-9]{6,32}$/.test(data.imageId || '') ? data.imageId
      : (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).replace(/[^a-z0-9]/g, '');
    let record;
    try {
      record = { id, blob: toBlob(data.image), prompt: String(prompt || '').slice(0, 300), width: data.width, height: data.height, at: Date.now() };
    } catch (error) {
      console.warn('[ORBIT X] generated image could not be decoded:', error?.name);
      return;
    }
    const caption = t('تصویر ساخته شد: ', 'Image created: ') + record.prompt;
    /* The caption is user text: show it literally, never as Markdown. */
    message.textContent = caption;
    message.dataset.fmt = '1';
    message.dataset.src = caption;
    message.dataset.orbitRaw = caption + ' ⟦oximg:' + id + '⟧';
    mount(message, id, record, pending?.isConnected ? pending : null);
    put(record);
    requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  }

  window.OrbitImages = { attach, intent, strip };
})();