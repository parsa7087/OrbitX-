// Behavioural simulation of public/orbit-voice.js: fake clock, browser, WebSocket, AudioContext and SDK.
// It does NOT exercise real audio devices or real providers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const file = process.env.ORBIT_VOICE_FILE || new URL('../public/orbit-voice.js', import.meta.url);
const source = readFileSync(file, 'utf8').replace(/\}\)\(\);\s*$/, 'globalThis.__t={S,start,stop};\n})();');
const flush = async () => { for (let i = 0; i < 25; i++) await new Promise(setImmediate); };

async function world({ voice = 'myriam', android = true } = {}) {
  let now = 1000, ids = 0;
  const timers = new Map(), listeners = {}, sockets = [], contexts = [], sdkSessions = [], toasts = [], logs = [], voiceEvents = [];
  const on = (n, f) => (listeners[n] ||= new Set()).add(f);
  const off = (n, f) => listeners[n]?.delete(f);
  const emit = (n, e = {}) => [...(listeners[n] || [])].forEach(f => f(e));
  const timer = (every) => (fn, ms = 0) => { timers.set(++ids, { fn, at: now + ms, every: every ? Math.max(1, ms) : 0 }); return ids; };
  const clear = id => timers.delete(id);
  const node = () => ({ classList: { contains: () => false, add() {}, remove() {}, toggle() {} }, querySelector: () => null, addEventListener() {}, remove() {}, style: {}, dataset: {}, setAttribute() {}, appendChild() {}, connect() {}, disconnect() {}, set textContent(v) { toasts.push(v); } });
  class Ctx {
    constructor() { this.state = 'running'; this.sampleRate = 48000; this.destination = {}; this.played = []; contexts.push(this); }
    get currentTime() { return now / 1000; }
    resume() { if (!this.blocked) this.state = 'running'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    createGain() { return { ...node(), gain: { value: 1, setTargetAtTime() {} } }; }
    createMediaStreamSource() { return node(); }
    createScriptProcessor() { const p = node(); this.processor = p; return p; }
    createBuffer(_c, n, rate) { return { duration: n / rate, getChannelData: () => new Float32Array(n) }; }
    createBufferSource() {
      const ctx = this, s = node();
      s.start = at => { ctx.played.push({ at, source: s }); timer(false)(() => s.onended?.(), (at + s.buffer.duration) * 1000 - now); };
      s.stop = () => {};
      return s;
    }
  }
  class Socket {
    static OPEN = 1;
    constructor(url) { this.url = String(url || ''); this.readyState = 0; this.sent = []; this.bufferedAmount = 0; sockets.push(this); }
    send(d) { const m = JSON.parse(d); this.sent.push(m); if (m.orbitx?.type === 'ping') queueMicrotask(() => this.server({ orbitx: { type: 'pong', seq: m.orbitx.seq } })); }
    close() { this.readyState = 3; }
    open() { this.readyState = 1; this.onopen?.(); }
    server(m) { return this.onmessage?.({ data: JSON.stringify(m) }); }
    fail() { this.onerror?.(); this.drop(); }
    drop() { this.readyState = 3; this.onclose?.({ code: 1006 }); }
  }
  const track = { readyState: 'live', enabled: true, stop() {} };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const navigator = { userAgent: android ? 'Android' : 'Desktop', onLine: true, mediaDevices: { getUserMedia: async () => stream } };
  const panel = { classList: { contains: () => false }, querySelector: s => s === '.obot-log' ? null : node(), appendChild() {} };
  const document = { visibilityState: 'visible', documentElement: { lang: 'en' }, head: { querySelector: () => true },
    getElementById: () => panel, querySelector: () => null, createElement: node, addEventListener: on, removeEventListener: off };
  const OrbitConversation = { isActive: () => false, getVoice: () => voice, setLevel() {}, setOutputLevel() {}, setState() {}, setVoicesState() {}, stop() {} };
  const log = (...a) => logs.push(a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '));
  const g = {
    document, navigator, console: { info: log, warn: log, debug() {}, log, error: log },
    performance: { now: () => now }, Date: { now: () => now }, queueMicrotask, AbortController, URLSearchParams,
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o?.detail; } }, WebSocket: Socket,
    setTimeout: timer(false), clearTimeout: clear, setInterval: timer(true), clearInterval: clear,
    fetch: async url => ({ ok: true, json: async () => url.includes('gemini-live/status') ? { enabled: true, model: 'gemini-4-live' } : url.includes('gemini-live/token') ? { token: 'auth_tokens/test-ephemeral-token-1234567890' } : { signedUrl: 's', token: 't' } })
  };
  g.window = { ...g, OrbitConversation, AudioContext: Ctx, isSecureContext: true, location: { protocol: 'https:', host: 'x' },
    addEventListener: on, removeEventListener: off, dispatchEvent(event) { voiceEvents.push(event); }, btoa, atob };
  g.globalThis = g;
  vm.runInNewContext(source, g);
  const t = g.__t;
  t.S.sdk = { Conversation: { startSession: async options => {
    const s = { options, ended: false, setMicMuted: async () => {}, setVolume: async () => {}, getInputVolume: () => 0, getOutputVolume: () => 0, endSession: async () => { s.ended = true; } };
    sdkSessions.push(s); options.onConnect(); return s;
  } } };
  const advance = async ms => {
    const end = now + ms;
    for (;;) {
      const due = [...timers].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      const [id, v] = due; now = Math.max(now, v.at);
      if (v.every) v.at += v.every; else timers.delete(id);
      if (contexts.at(-1)?.processor?.onaudioprocess) contexts.at(-1).processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(2048) } });
      v.fn(); await flush();
    }
    now = end; await flush();
  };
  const w = { t, g, sockets, contexts, sdkSessions, toasts, logs, voiceEvents, advance, emit, navigator, document,
    ws: () => sockets.at(-1),
    async ready() { const s = w.ws(); s.open(); await s.server({ setupComplete: {} }); await flush(); return s; },
    async connect() { void t.start(); await flush(); if (voice) await w.ready(); await flush(); },
    async msg(content) { await w.ws().server({ serverContent: content }); await flush(); },
    async msgTopLevel(content) { await w.ws().server(content); await flush(); },
    async turn(chunks = 3) {
      await w.msg({ inputTranscription: { text: 'سلام' } });
      await w.msg({ outputTranscription: { text: 'پاسخ' } });
      for (let i = 0; i < chunks; i++) await w.msg({ modelTurn: { parts: [{ inlineData: { data: PCM } }] } });
      await w.msg({ turnComplete: true });
      await advance(chunks * 100 + 2000);
    },
    played: () => contexts.reduce((n, c) => n + c.played.length, 0)
  };
  return w;
}
const PCM = Buffer.alloc(4800).toString('base64'); // 100 ms at 24 kHz
const audio = { modelTurn: { parts: [{ inlineData: { data: PCM } }] } };

