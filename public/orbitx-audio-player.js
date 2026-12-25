/* ORBIT X — audio player for audio attachments (MP3, M4A, WAV, FLAC, OGG/OPUS, AAC, WebM).
 *
 *  • Chat card: orbit play button (the satellite is the playhead), real waveform with live bars,
 *    seek, volume, speed.
 *  • Composer tray: listen to a file before sending it.
 *  • "Orbit stage": full screen view with three live visualizers and all controls.
 *
 *  The existing .op-file element is upgraded in place, so the attachment fly-in animations keep
 *  their reference to it. Everything is local: no network requests, the bytes stay in the page. */
(() => {
  'use strict';
  const panel = document.getElementById('botPanel');
  if (!panel || window.OrbitAudio) return;
  const root = document.documentElement;

  const t = (fa, en) => (root.lang === 'en' ? en : fa);
  const still = () => root.classList.contains('orbitx-reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const AUDIO_EXT = /\.(mp3|mpga|mpeg|m4a|wav|flac|ogg|oga|opus|aac|webm)$/i;
  const isAudio = f => !!f && typeof f.data === 'string' && !/^video\//i.test(f.type || '') &&
    (/^audio\//i.test(f.type || '') || AUDIO_EXT.test(f.name || ''));
  const clock = s => {
    if (!Number.isFinite(s) || s < 0) s = 0;
    s = Math.floor(s);
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
    return h ? h + ':' + String(m).padStart(2, '0') + ':' + ss : m + ':' + ss;
  };
  const sizeText = n => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const extOf = name => (String(name).includes('.') ? String(name).split('.').pop() : 'audio').toUpperCase().slice(0, 4);

  /* "name.ext" stays in that order for Persian names too: the stem is isolated, the line is LTR. */
  const fileName = (node, name) => {
    const dot = name.lastIndexOf('.');
    node.dir = 'ltr';
    node.replaceChildren(el('bdi', '', dot > 0 ? name.slice(0, dot) : name), dot > 0 ? name.slice(dot) : '');
    return node;
  };

  /* ───────── remembered preferences ───────── */
  const PREF_KEY = 'orbitx.audio.prefs';
  const prefs = { volume: 0.85, muted: false, rate: 1, loop: false, viz: 'orbit' };
  try {
    const saved = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    if (Number.isFinite(saved.volume)) prefs.volume = clamp(saved.volume, 0, 1);
    if (typeof saved.muted === 'boolean') prefs.muted = saved.muted;
    if ([0.75, 1, 1.25, 1.5, 2].includes(saved.rate)) prefs.rate = saved.rate;
    if (['orbit', 'bars', 'wave'].includes(saved.viz)) prefs.viz = saved.viz;
  } catch (_) {}
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (_) {} };

  /* ───────── icons ───────── */
  const NS = 'http://www.w3.org/2000/svg';
  const PATHS = {
    play: 'M8 5.2v13.6L19 12z',
    pause: 'M7 5h3.4v14H7zM13.6 5H17v14h-3.4z',
    vol: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
    low: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6',
    mute: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
    expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
    down: 'M6 9l6 6 6-6',
    back: 'M11 8H7V4M7.3 8A7 7 0 1 1 5 13',
    fwd: 'M13 8h4V4M16.7 8A7 7 0 1 0 19 13',
    loop: 'M17 3l3 3-3 3M4 12v-2a4 4 0 0 1 4-4h12M7 21l-3-3 3-3M20 12v2a4 4 0 0 1-4 4H4',
    save: 'M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19.5h14',
    share: 'M12 15V4m0 0L8 8m4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5',
    again: 'M12 8.6v6.2M8.9 11.7h6.2M12 3.8a8 8 0 0 1 0 16H4.6l1.8-2.6A8 8 0 0 1 12 3.8z'
  };
  const SOLID = new Set(['play', 'pause']);
  const icon = name => {
    const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    s.setAttribute('class', SOLID.has(name) ? 'oxa-solid' : 'oxa-line');
    p.setAttribute('d', PATHS[name]); s.append(p);
    return s;
  };
  const setIcon = (button, name) => { if (button.dataset.icon !== name) { button.dataset.icon = name; button.replaceChildren(icon(name)); } };
  const btn = (cls, name, label) => {
    const b = el('button', cls); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label;
    if (name) setIcon(b, name);
    return b;
  };
  const volIcon = () => (prefs.muted || prefs.volume === 0 ? 'mute' : prefs.volume < 0.5 ? 'low' : 'vol');

  /* ───────── engine: one <audio> per file, one shared AudioContext, only one file plays ───────── */
  const tracks = new Set(), byFile = new WeakMap();
  let context = null, active = null, raf = 0;

  function bytesOf(data) {
    const comma = data.indexOf(','), head = data.slice(0, comma);
    const raw = head.includes('base64') ? atob(data.slice(comma + 1)) : decodeURIComponent(data.slice(comma + 1));
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  /* A stable placeholder shape, used until (or unless) the real waveform is decoded. */
  function fakePeaks(seed, n) {
    let h = 2166136261;
    for (const c of seed) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return Array.from({ length: n }, (_, i) => {
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return 0.18 + ((h >>> 0) % 1000) / 1000 * 0.45 * (0.55 + 0.45 * Math.sin(Math.PI * (i + 1) / (n + 1)));
    });
  }
  const PEAKS = 160;
  const resample = (peaks, n) => Array.from({ length: n }, (_, i) => {
    const a = Math.floor(i * peaks.length / n), b = Math.max(a + 1, Math.floor((i + 1) * peaks.length / n));
    let max = 0; for (let k = a; k < b; k++) max = Math.max(max, peaks[k]);
    return max;
  });

  function trackOf(file) {
    let track = byFile.get(file);
    if (track && !track.dead) return track;
    let bytes;
    try { bytes = bytesOf(file.data); } catch (_) { return null; }
    let mime = /^audio\//i.test(file.type || '') ? file.type : '';
    if (!mime) mime = (/^data:(audio\/[^;,]+)/i.exec(file.data) || [])[1] || 'audio/mpeg';
    const blob = new Blob([bytes], { type: mime }), url = URL.createObjectURL(blob), audio = new Audio();
    audio.preload = 'metadata'; audio.src = url;
    track = {
      file, blob, url, audio, views: new Set(), peaks: fakePeaks(file.name || 'audio', PEAKS), real: false,
      decodedDuration: 0, analyser: null, gain: null, freq: null, time: null, failed: false, dead: false
    };
    const sync = () => syncTrack(track);
    ['loadedmetadata', 'durationchange', 'timeupdate', 'ratechange', 'seeked'].forEach(e => audio.addEventListener(e, sync));
    audio.addEventListener('play', () => { active = track; sync(); loop(); session(track); });
    audio.addEventListener('pause', sync);
    audio.addEventListener('ended', () => { audio.currentTime = 0; sync(); });
    audio.addEventListener('error', () => { track.failed = true; sync(); });
    byFile.set(file, track); tracks.add(track);
    return track;
  }
  const durationOf = tr => (Number.isFinite(tr.audio.duration) && tr.audio.duration > 0 ? tr.audio.duration : tr.decodedDuration);
  const progressOf = tr => { const d = durationOf(tr); return d ? clamp(tr.audio.currentTime / d, 0, 1) : 0; };

  /* Real waveform. Decoding at 8 kHz keeps memory small on phones; one file at a time. */
  let decodeChain = Promise.resolve();
  function decode(track) {
    if (track.queued || track.dead) return;
    track.queued = true;
    decodeChain = decodeChain.then(async () => {
      const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!Offline || track.dead) return;
      const buffer = await new Offline(1, 1, 8000).decodeAudioData(await track.blob.arrayBuffer());
      const data = buffer.getChannelData(0), step = Math.max(1, Math.floor(data.length / PEAKS));
      const peaks = Array.from({ length: PEAKS }, (_, i) => {
        let sum = 0, n = 0;
        for (let k = i * step; k < Math.min(data.length, (i + 1) * step); k += 4) { sum += data[k] * data[k]; n++; }
        return n ? Math.sqrt(sum / n) : 0;
      });
      const max = Math.max(...peaks) || 1;
      track.peaks = peaks.map(v => Math.max(0.07, Math.pow(v / max, 0.85)));
      track.real = true; track.decodedDuration = buffer.duration;
      track.views.forEach(v => v.shape?.());
      syncTrack(track);
    }).catch(() => {});
  }

  /* Volume goes through a GainNode when possible: iOS ignores audio.volume. */
  function connect(track) {
    if (track.gain) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      if (!context) context = new Ctx();
      const source = context.createMediaElementSource(track.audio);
      const analyser = context.createAnalyser(), gain = context.createGain();
      analyser.fftSize = 512; analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser); analyser.connect(gain); gain.connect(context.destination);
      track.analyser = analyser; track.gain = gain;
      track.freq = new Uint8Array(analyser.frequencyBinCount);
      track.time = new Uint8Array(analyser.fftSize);
    } catch (_) { /* plain element playback still works */ }
  }
  function applySound(track) {
    const level = prefs.muted ? 0 : prefs.volume;
    if (track.gain) {
      track.audio.volume = 1;
      track.gain.gain.setTargetAtTime(level, context.currentTime, 0.02);
    } else track.audio.volume = level;
    track.audio.playbackRate = prefs.rate;
    track.audio.loop = prefs.loop;
  }
  const applyAll = () => { tracks.forEach(tr => { applySound(tr); syncTrack(tr); }); savePrefs(); };
  const setVolume = v => { prefs.volume = clamp(v, 0, 1); prefs.muted = prefs.volume === 0; applyAll(); };
  const toggleMute = () => { if (prefs.muted || !prefs.volume) { prefs.muted = false; if (!prefs.volume) prefs.volume = 0.6; } else prefs.muted = true; applyAll(); };
  const nextRate = () => { const r = [1, 1.25, 1.5, 2, 0.75]; prefs.rate = r[(r.indexOf(prefs.rate) + 1) % r.length]; applyAll(); };

  const pauseAll = except => tracks.forEach(tr => { if (tr !== except && !tr.audio.paused) tr.audio.pause(); });
  async function toggle(track) {
    if (!track) return;
    if (!track.audio.paused) return track.audio.pause();
    pauseAll(track);
    try { window.__oxStopSpeak?.(); } catch (_) {}
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}
    connect(track); applySound(track);
    try { if (context?.state !== 'running') await context?.resume(); } catch (_) {}
    try { await track.audio.play(); }
    catch (err) { if (err?.name === 'NotSupportedError') { track.failed = true; syncTrack(track); } }
  }
  const seek = (track, ratio) => {
    const d = durationOf(track); if (!d) return;
    track.audio.currentTime = clamp(ratio, 0, 0.999) * d; syncTrack(track);
  };
  const skip = (track, seconds) => { const d = durationOf(track); if (d) seek(track, (track.audio.currentTime + seconds) / d); };

  function session(track) {
    if (!navigator.mediaSession || !window.MediaMetadata) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: track.file.name, artist: 'ORBIT X' });
      const set = (a, fn) => { try { navigator.mediaSession.setActionHandler(a, fn); } catch (_) {} };
      set('play', () => toggle(active)); set('pause', () => active?.audio.pause());
      set('seekbackward', () => skip(active, -10)); set('seekforward', () => skip(active, 10));
    } catch (_) {}
  }

  function syncTrack(track) {
    track.views.forEach(v => v.sync?.());
  }
  function destroy(track) {
    track.dead = true; track.audio.pause(); track.audio.removeAttribute('src'); track.audio.load();
    URL.revokeObjectURL(track.url);
    try { track.gain?.disconnect(); track.analyser?.disconnect(); } catch (_) {}
    tracks.delete(track); byFile.delete(track.file);
    if (active === track) active = null;
  }

  /* One animation loop, alive only while something plays. */
  function loop() {
    if (raf) return;
    let last = performance.now();
    const step = now => {
      const track = active;
      if (!track || track.audio.paused) { raf = 0; track?.views.forEach(v => v.rest?.()); return; }
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (track.analyser) { track.analyser.getByteFrequencyData(track.freq); track.analyser.getByteTimeDomainData(track.time); }
      let bass = 0;
      if (track.freq) { for (let i = 1; i < 12; i++) bass += track.freq[i]; bass /= 11 * 255; }
      track.views.forEach(v => v.frame?.(bass, dt, now / 1000));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  /* ───────── shared controls ───────── */
  /* Waveform seek bar made of DOM bars (so cloned animation ghosts still look right). */
  function waveform(track, count) {
    const box = el('div', 'oxa-wave'), tip = el('span', 'oxa-tip');
    box.setAttribute('role', 'slider'); box.tabIndex = 0;
    box.setAttribute('aria-label', t('موقعیت پخش', 'Seek'));
    box.setAttribute('aria-valuemin', '0'); box.setAttribute('aria-valuemax', '100');
    const bars = Array.from({ length: count }, (_, i) => { const b = el('span', 'oxa-bar'); b.style.setProperty('--i', i); box.append(b); return b; });
    box.append(tip);
    let heights = [], head = -1;
    const shape = () => {
      heights = resample(track.peaks, count);
      bars.forEach((b, i) => { b.style.height = Math.max(8, heights[i] * 100) + '%'; });
      box.classList.toggle('real', track.real);
    };
    const paint = () => {
      const p = progressOf(track), next = Math.round(p * count);
      if (next !== head) { head = next; bars.forEach((b, i) => b.classList.toggle('on', i < next)); }
      box.style.setProperty('--p', (p * 100).toFixed(2) + '%');
      box.setAttribute('aria-valuenow', String(Math.round(p * 100)));
      box.setAttribute('aria-valuetext', clock(track.audio.currentTime) + ' / ' + clock(durationOf(track)));
    };
    const rest = () => bars.forEach(b => { b.style.transform = ''; });
    const bounce = () => {
      if (still() || !track.freq) return;
      const at = Math.round(progressOf(track) * count);
      bars.forEach((b, i) => {
        const near = Math.max(0, 1 - Math.abs(i - at) / 7);
        const energy = track.freq[2 + ((i * 7) % 60)] / 255;
        const k = 1 + near * energy * 0.9 + (i < at ? energy * 0.12 : 0);
        b.style.transform = 'scaleY(' + Math.min(k, 100 / Math.max(12, heights[i] * 100)).toFixed(3) + ')';
      });
    };
    const ratioAt = e => { const r = box.getBoundingClientRect(); return clamp((e.clientX - r.left) / (r.width || 1), 0, 1); };
    const hover = e => {
      const r = ratioAt(e);
      tip.textContent = clock(r * durationOf(track)); tip.style.left = clamp(r * 100, 6, 94) + '%';
    };
    let dragging = false;
    box.addEventListener('pointerdown', e => {
      e.stopPropagation(); if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragging = true; box.classList.add('drag');
      try { box.setPointerCapture(e.pointerId); } catch (_) {}
      hover(e); seek(track, ratioAt(e));
    });
    box.addEventListener('pointermove', e => { hover(e); if (dragging) seek(track, ratioAt(e)); });
    const stop = () => { dragging = false; box.classList.remove('drag'); };
    box.addEventListener('pointerup', stop); box.addEventListener('pointercancel', stop);
    box.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
    box.addEventListener('keydown', e => {
      const step = e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0;
      if (!step) return;
      e.preventDefault(); e.stopPropagation(); skip(track, step);
    });
    shape(); paint();
    return { node: box, shape, paint, bounce, rest };
  }

  function volumeControl() {
    const wrap = el('div', 'oxa-vol'), mute = btn('oxa-mini', volIcon(), t('بی‌صدا', 'Mute'));
    const range = el('input', 'oxa-range'), out = el('output');
    range.type = 'range'; range.min = '0'; range.max = '100'; range.step = '1';
    range.setAttribute('aria-label', t('بلندی صدا', 'Volume'));
    const meter = el('span', 'oxa-meter');
    for (let i = 0; i < 12; i++) { const s = el('span'); s.style.setProperty('--i', i); meter.append(s); }
    const slot = el('span', 'oxa-slot'); slot.append(meter, range);
    const sync = () => {
      const v = Math.round((prefs.muted ? 0 : prefs.volume) * 100);
      setIcon(mute, volIcon()); mute.setAttribute('aria-pressed', String(prefs.muted));
      if (range.value !== String(v)) range.value = String(v);
      out.textContent = v + '%';
      [...meter.children].forEach((s, i) => s.classList.toggle('on', i < Math.round(v / 100 * 12)));
    };
    mute.onclick = toggleMute;
    range.oninput = () => setVolume(Number(range.value) / 100);
    ['pointerdown', 'touchstart'].forEach(e => range.addEventListener(e, ev => ev.stopPropagation(), { passive: true }));
    wrap.append(mute, slot, out); sync();
    return { node: wrap, sync };
  }

  /* Play button with a progress ring; the dot orbiting on the ring is the playhead. */
  function orb(track) {
    const b = btn('oxa-orb', null, t('پخش', 'Play'));
    const halo = el('span', 'oxa-halo'), ring = el('span', 'oxa-ring'), sat = el('span', 'oxa-sat'), face = el('span', 'oxa-face');
    sat.append(el('span'));
    b.append(halo, ring, sat, face);
    b.onclick = e => { e.stopPropagation(); toggle(track); };
    let shown = '';
    const sync = () => {
      const playing = !track.audio.paused, name = playing ? 'pause' : 'play';
      if (shown !== name) {
        shown = name; face.replaceChildren(icon(name));
        const label = playing ? t('توقف', 'Pause') : t('پخش', 'Play');
        b.setAttribute('aria-label', label); b.title = label;
      }
      b.style.setProperty('--p', progressOf(track));
      b.classList.toggle('playing', playing);
    };
    return { node: b, sync, frame: bass => { if (!still()) b.style.setProperty('--beat', bass.toFixed(3)); }, rest: () => b.style.setProperty('--beat', '0') };
  }

  /* ───────── chat card ───────── */
  const watcher = 'IntersectionObserver' in window ? new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    watcher.unobserve(entry.target);
    if (entry.target._oxaTrack) decode(entry.target._oxaTrack);
  }), { rootMargin: '200px' }) : null;

  function upgradeSent(node, file) {
    const track = trackOf(file); if (!track) return false;
    /* The attachment viewer intercepts clicks on ".op-file", so the class is swapped. */
    node.classList.remove('op-file'); node.classList.add('oxa');
    node.onclick = null; node.onkeydown = null;
    node.removeAttribute('role'); node.removeAttribute('tabindex');
    node.setAttribute('aria-label', t('فایل صوتی ', 'Audio file ') + file.name);
    node.dir = 'ltr';

    const play = orb(track), wave = waveform(track, 44), vol = volumeControl();
    const top = el('div', 'oxa-top'), title = fileName(el('b', 'oxa-title'), file.name);
    const open = btn('oxa-mini', 'expand', t('نمای مداری', 'Open player'));
    top.append(title, open);
    const foot = el('div', 'oxa-foot'), time = el('span', 'oxa-time'), meta = el('small', 'oxa-meta');
    const rate = btn('oxa-chip', null, t('سرعت پخش', 'Playback speed'));
    const bVol = btn('oxa-mini', volIcon(), t('بلندی صدا', 'Volume'));
    foot.append(time, meta, rate, bVol);
    const drawer = el('div', 'oxa-drawer'), inner = el('div'); inner.append(vol.node); drawer.append(inner);
    const main = el('div', 'oxa-main'); main.append(top, wave.node, foot);
    const row = el('div', 'oxa-row'); row.append(play.node, main);
    node.replaceChildren(row, drawer);

    bVol.setAttribute('aria-expanded', 'false');
    bVol.onclick = () => { const on = node.classList.toggle('vol-open'); bVol.setAttribute('aria-expanded', String(on)); };
    rate.onclick = nextRate;
    open.onclick = () => stage(track, node);

    const view = {
      node,
      sync() {
        play.sync(); wave.paint(); vol.sync(); setIcon(bVol, volIcon());
        rate.textContent = prefs.rate + '×';
        const d = durationOf(track);
        time.textContent = clock(track.audio.currentTime) + ' / ' + (d ? clock(d) : '–:––');
        meta.textContent = track.failed ? t('قابل پخش نیست', 'Can’t play') : extOf(file.name) + ' · ' + sizeText(track.blob.size);
        node.classList.toggle('playing', !track.audio.paused);
        node.classList.toggle('failed', track.failed);
      },
      shape: wave.shape,
      frame(bass) { play.frame(bass); wave.bounce(); wave.paint(); play.sync(); },
      rest() { play.rest(); wave.rest(); }
    };
    track.views.add(view); view.sync();
    node._oxaTrack = track;
    if (watcher) watcher.observe(node); else decode(track);
    return true;
  }

  /* Composer tray: the file icon becomes a play button, so a file can be heard before sending. */
  function upgradeTray(node, file) {
    const tile = node.querySelector(':scope>i'); if (!tile) return false;
    const track = trackOf(file); if (!track) return false;
    node.classList.add('oxa-tray');
    const label = node.querySelector('b'); if (label) fileName(label, file.name);
    tile.setAttribute('role', 'button'); tile.tabIndex = 0;
    const eq = el('span', 'oxa-eq'); eq.append(el('span'), el('span'), el('span'), el('span'));
    const small = node.querySelector('small'), base = small ? small.textContent : '';
    const view = {
      node,
      sync() {
        const playing = !track.audio.paused;
        tile.setAttribute('aria-label', playing ? t('توقف', 'Pause') : t('پخش', 'Play'));
        tile.replaceChildren(icon(playing ? 'pause' : 'play'));
        node.classList.toggle('playing', playing);
        if (small) small.textContent = playing || track.audio.currentTime > 0 ? clock(track.audio.currentTime) + ' / ' + clock(durationOf(track)) : base;
        node.style.setProperty('--f', progressOf(track).toFixed(4));
      },
      frame() {
        node.style.setProperty('--f', progressOf(track).toFixed(4));
        if (still() || !track.freq) return;
        [...eq.children].forEach((s, i) => { s.style.transform = 'scaleY(' + (0.2 + track.freq[3 + i * 9] / 255).toFixed(2) + ')'; });
      }
    };
    node.append(eq);
    const press = e => { e.preventDefault(); e.stopPropagation(); toggle(track); };
    tile.onclick = press;
    tile.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') press(e); };
    node.onclick = e => { if (!e.target.closest('.op-x')) stage(track, node); };
    node.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === node) { e.preventDefault(); stage(track, node); } };
    track.views.add(view); view.sync();
    return true;
  }

  /* ───────── orbit stage (full screen) ───────── */
  let shade = null;
  function colors(node) {
    const cs = getComputedStyle(node);
    return { a: cs.getPropertyValue('--a').trim() || '#65eadb', b: cs.getPropertyValue('--b').trim() || '#8da8ff', text: cs.getPropertyValue('--text').trim() || '#f5f8ff' };
  }

  function painter(canvas, track) {
    const g = canvas.getContext('2d');
    let w = 0, h = 0, c = colors(canvas), spin = 0, level = 0;
    const smooth = new Float32Array(96), caps = new Float32Array(64), sparks = [];
    const resize = () => {
      const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      w = r.width; h = r.height; c = colors(canvas);
      canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr));
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(0, 0, 0);
    };
    /* Spectrum value 0..1 for slot i of n, weighted towards the musical range. */
    const spectrum = (i, n) => {
      if (!track.freq || track.audio.paused) return 0;
      const bin = 1 + Math.floor(Math.pow(i / n, 1.5) * 150);
      return track.freq[bin] / 255;
    };
    const grad = (x0, y0, x1, y1) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, c.a); gr.addColorStop(1, c.b); return gr; };

    function orbitMode(bass, dt, now) {
      const cx = w / 2, cy = h / 2, R = Math.max(20, Math.min(w, h) * 0.235), n = 96;
      const pulse = R * (1 + bass * 0.09);
      /* tilted orbit rings with moons */
      [[1.72, 0.36, -0.42, 0.55, c.a], [2.02, 0.44, 0.5, -0.33, c.b]].forEach(([rx, ry, tilt, speed, color]) => {
        g.save(); g.translate(cx, cy); g.rotate(tilt);
        g.globalAlpha = 0.28; g.strokeStyle = color; g.lineWidth = 1;
        g.beginPath(); g.ellipse(0, 0, R * rx, R * ry, 0, 0, Math.PI * 2); g.stroke();
        const ang = spin * speed * 3;
        g.globalAlpha = 1; g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 14;
        g.beginPath(); g.arc(Math.cos(ang) * R * rx, Math.sin(ang) * R * ry, 3.5 + bass * 4, 0, Math.PI * 2); g.fill();
        g.restore();
      });
      /* radial spectrum, mirrored so the circle closes seamlessly */
      g.lineCap = 'round'; g.lineWidth = Math.max(2, R * 0.034);
      g.strokeStyle = grad(cx - R * 1.6, cy - R, cx + R * 1.6, cy + R);
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const m = i < n / 2 ? i : n - 1 - i;
        smooth[i] += (spectrum(m, n / 2) - smooth[i]) * 0.45;
        const idle = track.peaks[Math.floor(m / (n / 2) * (track.peaks.length - 1))] * 0.12;
        const len = R * 0.06 + R * 0.72 * Math.max(smooth[i], idle);
        const ang = -Math.PI / 2 + (i + 0.5) / n * Math.PI * 2;
        g.moveTo(cx + Math.cos(ang) * (pulse + 7), cy + Math.sin(ang) * (pulse + 7));
        g.lineTo(cx + Math.cos(ang) * (pulse + 7 + len), cy + Math.sin(ang) * (pulse + 7 + len));
      }
      g.stroke();
      /* planet */
      const planet = g.createRadialGradient(cx - R * 0.4, cy - R * 0.45, R * 0.05, cx, cy, pulse);
      planet.addColorStop(0, '#fff'); planet.addColorStop(0.18, c.a); planet.addColorStop(1, c.b);
      g.save(); g.shadowColor = c.a; g.shadowBlur = 24 + bass * 46;
      g.fillStyle = planet; g.beginPath(); g.arc(cx, cy, pulse, 0, Math.PI * 2); g.fill(); g.restore();
      /* rotating cloud bands */
      g.save(); g.beginPath(); g.arc(cx, cy, pulse, 0, Math.PI * 2); g.clip();
      g.translate(cx, cy); g.rotate(-0.35); g.globalAlpha = 0.16; g.fillStyle = '#fff';
      for (let k = 0; k < 5; k++) {
        const x = ((spin * 40 + k * pulse * 0.9) % (pulse * 4)) - pulse * 2;
        g.beginPath(); g.ellipse(x, -pulse * 0.7 + k * pulse * 0.34, pulse * 0.7, pulse * 0.07, 0, 0, Math.PI * 2); g.fill();
      }
      g.restore();
      /* sparks thrown out on strong beats */
      if (dt && bass > 0.55 && bass > level + 0.03 && sparks.length < 70) {
        for (let k = 0; k < 6; k++) {
          const ang = Math.random() * Math.PI * 2, v = 50 + Math.random() * 110;
          sparks.push({ x: cx + Math.cos(ang) * pulse, y: cy + Math.sin(ang) * pulse, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, life: 1 });
        }
      }
    }
    function barsMode() {
      const n = Math.max(24, Math.min(64, Math.floor(w / 11))), gap = 3, bw = (w - 40 - gap * (n - 1)) / n, base = h * 0.66;
      for (let i = 0; i < n; i++) {
        const v = Math.max(spectrum(i, n), track.peaks[Math.floor(i / n * track.peaks.length)] * 0.1);
        smooth[i] += (v - smooth[i]) * 0.4;
        const bh = Math.max(3, smooth[i] * h * 0.55), x = 20 + i * (bw + gap);
        caps[i] = Math.max(caps[i] - 0.006, smooth[i]);
        g.fillStyle = grad(0, base - h * 0.55, 0, base);
        round(x, base - bh, bw, bh, bw / 2);
        g.globalAlpha = 0.18; round(x, base + 6, bw, bh * 0.45, bw / 2);
        g.globalAlpha = 1; g.fillStyle = c.text; round(x, base - Math.max(3, caps[i] * h * 0.55) - 7, bw, 3, 1.5);
      }
    }
    function round(x, y, bw, bh, r) {
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, bw, bh, Math.min(r, bh / 2)); else g.rect(x, y, bw, bh);
      g.fill();
    }
    function waveMode(bass, dt, now) {
      const mid = h / 2, data = track.time && !track.audio.paused ? track.time : null;
      [[1, 1, c.a, 0], [0.7, 0.5, c.b, 1.7], [0.45, 0.28, c.a, 3.4]].forEach(([amp, alpha, color, phase]) => {
        g.beginPath();
        const points = 120;
        for (let i = 0; i <= points; i++) {
          const x = i / points * w, envelope = Math.sin(Math.PI * i / points);
          const s = data ? (data[Math.floor(i / points * (data.length - 1))] - 128) / 128 : 0;
          const drift = Math.sin(i * 0.11 + now * 2.2 + phase) * (6 + bass * 28);
          const y = mid + (s * h * 0.34 + drift) * envelope * amp;
          if (i) g.lineTo(x, y); else g.moveTo(x, y);
        }
        g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = 2.5; g.shadowColor = color; g.shadowBlur = 16; g.stroke();
      });
      g.globalAlpha = 1; g.shadowBlur = 0;
    }
    function draw(bass, dt, now) {
      if (!w || !h) return;
      spin += dt * (0.25 + bass * 1.2);
      g.clearRect(0, 0, w, h);
      ({ orbit: orbitMode, bars: barsMode, wave: waveMode })[prefs.viz](bass, dt, now);
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life -= dt * 1.1; s.x += s.vx * dt; s.y += s.vy * dt;
        if (s.life <= 0 || prefs.viz !== 'orbit') { sparks.splice(i, 1); continue; }
        g.globalAlpha = s.life; g.fillStyle = c.a; g.beginPath(); g.arc(s.x, s.y, 2.2 * s.life, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1; level = bass;
    }
    return { resize, draw };
  }

  function stage(track, origin) {
    if (shade) shade.close(true);
    const file = track.file, wrap = el('div', 'oxas'), box = el('div', 'oxas-box');
    wrap.dir = 'ltr'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', file.name);

    const head = el('div', 'oxas-head'), names = el('div', 'oxas-names'), title = fileName(el('b'), file.name), sub = el('small');
    names.append(title, sub);
    const bClose = btn('oxas-ic', 'down', t('بستن', 'Close')), bSave = btn('oxas-ic', 'save', t('ذخیره', 'Save'));
    head.append(bClose, names);
    let shareFile = null;
    try {
      const f = new File([track.blob], file.name, { type: track.blob.type });
      if (navigator.canShare?.({ files: [f] })) shareFile = f;
    } catch (_) {}
    if (shareFile) { const b = btn('oxas-ic', 'share', t('اشتراک', 'Share')); b.onclick = () => navigator.share({ files: [shareFile] }).catch(() => {}); head.append(b); }
    if (window.__oxReattach && origin?.closest?.('.op-sent')) {
      const b = btn('oxas-ic', 'again', t('پرسش دوباره دربارهٔ این صدا', 'Ask about this again'));
      b.onclick = () => { if (window.__oxReattach(file)) close(); };
      head.append(b);
    }
    head.append(bSave);

    const tabs = el('div', 'oxas-tabs'); tabs.setAttribute('role', 'tablist');
    const scene = el('div', 'oxas-scene'), canvas = el('canvas'); scene.append(canvas);
    const paint = painter(canvas, track);
    const modes = [['orbit', t('مدار', 'Orbit')], ['bars', t('ستون‌ها', 'Bars')], ['wave', t('موج', 'Wave')]];
    modes.forEach(([id, label]) => {
      const b = el('button', '', label); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(prefs.viz === id));
      b.onclick = () => {
        prefs.viz = id; savePrefs();
        [...tabs.children].forEach(x => x.setAttribute('aria-selected', String(x === b)));
        paint.draw(0, 0, performance.now() / 1000);
        if (!still() && canvas.animate) canvas.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'ease-out' });
      };
      tabs.append(b);
    });

    const wave = waveform(track, 72);
    const times = el('div', 'oxas-times'), now = el('span'), total = el('span'); times.append(now, total);
    const deck = el('div', 'oxas-deck');
    const bLoop = btn('oxas-ic', 'loop', t('تکرار', 'Repeat')), bBack = btn('oxas-ic oxas-skip', 'back', t('۱۰ ثانیه عقب', 'Back 10 seconds'));
    const play = orb(track);
    const bFwd = btn('oxas-ic oxas-skip', 'fwd', t('۱۰ ثانیه جلو', 'Forward 10 seconds')), bRate = btn('oxa-chip', null, t('سرعت پخش', 'Playback speed'));
    bBack.append(el('span', '', '10')); bFwd.append(el('span', '', '10'));
    deck.append(bLoop, bBack, play.node, bFwd, bRate);
    const vol = volumeControl();

    box.append(head, tabs, scene, wave.node, times, deck, vol.node);
    wrap.append(box);

    const view = {
      node: wrap,
      sync() {
        play.sync(); wave.paint(); vol.sync();
        const d = durationOf(track);
        now.textContent = clock(track.audio.currentTime); total.textContent = d ? clock(d) : '–:––';
        bRate.textContent = prefs.rate + '×';
        bLoop.setAttribute('aria-pressed', String(prefs.loop));
        sub.textContent = track.failed ? t('این مرورگر قالب را پخش نمی‌کند', 'Format not supported here') : extOf(file.name) + ' · ' + sizeText(track.blob.size);
      },
      shape() { wave.shape(); paint.draw(0, 0, 0); },
      frame(bass, dt, time) { play.frame(bass); wave.bounce(); view.sync(); if (!still()) paint.draw(bass, dt, time); },
      rest() {
        play.rest(); wave.rest();
        /* let the visualizer settle instead of freezing mid-beat */
        let n = 0; const settle = () => { if (!wrap.isConnected || !track.audio.paused || n++ > 30) return; paint.draw(0, 0.016, performance.now() / 1000); requestAnimationFrame(settle); };
        requestAnimationFrame(settle);
      }
    };
    track.views.add(view);

    const back = document.activeElement;
    let closing = false;
    function close(instant) {
      if (closing) return; closing = true;
      document.removeEventListener('keydown', onKey, true);
      removeEventListener('resize', onResize);
      sizer?.disconnect();
      const done = () => {
        track.views.delete(view); wrap.remove(); if (shade?.wrap === wrap) shade = null;
        if (!origin?.isConnected) track.audio.pause();
        back?.focus?.({ preventScroll: true });
      };
      wrap.style.pointerEvents = 'none';
      if (instant || still() || !box.animate) return done();
      box.animate([{ transform: box.style.transform || 'none', opacity: 1 }, { transform: 'translateY(60%)', opacity: 0 }], { duration: 300, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
      wrap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
      setTimeout(done, 310);
    }
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
      if (e.target.closest?.('input,.oxa-wave') && e.key.startsWith('Arrow')) return;
      if (e.key === ' ' && !e.target.closest?.('button')) { e.preventDefault(); toggle(track); }
      else if (e.key === 'ArrowRight') skip(track, 5);
      else if (e.key === 'ArrowLeft') skip(track, -5);
      else if (e.key === 'ArrowUp') { e.preventDefault(); setVolume(prefs.volume + 0.05); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setVolume((prefs.muted ? 0 : prefs.volume) - 0.05); }
      else if (e.key.toLowerCase() === 'm') toggleMute();
    };
    const onResize = () => paint.resize();
    bClose.onclick = () => close();
    wrap.onclick = e => { if (e.target === wrap) close(); };
    bSave.onclick = () => { const a = el('a'); a.href = track.url; a.download = file.name; document.body.append(a); a.click(); a.remove(); };
    bLoop.onclick = () => { prefs.loop = !prefs.loop; applyAll(); };
    bBack.onclick = () => skip(track, -10);
    bFwd.onclick = () => skip(track, 10);
    bRate.onclick = nextRate;
    scene.onclick = () => toggle(track);
    let y0 = null;
    head.addEventListener('pointerdown', e => { if (!e.target.closest('button')) { y0 = e.clientY; try { head.setPointerCapture(e.pointerId); } catch (_) {} } });
    head.addEventListener('pointermove', e => { if (y0 !== null) box.style.transform = 'translateY(' + Math.max(0, e.clientY - y0) + 'px)'; });
    const drop = e => { if (y0 === null) return; const dy = e.clientY - y0; y0 = null; if (dy > 90) close(); else box.style.transform = ''; };
    head.addEventListener('pointerup', drop); head.addEventListener('pointercancel', drop);

    /* theme variables are defined on the chat, the stage lives in <body> */
    const theme = getComputedStyle(panel);
    ['--a', '--b', '--bg', '--bg2', '--panel', '--key', '--line', '--text', '--muted'].forEach(v => { const val = theme.getPropertyValue(v).trim(); if (val) wrap.style.setProperty(v, val); });

    document.addEventListener('keydown', onKey, true);
    addEventListener('resize', onResize);
    document.body.append(wrap);
    shade = { wrap, close, track };
    document.activeElement?.blur?.();
    bClose.focus({ preventScroll: true });
    view.sync(); decode(track); paint.resize(); wave.shape();
    const sizer = window.ResizeObserver ? new ResizeObserver(onResize) : null; sizer?.observe(canvas);
    if (!still() && box.animate) {
      wrap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
      box.animate([{ transform: 'translateY(45%) scale(.96)' }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)' });
      [tabs, wave.node, times, deck, vol.node].forEach((n, i) => n.animate([{ opacity: 0, translate: '0 18px' }, { opacity: 1, translate: '0 0' }], { duration: 420, delay: 140 + i * 55, easing: 'cubic-bezier(.22,1.2,.36,1)', fill: 'backwards' }));
    }
  }

  /* ───────── styles ───────── */
  const style = el('style');
  style.id = 'orbitx-audio-player-css';
  style.textContent = `
.oxa,.oxas{--oa:var(--a,#65eadb);--ob:var(--b,#8da8ff)}
.oxa svg,.oxas svg,.oxa-tray>i svg{width:18px;height:18px;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.oxa svg.oxa-line,.oxas svg.oxa-line{fill:none;stroke:currentColor}
.oxa svg.oxa-solid,.oxas svg.oxa-solid{fill:currentColor;stroke:currentColor}
.oxa button,.oxas button{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.oxa :focus-visible,.oxas :focus-visible{outline:2px solid var(--oa);outline-offset:2px}

.oxa{position:relative;box-sizing:border-box;width:min(330px,80vw);max-width:100%;padding:12px;border-radius:var(--radius-card,20px);border:1px solid var(--line,#2a3a50);color:var(--text,#f5f8ff);
 background:radial-gradient(130% 110% at 0 0,color-mix(in srgb,var(--oa) 14%,transparent),transparent 60%),radial-gradient(110% 100% at 100% 100%,color-mix(in srgb,var(--ob) 13%,transparent),transparent 65%),var(--key,#1a283a);
 text-align:left;transition:border-color .3s,box-shadow .3s;cursor:default}
.oxa.playing{border-color:color-mix(in srgb,var(--oa) 55%,var(--line,#2a3a50));box-shadow:0 14px 34px -20px var(--oa)}
.oxa-row{display:flex;align-items:center;gap:11px}
.oxa-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px}
.oxa .oxa-top{display:flex;align-items:center;gap:6px;min-width:0}
.oxa b.oxa-title{flex:1;min-width:0;display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:12.5px}
.oxa-foot{display:flex;align-items:center;gap:6px;font-size:10.5px;font-variant-numeric:tabular-nums}
.oxa-time{white-space:nowrap;font-weight:700}
.oxa .oxa-meta{flex:1;min-width:0;display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--muted,#8fa1bb);opacity:1;font-size:10px}
.oxa.failed .oxa-meta{color:var(--bad,#ff8299)}

.oxa .oxa-orb,.oxas .oxa-orb{--p:0;--beat:0;position:relative;flex:none;width:58px;height:58px;padding:0;border:0;border-radius:50%;background:none;display:grid;place-items:center}
.oxa-halo{position:absolute;inset:3px;border-radius:50%;background:radial-gradient(circle,var(--oa),transparent 70%);opacity:0;scale:calc(1 + var(--beat) * .65);transition:opacity .3s}
.playing>.oxa-halo{opacity:calc(.18 + var(--beat) * .5)}
.oxa-ring{position:absolute;inset:0;border-radius:50%;background:conic-gradient(var(--oa) calc(var(--p) * 1turn),color-mix(in srgb,var(--text,#fff) 14%,transparent) 0);
 -webkit-mask:radial-gradient(farthest-side,#0000 calc(100% - 3px),#000 calc(100% - 2px));mask:radial-gradient(farthest-side,#0000 calc(100% - 3px),#000 calc(100% - 2px))}
.oxa-sat{position:absolute;inset:0;rotate:calc(var(--p) * 1turn);pointer-events:none}
.oxa-sat>span{position:absolute;left:calc(50% - 4px);top:-3px;width:8px;height:8px;border-radius:50%;background:var(--text,#fff);box-shadow:0 0 0 2px var(--oa),0 0 10px var(--oa)}
.oxa-face{position:relative;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;color:var(--bg,#080c14);background:linear-gradient(135deg,var(--oa),var(--ob));box-shadow:inset 0 1px 0 #ffffff66,0 6px 16px -8px var(--oa);transition:scale .18s cubic-bezier(.3,1.6,.5,1)}
.oxa-orb:active .oxa-face{scale:.88}

.oxa-wave{--p:0%;position:relative;display:flex;align-items:center;gap:2px;height:34px;cursor:pointer;touch-action:none;direction:ltr;border-radius:8px}
.oxa .oxa-bar,.oxas .oxa-bar{flex:1 1 0;min-width:1px;border-radius:99px;background:color-mix(in srgb,var(--text,#fff) 24%,transparent);transition:height .5s cubic-bezier(.3,1.4,.5,1) calc(var(--i) * 4ms),background-color .2s,transform .09s linear}
.oxa-wave .oxa-bar.on{background:color-mix(in srgb,var(--ob) calc(var(--i) * 2.2%),var(--oa))}
.oxa-wave::after{content:"";position:absolute;left:var(--p);top:2px;bottom:2px;width:2px;margin-left:-1px;border-radius:2px;background:var(--text,#fff);box-shadow:0 0 8px var(--oa);opacity:0;transition:opacity .2s;pointer-events:none}
.playing .oxa-wave::after,.oxa-wave:hover::after,.oxa-wave.drag::after,.oxas .oxa-wave::after{opacity:.9}
.oxa-tip{position:absolute;bottom:calc(100% + 4px);translate:-50% 0;padding:2px 7px;border-radius:7px;background:var(--text,#f5f8ff);color:var(--bg,#080c14);font-size:10px;font-weight:800;pointer-events:none;opacity:0;transition:opacity .15s;font-variant-numeric:tabular-nums}
.oxa-wave:hover .oxa-tip,.oxa-wave.drag .oxa-tip{opacity:1}

.oxa .oxa-mini,.oxas .oxa-mini{flex:none;width:28px;height:28px;padding:0;border:0;border-radius:9px;background:transparent;display:grid;place-items:center;transition:background .2s,scale .15s}
.oxa .oxa-mini svg{width:16px;height:16px}
.oxa .oxa-mini:hover,.oxas .oxa-mini:hover{background:color-mix(in srgb,var(--text,#fff) 12%,transparent)}
.oxa .oxa-mini:active{scale:.86}
.oxa .oxa-mini[aria-expanded=true]{color:var(--oa);background:color-mix(in srgb,var(--oa) 14%,transparent)}
.oxa .oxa-chip,.oxas .oxa-chip{flex:none;min-width:38px;height:24px;padding:0 7px;border-radius:99px;border:1px solid var(--line,#2a3a50);background:transparent;font-size:10.5px;font-weight:800;direction:ltr}

.oxa-drawer{display:grid;grid-template-rows:0fr;transition:grid-template-rows .36s cubic-bezier(.22,1,.36,1),opacity .25s;opacity:0}
.oxa-drawer>div{overflow:hidden;min-height:0;visibility:hidden;transition:visibility .36s}
.oxa.vol-open .oxa-drawer{grid-template-rows:1fr;opacity:1}
.oxa.vol-open .oxa-drawer>div{visibility:visible}
.oxa-drawer .oxa-vol{margin-top:9px;padding-top:8px;border-top:1px solid var(--line,#2a3a50)}
.oxa-vol{display:flex;align-items:center;gap:9px}
.oxa-vol output{flex:none;width:36px;text-align:right;font-size:10.5px;font-weight:800;font-variant-numeric:tabular-nums}
.oxa-slot{position:relative;flex:1;min-width:0;height:28px;display:flex;align-items:center}
.oxa-meter{position:absolute;inset:0;display:flex;align-items:flex-end;gap:3px;padding:2px 0;pointer-events:none}
.oxa-meter>span{flex:1;height:calc(18% + var(--i) * 7.4%);border-radius:3px;background:color-mix(in srgb,var(--text,#fff) 14%,transparent);transition:background-color .15s,scale .2s;transform-origin:bottom}
.oxa-meter>span.on{background:color-mix(in srgb,var(--ob) calc(var(--i) * 9%),var(--oa))}
.oxa-slot .oxa-range{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer;touch-action:none;direction:ltr}
.oxa-slot:focus-within{outline:2px solid var(--oa);outline-offset:3px;border-radius:4px}

.oxa-tray{position:relative}
.oxa-tray>i{cursor:pointer;position:relative;z-index:1}
.oxa-tray>i svg{fill:currentColor!important;stroke:currentColor}
.oxa-tray::after{content:"";position:absolute;left:16px;bottom:-1px;height:3px;border-radius:3px;width:calc((100% - 32px) * var(--f,0));background:linear-gradient(90deg,var(--a,#65eadb),var(--b,#8da8ff))}
.oxa-tray>span:not(.oxa-eq){flex:1}
.oxa-eq{display:flex;align-items:flex-end;gap:2px;height:18px;flex:none;opacity:0;width:0;transition:opacity .2s,width .25s}
.oxa-tray.playing .oxa-eq{opacity:1;width:18px}
.oxa-eq>span{width:3px;height:100%;border-radius:2px;background:var(--a,#65eadb);transform-origin:bottom;transform:scaleY(.3);transition:transform .08s linear}

.oxas{position:fixed;inset:0;z-index:100004;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--bg,#080c14) 76%,transparent);-webkit-backdrop-filter:blur(14px) saturate(1.3);backdrop-filter:blur(14px) saturate(1.3);color:var(--text,#f5f8ff);overscroll-behavior:contain}
.oxas-box{position:relative;box-sizing:border-box;display:flex;flex-direction:column;gap:10px;width:min(480px,100%);height:min(780px,100%);padding:calc(10px + env(safe-area-inset-top,0px)) 18px calc(16px + env(safe-area-inset-bottom,0px));overflow:hidden auto;
 background:radial-gradient(90% 55% at 50% 30%,color-mix(in srgb,var(--oa) 15%,transparent),transparent 70%),radial-gradient(1.5px 1.5px at 20% 30%,#ffffff80 50%,#0000 51%) 0 0/97px 113px,radial-gradient(1px 1px at 70% 60%,#ffffff66 50%,#0000 51%) 0 0/71px 89px,var(--bg2,#0e1522)}
@media(min-width:560px){.oxas-box{border-radius:28px;border:1px solid var(--line,#2a3a50);height:min(780px,94%);box-shadow:0 30px 80px -20px #000}}
.oxas-head{flex:none;display:flex;align-items:center;gap:4px;touch-action:none}
.oxas-names{flex:1;min-width:0;text-align:center}
.oxas-names b,.oxas-names small{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.oxas-names small{unicode-bidi:plaintext}
.oxas-names b{font-size:14px}.oxas-names small{font-size:11px;color:var(--muted,#8fa1bb)}
.oxas .oxas-ic{position:relative;flex:none;width:40px;height:40px;padding:0;border:0;border-radius:50%;background:color-mix(in srgb,var(--text,#fff) 7%,transparent);display:grid;place-items:center;transition:background .2s,scale .18s cubic-bezier(.3,1.6,.5,1),color .2s}
.oxas .oxas-ic:hover{background:color-mix(in srgb,var(--text,#fff) 14%,transparent)}
.oxas .oxas-ic:active{scale:.86}
.oxas .oxas-ic[aria-pressed=true]{color:var(--oa);background:color-mix(in srgb,var(--oa) 18%,transparent)}
.oxas-tabs{flex:none;align-self:center;display:flex;gap:3px;padding:3px;border-radius:99px;border:1px solid var(--line,#2a3a50)}
.oxas .oxas-tabs button{padding:5px 15px;border:0;border-radius:99px;background:transparent;font-size:12px;font-weight:700;color:var(--muted,#8fa1bb);transition:background .25s,color .25s}
.oxas .oxas-tabs button[aria-selected=true]{color:var(--bg,#080c14);background:linear-gradient(135deg,var(--oa),var(--ob))}
.oxas-scene{flex:1;min-height:190px;position:relative;cursor:pointer}
.oxas-scene canvas{position:absolute;inset:0;width:100%;height:100%}
.oxas .oxa-wave{flex:none;height:56px}
.oxas-times{flex:none;display:flex;justify-content:space-between;margin-top:-6px;font-size:11px;font-weight:700;color:var(--muted,#8fa1bb);font-variant-numeric:tabular-nums}
.oxas-deck{flex:none;display:flex;align-items:center;justify-content:space-between;gap:6px}
.oxas .oxa-orb{width:84px;height:84px}
.oxas .oxa-face{width:68px;height:68px}.oxas .oxa-face svg{width:28px;height:28px}
.oxas .oxas-skip{width:48px;height:48px}.oxas .oxas-skip svg{width:30px;height:30px;stroke-width:1.6}
.oxas-skip>span{position:absolute;left:0;right:0;top:21px;font-size:8.5px;font-weight:800;text-align:center}
.oxas .oxa-chip{min-width:40px;height:40px;font-size:11.5px}
.oxas>.oxas-box>.oxa-vol{flex:none;padding:6px 10px;border-radius:16px;border:1px solid var(--line,#2a3a50);background:color-mix(in srgb,var(--text,#fff) 4%,transparent)}
.oxas .oxa-vol .oxa-slot{height:32px}
@media(max-height:620px){.oxas-scene{min-height:130px}.oxas .oxa-wave{height:36px}.oxas .oxa-orb{width:68px;height:68px}.oxas .oxa-face{width:54px;height:54px}}

@media(prefers-reduced-motion:reduce){.oxa,.oxa *,.oxas,.oxas *{transition:none!important}}
html.orbitx-reduce-motion :is(.oxa,.oxa *,.oxas,.oxas *){transition:none!important}`;
  document.head.append(style);

  /* Convert the backup music engine's in-chat data URL into the same
   * .op-sent/.op-file structure used by uploaded audio attachments. The
   * existing Orbit player then upgrades that node in place, preserving the
   * app's orbital playhead, waveform animation and attachment behaviour. */
  function promoteGeneratedAudio() {
    panel.querySelectorAll('.ox-audio-result').forEach(box => {
      if (box.dataset.oxaGeneratedAttachment === '1') return;
      const player = box.querySelector('audio');
      const source = String(player?.getAttribute('src') || '');
      const match = /^data:(audio\/(?:mpeg|mp3|wav|flac|ogg|mp4|aac));base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(source);
      if (!match) return;

      const base64 = match[2].replace(/\s+/g, '');
      if (!base64 || base64.length > 32 * 1024 * 1024 ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) return;

      const download = box.querySelector('a[download]');
      const filename = String(download?.getAttribute('download') || 'ORBIT-X-song.mp3')
        .replace(/[\\/\u0000-\u001f]/g, '-').slice(0, 120) || 'ORBIT-X-song.mp3';
      const mime = match[1].toLowerCase();
      const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
      const size = Math.max(0, Math.floor(base64.length / 4) * 3 - padding);
      const file = { name: filename, type: mime, size, data: source };

      const sent = el('div', 'op-sent');
      sent.dataset.orbitxPreserve = 'media';
      const node = el('div', 'op-file');
      node._f = file;
      sent.append(node);

      // Keep the existing download action; only replace the native audio UI.
      box.dataset.oxaGeneratedAttachment = '1';
      box.replaceChildren(sent);
      if (download) {
        download.href = source;
        download.download = filename;
        download.textContent = t('⬇ دانلود آهنگ', '⬇ Download song');
        box.append(download);
      }
    });
  }

  /* ───────── wiring ───────── */
  const done = new WeakSet();
  function scan() {
    promoteGeneratedAudio();
    panel.querySelectorAll('.op-file').forEach(node => {
      const file = node._f;
      if (done.has(node) || !isAudio(file)) return;
      done.add(node);
      try {
        if (node.closest('.op-strip')) upgradeTray(node, file);
        else if (node.closest('.op-sent')) upgradeSent(node, file);
        else done.delete(node);
      } catch (err) { console.warn('[ORBIT X] audio player:', String(err?.message || err)); }
    });
  }
  /* Forget players whose element left the page; pause sound that no longer has any control. */
  function sweep() {
    tracks.forEach(track => {
      track.views.forEach(v => { if (!v.node.isConnected) track.views.delete(v); });
      const hidden = track.views.size && [...track.views].every(v => v.node.closest('[hidden]'));
      if (hidden) track.audio.pause();
      if (!track.views.size) destroy(track);
    });
  }
  let queued = false, sweepTimer = 0;
  new MutationObserver(records => {
    if (!records.some(r => r.type === 'attributes' || r.addedNodes.length || r.removedNodes.length)) return;
    if (!queued) { queued = true; queueMicrotask(() => { queued = false; scan(); }); }
    clearTimeout(sweepTimer);
    sweepTimer = setTimeout(sweep, 1500);
  }).observe(panel, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  scan();

  /* Never talk over the assistant: pause when speech, the mic or conversation mode starts. */
  document.addEventListener('click', e => {
    if (e.target.closest?.('.obx-bar [data-a=speak],.obot-mic,.ob-conv')) pauseAll();
  }, true);

  window.OrbitAudio = { pause: () => pauseAll(), isAudio };
})();