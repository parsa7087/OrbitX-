/* ORBIT X conversation engine: Deepgram Flux speech-to-text  →  the bot's own chat pipeline  →  spoken reply.
 *
 * It plugs into the conversation screen (orbitx-conversation-mode.js) through window.OrbitConversation:
 *   screen opens  → ask the server for a short-lived Flux token, open the microphone, stream 16 kHz PCM to Flux
 *   Flux EndOfTurn → the sentence is sent through the normal bot composer (same model, history, memory, rendering)
 *   bot reply done → read aloud through /api/tts/persian; the halos follow the real mic level / the AI voice level
 *   user speaks over the AI → playback stops at once (barge-in) and the new sentence is handled
 *   mute / speaker / end buttons → pause the stream, silence the AI voice, close everything
 *
 * The Deepgram API key never reaches the browser: /api/conversation/token returns a temporary token and the full socket URL.
 * Only audio goes to Deepgram; the reply text goes to the app's own /api/tts/persian. */
(() => {
  'use strict';
  const OC = window.OrbitConversation;
  const panel = document.getElementById('botPanel');
  if (!OC || !panel || window.OrbitConversationEngine) return;
  const log = panel.querySelector('.obot-log');
  const input = panel.querySelector('.obot-compose textarea');
  const sendBtn = panel.querySelector('.obot-send');
  if (!log || !input || !sendBtn) return;

  const root = document.documentElement;
  const T = (fa, en) => (root.lang === 'en' ? en : fa);
  const AC = window.AudioContext || window.webkitAudioContext;
  const IDLE_END_MS = 180000;      // a silent conversation ends by itself after 3 minutes
  const MUTE_CLOSE_MS = 6000;      // while muted the stream is closed after this long (no billing for silence)
  const REPLY_TIMEOUT_MS = 150000;
  const MAX_SPOKEN_CHARS = 1400;
  const BARGE_GRACE_MS = 500;

  let session = 0, running = false, phase = 'idle';   // idle | connecting | listening | thinking | speaking
  let stream = null, capCtx = null, node = null, ws = null, wsUrl = '', wsToken = '', proto = 'bearer', fallbackProto = false;
  let muted = false, spkOn = true, closing = false, retries = 0, muteTimer = 0, idleTimer = 0, lastActivity = 0;
  let pending = [], reconnecting = false, wsReady = false;
  let playCtx = null, analyser = null, curSource = null, speakGen = 0, speakStartedAt = 0, aborts = new Set(), outRaf = 0, ttsWarned = false;

  /* ───────────────────────── small UI helpers ───────────────────────── */
  const style = document.createElement('style');
  style.id = 'orbitx-conversation-engine-css';
  style.textContent = '#botPanel .ob-toast{position:absolute;left:50%;top:calc(env(safe-area-inset-top,0px) + 62px);z-index:90;max-width:min(88%,420px);padding:10px 16px;border-radius:14px;' +
    'font:500 13px/1.6 inherit;color:#f4f4f2;background:rgba(18,22,34,.92);box-shadow:0 10px 30px -10px rgba(0,0,0,.7),inset 0 0 0 1px rgba(255,255,255,.12);' +
    'text-align:center;pointer-events:none;opacity:0;translate:-50% -8px;transition:opacity .3s ease,translate .45s cubic-bezier(.16,1,.3,1)}' +
    '#botPanel .ob-toast.on{opacity:1;translate:-50% 0}' +
    '@media(prefers-reduced-motion:reduce){#botPanel .ob-toast{transition:none}}';
  document.head.append(style);
  const toastEl = document.createElement('div');
  toastEl.className = 'ob-toast';
  toastEl.setAttribute('role', 'status');
  toastEl.setAttribute('aria-live', 'polite');
  panel.append(toastEl);
  let toastTimer = 0;
  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('on'), ms || 4800);
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const touch = () => { lastActivity = performance.now(); };
  const setPhase = p => {
    phase = p;
    try { OC.setState(p === 'speaking' ? 'speaking' : p === 'listening' ? 'listening' : 'thinking'); } catch (_) {}
  };

  /* ───────────────────────── microphone → 16 kHz PCM worklet ───────────────────────── */
  const WORKLET = `class P extends AudioWorkletProcessor{
constructor(o){super();this.r=o.processorOptions.ratio||1;this.b=new Int16Array(1280);this.n=0;this.pos=0;this.acc=0;this.cnt=0;this.sq=0;this.sn=0;this.lq=0;this.ln=0;}
process(i){const c=i[0]&&i[0][0];if(!c)return true;
for(let k=0;k<c.length;k++){const s=c[k];this.sq+=s*s;this.sn++;this.lq+=s*s;this.ln++;this.acc+=s;this.cnt++;this.pos+=1;
if(this.pos>=this.r){const v=this.acc/this.cnt;this.pos-=this.r;this.acc=0;this.cnt=0;const x=v>1?1:v<-1?-1:v;this.b[this.n++]=x<0?x*32768:x*32767;
if(this.n===1280){const o=this.b.slice().buffer;this.port.postMessage({pcm:o},[o]);this.n=0;this.sq=0;this.sn=0;}}}
if(this.ln>=1024){this.port.postMessage({lv:Math.sqrt(this.lq/this.ln)});this.lq=0;this.ln=0;}
return true;}}
registerProcessor('orbitx-pcm16k',P);`;

  async function openMic(gen) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !AC || !window.AudioWorkletNode) {
      const e = new Error('unsupported'); e.code = 'unsupported'; throw e;
    }
    const ms = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (gen !== session) { ms.getTracks().forEach(t => t.stop()); return false; }
    stream = ms;
    let ctx;
    try { ctx = new AC({ sampleRate: 16000, latencyHint: 'interactive' }); } catch (_) { ctx = new AC({ latencyHint: 'interactive' }); }
    capCtx = ctx;
    try { await ctx.resume(); } catch (_) {}
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
    try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    if (gen !== session) return false;
    const src = ctx.createMediaStreamSource(ms);
    node = new AudioWorkletNode(ctx, 'orbitx-pcm16k', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, processorOptions: { ratio: ctx.sampleRate / 16000 } });
    node.port.onmessage = ev => onAudio(ev.data, gen);
    const mute0 = ctx.createGain(); mute0.gain.value = 0;      // keeps the worklet pulled without playing the mic back
    src.connect(node); node.connect(mute0); mute0.connect(ctx.destination);
    try { OC.bindStream(ms); } catch (_) {}
    return true;
  }

  function onAudio(d, gen) {
    if (gen !== session || !running) return;
    if (d.lv !== undefined) {
      const r = muted || phase === 'connecting' ? 0 : d.lv < .006 ? 0 : clamp(Math.sqrt(d.lv) * 2.3, 0, 1);
      try { OC.setLevel(r); } catch (_) {}
      return;
    }
    if (d.pcm && !muted && ws && ws.readyState === 1 && wsReady) { try { ws.send(d.pcm); } catch (_) {} }
  }

  /* ───────────────────────── Flux socket ───────────────────────── */
  async function fetchToken() {
    let r;
    try { r = await fetch('/api/conversation/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', credentials: 'same-origin', cache: 'no-store' }); }
    catch (_) { const e = new Error('network'); e.code = 'network'; throw e; }
    let j = {};
    try { j = await r.json(); } catch (_) {}
    if (!r.ok || !j.token || !j.url) { const e = new Error(j.error || 'token'); e.code = j.code || 'token'; throw e; }
    wsToken = j.token; wsUrl = j.url; proto = j.protocol || 'bearer';
  }

  function connectWs(gen) {
    return new Promise((resolve, reject) => {
      let settled = false, sock;
      try { sock = new WebSocket(wsUrl, [proto, wsToken]); } catch (e) { reject(e); return; }
      sock.binaryType = 'arraybuffer';
      ws = sock; wsReady = false;
      const fail = e => { if (!settled) { settled = true; reject(e); } };
      sock.onopen = () => { /* ready once Flux says Connected */ };
      sock.onerror = () => fail(new Error('socket'));
      sock.onclose = ev => {
        if (!settled) { fail(Object.assign(new Error('closed'), { closeCode: ev.code })); return; }
        wsReady = false;
        if (gen === session && running && !closing && sock === ws) onDropped(ev);
      };
      sock.onmessage = ev => {
        if (gen !== session || typeof ev.data !== 'string') return;
        let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
        if (m.type === 'Connected') { wsReady = true; if (!settled) { settled = true; resolve(); } }
        else if (m.type === 'TurnInfo') onTurn(m);
        else if (m.type === 'Error') { console.warn('[ORBIT X] Flux error:', m.code, String(m.description || '').slice(0, 160)); fail(new Error(m.code || 'flux')); if (settled && running) onDropped({ code: 4000 }); }
        else if (m.type === 'Warning') console.warn('[ORBIT X] Flux warning:', m.code);
      };
      setTimeout(() => fail(new Error('timeout')), 10000);
    });
  }

  async function openSocket(gen) {
    try { await connectWs(gen); }
    catch (e) {
      /* One automatic retry with the other documented subprotocol name, in case the token scheme differs. */
      if (!fallbackProto && e && (e.closeCode === 1006 || e.message === 'socket' || e.message === 'closed') && gen === session) {
        fallbackProto = true; proto = proto === 'bearer' ? 'token' : 'bearer';
        await connectWs(gen);
      } else throw e;
    }
  }

  async function onDropped() {
    if (reconnecting || !running || closing) return;
    if (muted && !ws) return;
    if (retries >= 3) { fail(T('اتصال به سرویس تشخیص گفتار قطع شد.', 'The speech connection was lost.'), true); return; }
    reconnecting = true; retries++;
    const gen = session;
    try {
      await new Promise(r => setTimeout(r, 400 * retries));
      if (gen !== session || !running) return;
      await fetchToken(); await openSocket(gen);
      if (gen === session && running) { retries = 0; if (phase === 'connecting') setPhase('listening'); }
    } catch (_) { reconnecting = false; if (gen === session && running) { reconnecting = false; onDropped(); } return; }
    reconnecting = false;
  }

  function closeSocket(politely) {
    const s = ws; ws = null; wsReady = false;
    if (!s) return;
    s.onclose = s.onerror = s.onmessage = s.onopen = null;
    try { if (politely && s.readyState === 1) s.send(JSON.stringify({ type: 'CloseStream' })); } catch (_) {}
    try { s.close(1000); } catch (_) {}
  }

  /* ───────────────────────── turns ───────────────────────── */
  function onTurn(m) {
    const ev = m.event, text = String(m.transcript || '').trim();
    if (muted) return;
    if (ev === 'StartOfTurn' || ev === 'Update' || ev === 'EagerEndOfTurn') {
      if (text || ev === 'StartOfTurn') touch();
      if (phase === 'speaking' && text.replace(/\s/g, '').length >= 3 && performance.now() - speakStartedAt > BARGE_GRACE_MS) interrupt(true);
    } else if (ev === 'EndOfTurn') {
      touch();
      handleUtterance(text);
    }
  }

  function handleUtterance(text) {
    const t = text.replace(/\s+/g, ' ').trim();
    if (t.replace(/[\s.,!?؟،…\-–—'"]/g, '').length < 2) return;
    if (phase === 'speaking') interrupt(true);
    if (phase === 'thinking') { pending.push(t); return; }
    sendToBot(t);
  }

  const botMsgs = () => [...log.querySelectorAll(':scope>.obot-msg.bot:not(.obot-dots):not([data-bt])')];
  const meMsgs = () => log.querySelectorAll(':scope>.obot-msg.me').length;
  const working = () => panel.classList.contains('obot-thinking') || panel.classList.contains('obot-typing') || !!log.querySelector('.obot-dots');
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function sendToBot(text) {
    const gen = session;
    setPhase('thinking');
    const before = new Set(botMsgs());
    let ok = false;
    for (let i = 0; i < 6 && !ok && gen === session && running; i++) {
      if (sendBtn.disabled && !input.value.trim()) { /* the bot may still be finishing; sync() runs on input */ }
      const meBefore = meMsgs();
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (sendBtn.disabled) { await sleep(500); continue; }
      sendBtn.click();
      await sleep(250);
      ok = meMsgs() > meBefore;
      if (!ok) await sleep(600);
    }
    if (gen !== session || !running) return;
    if (!ok) { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); afterSpeech(); return; }
    const reply = await waitReply(before, gen);
    if (gen !== session || !running) return;
    if (!reply) { afterSpeech(); return; }
    await speakMessage(reply, gen);
  }

  function waitReply(before, gen) {
    return new Promise(resolve => {
      const t0 = performance.now();
      let lastText = '', stable = 0;
      const iv = setInterval(() => {
        if (gen !== session || !running) { clearInterval(iv); resolve(null); return; }
        if (performance.now() - t0 > REPLY_TIMEOUT_MS) { clearInterval(iv); resolve(null); return; }
        const fresh = botMsgs().filter(m => !before.has(m));
        const last = fresh[fresh.length - 1];
        if (!last || working()) { stable = 0; return; }
        const tx = last.textContent;
        if (tx === lastText) stable += 250; else { stable = 0; lastText = tx; }
        if (stable >= 750) { clearInterval(iv); resolve(last); }
      }, 250);
    });
  }

  /* ───────────────────────── reply text → speakable text ───────────────────────── */
  function texToSpeech(tex) {
    const fa = root.lang !== 'en';
    const W = fa ? { over: ' بر ', pow: ' به توان ', sqrt: ' رادیکال ', eq: ' مساوی ', plus: ' بعلاوه ', minus: ' منهای ', times: ' ضربدر ', pi: ' پی ', inf: ' بی‌نهایت ', int: ' انتگرال ', sum: ' سیگما ', lim: ' حد ' }
      : { over: ' over ', pow: ' to the power ', sqrt: ' square root of ', eq: ' equals ', plus: ' plus ', minus: ' minus ', times: ' times ', pi: ' pi ', inf: ' infinity ', int: ' integral of ', sum: ' sum ', lim: ' limit ' };
    let s = String(tex || '');
    for (let i = 0; i < 4; i++) s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '($1)' + W.over + '($2)');
    s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, W.sqrt + '$1 ').replace(/\^\s*\{([^{}]*)\}/g, W.pow + '$1 ').replace(/\^\s*(\w)/g, W.pow + '$1 ')
      .replace(/\\(?:left|right|,|;|!|quad|qquad)/g, ' ').replace(/\\(?:cdot|times)/g, W.times).replace(/\\pi/g, W.pi).replace(/\\infty/g, W.inf)
      .replace(/\\int/g, W.int).replace(/\\sum/g, W.sum).replace(/\\lim/g, W.lim).replace(/\\[a-zA-Z]+/g, ' ')
      .replace(/=/g, W.eq).replace(/\+/g, W.plus).replace(/(^|[\s(])-(?=\w)/g, '$1' + W.minus.trim() + ' ').replace(/-/g, W.minus).replace(/[{}_]/g, ' ');
    return ' ' + s.replace(/\s+/g, ' ').trim() + ' ';
  }

  function speakable(el) {
    const c = el.cloneNode(true);
    c.querySelectorAll('script,style,pre,button,table,svg,canvas,img,.obx-bar,.obx-fb,.oxf,.oxv,.obot-took,.katex-html').forEach(n => n.remove());
    c.querySelectorAll('.katex').forEach(k => {
      const a = k.querySelector('annotation[encoding="application/x-tex"]');
      k.replaceWith(document.createTextNode(a ? texToSpeech(a.textContent) : ' '));
    });
    c.querySelectorAll('.katex-mathml').forEach(n => n.remove());
    let t = (c.textContent || '');
    t = t.replace(/https?:\/\/\S+/g, ' ').replace(/[`*_#>|~\[\]]+/g, ' ').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, ' ')
      .replace(/\s*\n+\s*/g, '. ').replace(/\.\s*\./g, '.').replace(/\s+/g, ' ').trim();
    if (t.length > MAX_SPOKEN_CHARS) {
      const cut = t.slice(0, MAX_SPOKEN_CHARS), i = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('؟'), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
      t = i > MAX_SPOKEN_CHARS * .5 ? cut.slice(0, i + 1) : cut;
    }
    return t;
  }

  function chunkText(t) {
    const parts = t.match(/[^.!?؟۔…]+[.!?؟۔…]*\s*/g) || [t];
    const out = [];
    let cur = '';
    for (const p of parts) {
      cur += p;
      const min = out.length ? 110 : 28;
      if (cur.trim().length >= min || cur.length > 380) { out.push(cur.trim()); cur = ''; }
    }
    if (cur.trim()) { if (out.length && cur.trim().length < 20) out[out.length - 1] += ' ' + cur.trim(); else out.push(cur.trim()); }
    return out.flatMap(x => (x.length > 480 ? x.match(/.{1,420}(\s|$)/g).map(y => y.trim()).filter(Boolean) : [x]));
  }

  /* ───────────────────────── speaking ───────────────────────── */
  function ensurePlay() {
    if (!playCtx && AC) {
      playCtx = new AC();
      analyser = playCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.connect(playCtx.destination);
    }
    if (playCtx && playCtx.state === 'suspended') playCtx.resume().catch(() => {});
    return playCtx;
  }

  async function fetchAudio(text, gen) {
    const ac = new AbortController();
    aborts.add(ac);
    const tm = setTimeout(() => ac.abort(), 60000);
    try {
      const r = await fetch('/api/tts/persian', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TTS-Session': 'conv-' + session },
        body: JSON.stringify({ text, stream: false }), signal: ac.signal, cache: 'no-store', credentials: 'same-origin'
      });
      if (!r.ok) throw new Error('tts ' + r.status);
      const buf = await r.arrayBuffer();
      if (gen !== speakGen || !buf.byteLength) return null;
      return await playCtx.decodeAudioData(buf.slice(0));
    } catch (e) {
      if (gen === speakGen && !(e && e.name === 'AbortError') && !ttsWarned) { ttsWarned = true; toast(T('خواندن پاسخ با صدا ممکن نشد؛ متن در چت آمده است.', 'Could not speak the reply; it is in the chat.')); }
      return null;
    } finally { clearTimeout(tm); aborts.delete(ac); }
  }

  function playBuffer(buf, gen) {
    return new Promise(resolve => {
      if (gen !== speakGen || !playCtx) { resolve(); return; }
      const s = playCtx.createBufferSource();
      s.buffer = buf;
      s.connect(analyser);
      curSource = s;
      s.onended = () => { if (curSource === s) curSource = null; resolve(); };
      try { s.start(0); } catch (_) { resolve(); }
    });
  }

  function outLoop() {
    cancelAnimationFrame(outRaf);
    const data = new Uint8Array(512);
    const tick = () => {
      if (phase !== 'speaking' || !analyser) { try { OC.setOutputLevel(0); } catch (_) {} return; }
      analyser.getByteTimeDomainData(data);
      let sq = 0;
      for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sq += v * v; }
      try { OC.setOutputLevel(clamp(Math.sqrt(sq / data.length) * 3.4, 0, 1)); } catch (_) {}
      outRaf = requestAnimationFrame(tick);
    };
    outRaf = requestAnimationFrame(tick);
  }

  async function speakMessage(msg, gen) {
    const text = speakable(msg);
    if (!spkOn || !text || !ensurePlay()) { afterSpeech(); return; }
    try { window.__oxStopSpeak && window.__oxStopSpeak(); } catch (_) {}
    const chunks = chunkText(text), g = ++speakGen;
    speakStartedAt = performance.now();
    setPhase('speaking'); outLoop();
    const jobs = [];
    const get = i => jobs[i] || (jobs[i] = fetchAudio(chunks[i], g));
    get(0); if (chunks.length > 1) get(1);
    for (let i = 0; i < chunks.length; i++) {
      const buf = await get(i);
      if (g !== speakGen || gen !== session || !running) return;
      if (i + 2 < chunks.length) get(i + 2);
      if (!buf) continue;
      if (i === 0) speakStartedAt = performance.now();
      await playBuffer(buf, g);
      if (g !== speakGen || gen !== session || !running) return;
    }
    if (g === speakGen && gen === session) afterSpeech();
  }

  function stopPlayback() {
    speakGen++;
    aborts.forEach(a => { try { a.abort(); } catch (_) {} });
    aborts.clear();
    if (curSource) { try { curSource.onended = null; curSource.stop(); } catch (_) {} curSource = null; }
  }

  function interrupt(userSpoke) {
    stopPlayback();
    try { OC.setOutputLevel(0); } catch (_) {}
    if (phase === 'speaking') setPhase('listening');
    if (userSpoke) touch();
  }

  function afterSpeech() {
    if (!running) return;
    try { OC.setOutputLevel(0); } catch (_) {}
    if (pending.length) { const t = pending.join(' '); pending = []; sendToBot(t); return; }
    setPhase('listening');
    touch();
  }

  /* ───────────────────────── lifecycle ───────────────────────── */
  function fail(msg, stopAll) {
    toast(msg, 6000);
    if (stopAll !== false) { try { OC.stop(); } catch (_) {} teardown(); }
  }

  function describe(e) {
    const c = e && (e.code || e.name);
    if (c === 'NotAllowedError' || c === 'SecurityError') return T('اجازهٔ دسترسی به میکروفون داده نشد. آن را در تنظیمات مرورگر فعال کن.', 'Microphone permission was denied. Allow it in your browser settings.');
    if (c === 'NotFoundError' || c === 'OverconstrainedError') return T('میکروفونی پیدا نشد.', 'No microphone was found.');
    if (c === 'unsupported') return T('این مرورگر از مکالمهٔ صوتی پشتیبانی نمی‌کند.', 'This browser does not support voice conversation.');
    if (c === 'DEEPGRAM_NOT_CONFIGURED') return T('سرویس مکالمه روی سرور تنظیم نشده است (DEEPGRAM_API_KEY).', 'Voice service is not configured on the server (DEEPGRAM_API_KEY).');
    if (c === 'DEEPGRAM_AUTH') return T('کلید Deepgram سرور پذیرفته نشد (دسترسی Member لازم است).', 'The server Deepgram key was rejected (Member scope is required).');
    if (c === 'network' || c === 'DEEPGRAM_UNREACHABLE' || c === 'DEEPGRAM_UPSTREAM') return T('اتصال به سرویس مکالمه برقرار نشد. اینترنت را بررسی کن.', 'Could not reach the voice service. Check your connection.');
    return T('شروع مکالمه ممکن نشد. دوباره تلاش کن.', 'Could not start the conversation. Try again.');
  }

  async function begin() {
    if (running) return;
    const gen = ++session;
    running = true; closing = false; retries = 0; fallbackProto = false; pending = []; reconnecting = false; ttsWarned = false;
    muted = OC.isMuted(); spkOn = OC.isSpeakerOn();
    setPhase('connecting');
    touch();
    try {
      ensurePlay();                                   // created inside the tap, so playback is allowed later
      const [, mic] = await Promise.all([fetchToken(), openMic(gen)]);
      if (gen !== session || !running) return;
      if (!mic) return;
      await openSocket(gen);
      if (gen !== session || !running) return;
      if (muted) scheduleMuteClose();
      setPhase('listening');
      idleTimer = setInterval(() => {
        if (phase === 'listening' && !muted && performance.now() - lastActivity > IDLE_END_MS) fail(T('مکالمه به‌خاطر سکوت طولانی پایان یافت.', 'Conversation ended after a long silence.'));
      }, 15000);
    } catch (e) {
      if (gen !== session) return;
      console.warn('[ORBIT X] conversation start failed:', e && (e.code || e.name || e.message));
      fail(describe(e));
    }
  }

  function teardown() {
    if (!running && !stream && !ws) return;
    session++; running = false; closing = true;
    clearInterval(idleTimer); clearTimeout(muteTimer);
    stopPlayback();
    cancelAnimationFrame(outRaf);
    closeSocket(true);
    try { node && (node.port.onmessage = null, node.disconnect()); } catch (_) {}
    node = null;
    if (stream) { stream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} }); stream = null; }
    try { OC.bindStream(null); } catch (_) {}
    if (capCtx) { try { capCtx.close(); } catch (_) {} capCtx = null; }
    if (playCtx) { try { playCtx.close(); } catch (_) {} playCtx = null; analyser = null; }
    pending = []; phase = 'idle'; wsToken = '';
    try { OC.setLevel(0); OC.setOutputLevel(0); OC.setState(''); } catch (_) {}
  }

  function scheduleMuteClose() {
    clearTimeout(muteTimer);
    muteTimer = setTimeout(() => { if (muted && running) closeSocket(true); }, MUTE_CLOSE_MS);
  }

  async function onMute(m) {
    muted = !!m;
    if (!running) return;
    if (muted) { scheduleMuteClose(); try { OC.setLevel(0); } catch (_) {} }
    else {
      clearTimeout(muteTimer); touch();
      if (!ws) {
        const gen = session;
        try { await fetchToken(); await openSocket(gen); retries = 0; } catch (e) { if (gen === session) fail(describe(e)); }
      }
    }
  }

  document.addEventListener('orbitx:conversation', e => {
    if (e.detail && e.detail.active) begin(); else teardown();
  });
  document.addEventListener('orbitx:conversation-mute', e => onMute(e.detail && e.detail.muted));
  document.addEventListener('orbitx:conversation-speaker', e => {
    spkOn = !!(e.detail && e.detail.on);
    if (!spkOn && phase === 'speaking') { stopPlayback(); try { OC.setOutputLevel(0); } catch (_) {} afterSpeech(); }
  });
  window.addEventListener('pagehide', () => { try { teardown(); } catch (_) {} });

  window.OrbitConversationEngine = {
    version: '1.0.0',
    state: () => phase,
    isRunning: () => running,
    interrupt: () => interrupt(false),
    /* test / integration hook: act as if Flux finished a user turn */
    simulateTurn: text => handleUtterance(String(text || ''))
  };
  if (OC.isActive()) begin();
})();