const scenarios = {
  'fresh connect, first response': async () => { const w = await world(); await w.connect(); await w.turn(); assert.equal(w.played(), 3); assert.equal(w.sockets.length, 1); },
  'Sara selects Gemini Live Aoede, not ElevenLabs': async () => {
    const w = await world({ voice: 'sara' });
    await w.connect();
    assert.equal(w.sockets.length, 1, 'Sara must open the Gemini Live socket.');
    assert.match(w.ws().url, /^wss:\/\/generativelanguage\.googleapis\.com\/ws\/google\.ai\.generativelanguage\.v1beta\.GenerativeService\.BidiGenerateContentConstrained\?access_token=/);
    assert.equal(w.sdkSessions.length, 0, 'Sara must not create an ElevenLabs SDK session.');
    const setup = w.ws().sent.find(message => message.setup)?.setup;
    assert.equal(setup?.model, 'models/gemini-4-live');
    assert.equal(setup?.generationConfig?.speechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName, 'Aoede');
  },
  'top-level transcription frames reach voice command bridge': async () => {
    const w = await world(); await w.connect();
    await w.msgTopLevel({ inputTranscription: { text: 'سلام از کنترل صوتی' } });
    assert.ok(w.voiceEvents.some(event => event.type === 'orbitvoice:interim-message' &&
      event.detail?.role === 'user' && event.detail?.text === 'سلام از کنترل صوتی'));
    await w.msgTopLevel({ outputTranscription: { text: 'پاسخ صوتی' } });
    assert.equal(w.t.S.gemini.outputText, 'پاسخ صوتی');
  },
  'resume conflict waits and retains latest checkpoint once': async () => {
    const w = await world(); await w.connect();
    await w.ws().server({ sessionResumptionUpdate: { resumable: true, newHandle: 'live-checkpoint' } });
    await w.ws().server({ orbitx: { type: 'proxy_error', code: 'GEMINI_SESSION_ALREADY_CONNECTED' } });
    await w.advance(3000);
    assert.equal(w.sockets.length, 1, 'reconnect must not race the old Google attachment');
    await w.advance(300);
    assert.equal(w.sockets.length, 2, 'bounded retry starts after the detach grace period');
    w.ws().open();
    assert.equal(w.ws().sent[0].setup.sessionResumption.handle, 'live-checkpoint',
      'first retry must retain the latest valid session handle');
  },
  '20 consecutive turns': async () => { const w = await world(); await w.connect(); for (let i = 0; i < 20; i++) await w.turn(); assert.equal(w.played(), 60); assert.equal(w.sockets.length, 1); },
  'short and long answers, no overlap': async () => { const w = await world(); await w.connect(); await w.turn(1); await w.turn(300); const p = w.contexts.at(-1).played; assert.equal(p.length, 301); for (let i = 2; i < p.length; i++) assert.ok(p[i].at >= p[i - 1].at + 0.1 - 1e-9); },
  'first chunk plays before turnComplete': async () => { const w = await world(); await w.connect(); await w.msg(audio); assert.equal(w.played(), 1); },
  'text without audio is reported, session kept': async () => { const w = await world(); await w.connect(); await w.turn(0); await w.advance(30000); assert.ok(w.logs.some(l => /NO_AUDIO/.test(l)), 'no diagnostic'); assert.equal(w.sockets.length, 1); },
  'late input transcript does not kill a healthy session': async () => { const w = await world(); await w.connect(); await w.msg(audio); await w.msg({ inputTranscription: { text: 'سلام' } }); await w.msg({ turnComplete: true }); await w.advance(40000); assert.equal(w.sockets.length, 1); },
  'internet down 20 s then restored': async () => { const w = await world(); await w.connect(); w.navigator.onLine = false; w.ws().drop(); await w.advance(20000); assert.equal(w.t.S.wanted, true, 'conversation ended'); w.navigator.onLine = true; w.emit('online'); await w.advance(2000); assert.equal(w.sockets.length, 2); await w.ready(); await w.turn(); assert.equal(w.played(), 3); },
  'background then foreground': async () => { const w = await world(); await w.connect(); w.document.visibilityState = 'hidden'; w.emit('visibilitychange'); await w.advance(60000); w.document.visibilityState = 'visible'; w.emit('visibilitychange'); await w.advance(5000); await w.turn(); assert.equal(w.played(), 3); },
  'microphone off and on': async () => { const w = await world(); await w.connect(); w.emit('orbitx:conversation-mute', { detail: { muted: true } }); await w.advance(20000); assert.ok(w.ws().sent.some(m => m.realtimeInput?.audioStreamEnd)); w.emit('orbitx:conversation-mute', { detail: { muted: false } }); await w.advance(5000); assert.equal(w.sockets.length, 1); },
  'ElevenLabs error 3000 starts Gemini once': async () => { const w = await world({ voice: '' }); await w.connect(); const o = w.sdkSessions[0].options; o.onError('3000: AI agent is not available'); o.onDisconnect({ closeCode: 3000 }); await w.advance(100); assert.equal(w.sockets.length, 1); await w.ready(); await w.turn(); assert.equal(w.played(), 3); },
  'ElevenLabs as backup also unavailable ends visibly': async () => { const w = await world(); void w.t.start(); await flush(); w.ws().open(); await w.ws().server({ orbitx: { type: 'proxy_error', code: 'GEMINI_PERMISSION_DENIED' } }); await w.advance(100); assert.equal(w.sdkSessions.length, 1); w.sdkSessions[0].options.onError('3000: agent not available'); await w.advance(30000); assert.equal(w.t.S.wanted, false, 'silent dead session'); },
  'ElevenLabs reply timeout leaves one live session': async () => { const w = await world(); void w.t.start(); await flush(); w.ws().open(); await w.ws().server({ orbitx: { type: 'proxy_error', code: 'GEMINI_PERMISSION_DENIED' } }); await w.advance(100); w.sdkSessions[0].options.onIncomingEvent({ type: 'user_transcript', user_transcription_event: { user_transcript: 'سلام' } }); await w.advance(20000); assert.equal(w.sdkSessions.filter(s => !s.ended).length, 1); },
  'ElevenLabs text without audio is reported': async () => { const w = await world({ voice: '' }); await w.connect(); w.sdkSessions[0].options.onAgentChatResponsePart({ type: 'start', response_id: 'a' }); await w.advance(20000); assert.ok(w.logs.some(l => /NO_AUDIO/.test(l))); },
  'rejected resumption handle reconnects clean': async () => { const w = await world(); await w.connect(); await w.ws().server({ sessionResumptionUpdate: { resumable: true, newHandle: 'old' } }); w.ws().drop(); await w.advance(1000); w.ws().open(); assert.equal(w.ws().sent[0].setup.sessionResumption.handle, 'old'); await w.ws().server({ orbitx: { type: 'proxy_error', code: 'GEMINI_SETUP_INVALID' } }); await w.advance(4000); assert.equal(w.sockets.length, 3); w.ws().open(); assert.equal(w.ws().sent[0].setup.sessionResumption.handle, undefined); },
  'abrupt socket close recovers audio': async () => { const w = await world(); await w.connect(); w.ws().drop(); await w.advance(1000); assert.equal(w.sockets.length, 2); await w.ready(); await w.turn(); assert.equal(w.played(), 3); },
  'websocket error and close schedule only one reconnect': async () => { const w = await world(); await w.connect(); w.ws().fail(); await w.advance(1000); assert.equal(w.sockets.length, 2); await w.ready(); await w.turn(); assert.equal(w.played(), 3); },
  'proxy reconnect resumes after repeated short 1006 drops': async () => {
    const w = await world(); await w.connect();
    const waits = [1000, 1900, 3700];
    for (let i = 0; i < waits.length; i++) {
      const handle = 'resume-' + i;
      await w.ws().server({ sessionResumptionUpdate: { resumable: true, newHandle: handle } });
      const previousCount = w.sockets.length;
      w.ws().drop();
      await w.advance(waits[i]);
      assert.equal(w.sockets.length, previousCount + 1, 'reconnect attempt ' + (i + 1));
      await w.ready();
      const setup = w.ws().sent.find(message => message.setup)?.setup;
      assert.equal(setup?.sessionResumption?.handle, handle, 'resume handle after drop ' + (i + 1));
    }
    await w.turn();
    assert.equal(w.played(), 3);
  },
  'suspended AudioContext keeps chunk order and count': async () => { const w = await world(); await w.connect(); const c = w.contexts.at(-1); c.state = 'suspended'; c.blocked = true; for (let i = 0; i < 50; i++) await w.msg(audio); c.blocked = false; c.state = 'running'; await w.msg(audio); await w.advance(8000); assert.equal(c.played.length, 51); },
  'GoAway mid-answer lets the answer finish': async () => { const w = await world(); await w.connect(); const first = w.ws(); await w.msg(audio); await first.server({ goAway: { timeLeft: '10s' } }); await w.msg(audio); assert.equal(w.played(), 2); await w.msg({ turnComplete: true }); await w.advance(2000); assert.equal(w.sockets.length, 2); },
  'long conversation (30 min) with renewal': async () => { const w = await world(); await w.connect(); for (let i = 0; i < 6; i++) { await w.advance(300000); await w.turn(); await w.ws().server({ sessionResumptionUpdate: { resumable: true, newHandle: 'h' + i } }); await w.ws().server({ goAway: { timeLeft: '5s' } }); await w.advance(1000); await w.ready(); } assert.equal(w.played(), 18); assert.equal(w.t.S.wanted, true); }
};

let failed = 0;
for (const [name, run] of Object.entries(scenarios)) {
  try { await run(); console.log('PASS', name); }
  catch (error) { failed++; console.log('FAIL', name, '—', String(error.message).split('\n')[0]); }
}
console.log(`[ORBIT X] voice scenarios: ${Object.keys(scenarios).length - failed}/${Object.keys(scenarios).length} passed (simulation only).`);
if (failed) process.exitCode = 1;
