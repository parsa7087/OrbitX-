(() => {
'use strict';
const OC = window.OrbitConversation;
const panel = document.getElementById('botPanel');
if (!OC || !panel || window.OrbitConversationEngine) return;

const log = panel.querySelector('.obot-log');
const T = (fa, en) => document.documentElement.lang === 'en' ? en : fa;
const S = {
  wanted: false, starting: false, session: null, sdk: null, generation: 0, attempt: 0,
  muted: false, previewing: false, speaker: true, meter: 0, seen: new Map(),
  agentSpeaking: false,
  suppress: false, pendingVoice: false, reconnectTimer: 0, reconnectAttempts: 0, stableTimer: 0,
  provider: 'elevenlabs', primaryProvider: 'elevenlabs', geminiVoiceKey: '', fallbackStarting: false, fallbackActive: false,
  responseWatchdog: 0, connectWatchdog: 0, lastUserText: '', gemini: null, fallbackAudioContext: null,
  geminiAudioContext: null, geminiInputStream: null, geminiInputPromise: null,
  geminiResumeHandle: '', geminiResumeConflictCount: 0, geminiTransportPreference: 'proxy',
  liveTextStreams: new Map(), completedTextStreams: new Map()
};

const GEMINI_VOICE_PROFILES = Object.freeze({
  // "Sara" is the app's display name; Aoede is the corresponding Gemini Live preset.
  sara: Object.freeze({
    voiceName: 'Aoede', model: 'gemini-4-live',
    voiceNamesByModel: Object.freeze({ 'gemini-4-live': 'Aoede', 'gemini-3.8-live': 'Aoede', 'gemini-live-1': 'Fola' })
  }),
  myriam: Object.freeze({
    voiceName: 'Sulafat', model: 'gemini-4-live',
    voiceNamesByModel: Object.freeze({ 'gemini-4-live': 'Sulafat', 'gemini-3.8-live': 'Sulafat', 'gemini-live-1': 'Fola' })
  }),
  javid: Object.freeze({
    voiceName: 'Achird', model: 'gemini-4-live',
    voiceNamesByModel: Object.freeze({ 'gemini-4-live': 'Achird', 'gemini-3.8-live': 'Achird', 'gemini-live-1': 'Puck' })
  }),
  kasra: Object.freeze({
    voiceName: 'Algieba', model: 'gemini-4-live',
    voiceNamesByModel: Object.freeze({ 'gemini-4-live': 'Algieba', 'gemini-3.8-live': 'Algieba', 'gemini-live-1': 'Charon' })
  })
});
function getGeminiVoiceSelection(profile, configuredModel) {
  const preferredModel = String(configuredModel || '').trim();
  if (!profile) return { model: preferredModel || 'gemini-4-live', voiceName: '' };
  const mappedVoice = preferredModel ? profile.voiceNamesByModel?.[preferredModel] : '';
  if (mappedVoice) return { model: preferredModel, voiceName: String(mappedVoice) };
  return {
    model: String(profile.model || 'gemini-4-live'),
    voiceName: String(profile.voiceName || '')
  };
}
const RECONNECT_DELAYS = [900, 1800, 3600, 6500, 11000, 18000];
const MAX_RECONNECT_ATTEMPTS = RECONNECT_DELAYS.length;

let geminiStatusPromise = null;
let geminiStatusCache = null;
let geminiStatusCachedAt = 0;
let voiceStartTask = null;
const MAX_PENDING_AUDIO_BYTES = 32 * 1024;
const MAX_SUSPENDED_AUDIO_CHARS = 2 * 1024 * 1024; // about 30 s of 24 kHz PCM
const GEMINI_HEARTBEAT_INTERVAL_MS = 12000;
const GEMINI_HEARTBEAT_TIMEOUT_MS = 30000;
const GEMINI_RESPONSE_STALL_TIMEOUT_MS = 35000;
const GEMINI_AUDIO_OUTPUT_STALL_TIMEOUT_MS = 18000;
const GEMINI_AUDIO_CAPTURE_TIMEOUT_MS = 20000;
const GEMINI_AUDIO_BACKPRESSURE_TIMEOUT_MS = 8000;
const GEMINI_HEALTH_POLL_MS = 4000;
const LATE_TRANSCRIPT_WINDOW_MS = 1500;
const FOREGROUND_RECOVERY_MIN_HIDDEN_MS = 12000;
const FOREGROUND_RECOVERY_COOLDOWN_MS = 45000;
let voiceHiddenAt = 0;
let lastForegroundRecoveryAt = 0;

const voiceDiagEvents = [];
let voiceDiagConnection = '';
function diagVoice(event, data = {}) {
  const entry = {
    at: Math.round(performance.now()), event, provider: S.provider,
    connectionId: S.gemini?.connectionId || voiceDiagConnection,
    audioContext: S.gemini?.audioContext?.state || '', socket: S.gemini?.socket?.readyState ?? null,
    reconnects: S.reconnectAttempts, ...data
  };
  voiceDiagEvents.push(entry);
  if (voiceDiagEvents.length > 400) voiceDiagEvents.shift();
  if (!['first_input', 'first_text', 'first_audio_chunk', 'input_transcript'].includes(event)) console.info('[ORBIT X][diag]', entry);
  reportVoiceDiag(entry);
}
let voiceDiagSentAt = [];
function reportVoiceDiag(entry) {
  const now = Date.now();
  voiceDiagSentAt = voiceDiagSentAt.filter(at => now - at < 60000);
  if (voiceDiagSentAt.length >= 30) return;
  voiceDiagSentAt.push(now);
  try {
    void fetch('/api/voice/diagnostics', {
      method: 'POST', credentials: 'same-origin', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...entry, transport: S.gemini?.transport || '' })
    }).catch(() => {});
  } catch (_) {}
}
window.ORBITX_VOICE_DIAG = { export: () => voiceDiagEvents.map(entry => ({ ...entry })) };
function createVoiceTiming(provider) {
  voiceDiagConnection = provider + '-' + Date.now().toString(36);
  return { provider, startedAt: performance.now(), marks: Object.create(null), completed: false };
}
function markVoiceTiming(timing, stage) {
  if (!timing || timing.completed) return;
  timing.marks[stage] = Math.round(performance.now() - timing.startedAt);
}
function completeVoiceTiming(timing) {
  if (!timing || timing.completed) return;
  markVoiceTiming(timing, 'ready');
  timing.completed = true;
  diagVoice('connected', { connectMs: timing.marks.ready });
  console.info('[ORBIT X] voice connection ready', {
    provider: timing.provider,
    totalMs: timing.marks.ready,
    stagesMs: { ...timing.marks }
  });
}
async function getGeminiStatus(force = false) {
  const now = Date.now();
  if (!force && geminiStatusCache && now - geminiStatusCachedAt < 30000) return geminiStatusCache;
  if (geminiStatusPromise) return geminiStatusPromise;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  geminiStatusPromise = (async () => {
    try {
      const response = await fetch('/api/voice/gemini-live/status', {
        credentials: 'same-origin', cache: 'no-store',
        headers: { Accept: 'application/json' }, signal: controller.signal
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(new Error('Gemini Live status request failed.'), {
        code: payload.code || 'GEMINI_STATUS_FAILED'
      });
      geminiStatusCache = payload;
      geminiStatusCachedAt = Date.now();
      return payload;
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw Object.assign(new Error('Gemini Live status timed out.'), { code: 'GEMINI_STATUS_TIMEOUT' });
      }
      throw error;
    } finally {
      window.clearTimeout(timer);
      geminiStatusPromise = null;
    }
  })();
  return geminiStatusPromise;
}
function warmGeminiStatus() {
  void getGeminiStatus().catch(error => {
    console.debug('[ORBIT X] Gemini status prewarm skipped:', String(error?.code || error?.name || 'Error'));
  });
}
function prepareGeminiAudioResources(generation, timing) {
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!window.isSecureContext || !AudioCtor || !navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(Object.assign(new Error('Secure microphone access is required.'), {
      code: 'GEMINI_AUDIO_UNAVAILABLE'
    }));
  }
  let context = S.geminiAudioContext;
  if (!context || context.state === 'closed') {
    context = S.fallbackAudioContext || new AudioCtor({ latencyHint: 'interactive' });
    S.fallbackAudioContext = null;
    S.geminiAudioContext = context;
  }
  let streamPromise;
  const existingTracks = S.geminiInputStream?.getAudioTracks?.() || [];
  if (existingTracks.some(track => track.readyState === 'live')) {
    streamPromise = Promise.resolve(S.geminiInputStream);
  } else if (S.geminiInputPromise) {
    streamPromise = S.geminiInputPromise;
  } else {
    S.geminiInputPromise = navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    }).then(stream => {
      // Keep an in-flight permission request shareable across a rapid stop/start
      // or voice switch. Each caller still checks its own generation before it can
      // attach the prepared resources to a live WebSocket session.
      if (!S.wanted || S.provider !== 'gemini') {
        stream.getTracks().forEach(track => track.stop());
        throw Object.assign(new Error('Gemini audio preparation was superseded.'), { code: 'GEMINI_START_SUPERSEDED' });
      }
      S.geminiInputStream = stream;
      markVoiceTiming(timing, 'microphone-ready');
      return stream;
    }).finally(() => { S.geminiInputPromise = null; });
    streamPromise = S.geminiInputPromise;
  }
  const contextPromise = context.state === 'suspended' ? context.resume() : Promise.resolve();
  return Promise.all([streamPromise, contextPromise]).then(([stream]) => {
    if (!stream || generation !== S.generation || !S.wanted || S.provider !== 'gemini') {
      throw Object.assign(new Error('Gemini audio preparation was superseded.'), { code: 'GEMINI_START_SUPERSEDED' });
    }
    markVoiceTiming(timing, 'audio-resources-ready');
    return { stream, context };
  });
}
function releaseGeminiAudioResources() {
  const stream = S.geminiInputStream;
  S.geminiInputStream = null;
  if (stream) {
    try { stream.getTracks().forEach(track => track.stop()); } catch (_) {}
  }
  const context = S.geminiAudioContext;
  S.geminiAudioContext = null;
  if (context && context.state !== 'closed') {
    try { void context.close(); } catch (_) {}
  }
}

function toast(message) {
  let el = panel.querySelector('.ob-voice-toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'ob-voice-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.style.cssText = 'position:absolute;z-index:95;left:50%;top:calc(env(safe-area-inset-top,0px) + 62px);transform:translateX(-50%);max-width:88%;padding:10px 15px;border-radius:14px;background:rgba(18,22,34,.94);color:#fff;font:500 13px/1.6 inherit;text-align:center;';
    panel.appendChild(el);
  }
  el.textContent = message;
  el.hidden = false;
  clearTimeout(el._timer);
  el._timer = setTimeout(() => { el.hidden = true; }, 4800);
}


function dispatchVoiceMessage(role, text) {
  try { window.dispatchEvent(new CustomEvent('orbitvoice:message', { detail: { role, text } })); } catch (_) {}
}
function dispatchVoiceInterimMessage(role, text, provider) {
  try {
    window.dispatchEvent(new CustomEvent('orbitvoice:interim-message', {
      detail: { role, text, provider: String(provider || ''), interim: true }
    }));
  } catch (_) {}
}
function updateVoiceStream(role, key, text) {
  if (!log) return null;
  const id = String(key || (role + ':active'));
  let stream = S.liveTextStreams.get(id);
  if (stream && stream.node.isConnected === false) {
    S.liveTextStreams.delete(id);
    stream = null;
  }
  if (!stream) {
    const node = document.createElement('div');
    node.className = 'obot-msg ' + (role === 'user' ? 'me' : 'bot') + ' obot-streaming';
    node.dataset.orbitRaw = '';
    node.dataset.orbitStreamKey = id;
    log.appendChild(node);
    stream = { id, role, node, text: '' };
    S.liveTextStreams.set(id, stream);
  }
  const follow = log.scrollHeight - log.clientHeight - log.scrollTop < 160;
  const next = String(text ?? '');
  if (next !== stream.text) {
    stream.text = next;
    stream.node.dataset.orbitRaw = next;
    stream.node.textContent = next;
    if (follow) log.scrollTop = log.scrollHeight;
  }
  return stream;
}
function pruneCompletedTextStreams() {
  const now = Date.now();
  for (const [key, value] of S.completedTextStreams) {
    if (now - value.at > 60000) S.completedTextStreams.delete(key);
  }
  while (S.completedTextStreams.size > 80) {
    S.completedTextStreams.delete(S.completedTextStreams.keys().next().value);
  }
}
function finalizeVoiceStream(role, key, finalText) {
  const id = String(key || (role + ':active'));
  if (!log) {
    S.liveTextStreams.delete(id);
    return null;
  }
  let stream = S.liveTextStreams.get(id);
  if (stream && stream.node.isConnected === false) {
    S.liveTextStreams.delete(id);
    stream = null;
  }
  const text = String(finalText ?? stream?.text ?? '').trim();
  if (!text) {
    if (stream) stream.node.remove();
    S.liveTextStreams.delete(id);
    return null;
  }
  if (!stream) stream = updateVoiceStream(role, id, text);
  if (!stream) return null;
  stream.text = text;
  stream.node.classList.remove('obot-streaming');
  stream.node.dataset.orbitRaw = text;
  if (role === 'assistant' && window.ORBITXMessageRenderer?.render) {
    let rendered = false;
    try { rendered = window.ORBITXMessageRenderer.render(stream.node, text); } catch (_) {}
    if (!rendered) stream.node.textContent = text;
  } else stream.node.textContent = text;
  S.liveTextStreams.delete(id);
  S.seen.set(role + '|' + text, Date.now());
  S.completedTextStreams.set(id, { role, text, node: stream.node, at: Date.now() });
  pruneCompletedTextStreams();
  log.scrollTop = log.scrollHeight;
  dispatchVoiceMessage(role, text);
  return stream;
}
function replaceCompletedVoiceStream(stream, text) {
  const next = String(text || '').trim();
  if (!stream || !next || stream.node.isConnected === false) return false;
  if (stream.text === next) return true;
  stream.text = next;
  stream.at = Date.now();
  stream.node.dataset.orbitRaw = next;
  if (stream.role === 'assistant' && window.ORBITXMessageRenderer?.render) {
    let rendered = false;
    try { rendered = window.ORBITXMessageRenderer.render(stream.node, next); } catch (_) {}
    if (!rendered) stream.node.textContent = next;
  } else stream.node.textContent = next;
  S.seen.set(stream.role + '|' + next, Date.now());
  dispatchVoiceMessage(stream.role, next);
  return true;
}
function finalizeActiveVoiceStreams() {
  for (const [key, stream] of [...S.liveTextStreams]) {
    finalizeVoiceStream(stream.role, key, stream.text);
  }
}
function handleAgentChatResponsePart(part) {
  if (!part || typeof part !== 'object') return;
  const responseId = String(part.response_id || '').trim();
  if (!responseId) return;
  const key = 'elevenlabs:assistant:' + responseId;
  const type = String(part.type || '').toLowerCase();
  if (type === 'start') {
    // The model has begun producing a reply; do not trigger the no-reply fallback.
    clearReplyWatchdog();
    diagVoice('first_text');
    if (!S.agentSpeaking) {
      const generation = S.generation;
      const attemptId = S.attempt;
      S.audioWatchdog = window.setTimeout(() => {
        S.audioWatchdog = 0;
        if (generation !== S.generation || attemptId !== S.attempt || !S.wanted || S.provider !== 'elevenlabs') return;
        diagVoice('NO_AUDIO');
        console.warn('[ORBIT X] NO_AUDIO: ElevenLabs sent response text but never entered speaking mode.');
        toast(T('متن پاسخ رسید اما صدایی پخش نشد.', 'The reply text arrived but no audio played.'));
      }, GEMINI_AUDIO_OUTPUT_STALL_TIMEOUT_MS);
    }
    const prior = S.liveTextStreams.get(key);
    if (prior) prior.node.remove();
    S.liveTextStreams.delete(key);
    return;
  }
  if (type === 'delta') {
    const delta = String(part.text || '');
    if (!delta) return;
    const current = S.liveTextStreams.get(key)?.text || '';
    updateVoiceStream('assistant', key, current + delta);
    return;
  }
  if (type === 'stop') finalizeVoiceStream('assistant', key);
}

function addMessage(props) {
  if (!log || !props) return;
  const text = String(props.message || props.text || props.content || '').trim();
  if (!text) return;
  const src = String(props.source || props.role || '').toLowerCase();
  const role = src === 'user' ? 'user' : 'assistant';
  if (role === 'user') {
    S.lastUserText = text;
    if (S.wanted && S.provider === 'elevenlabs') armElevenLabsReplyWatchdog(text);
  } else {
    clearReplyWatchdog();
    S.lastUserText = '';
  }
  if (role === 'user') {
    const pendingUserKey = 'elevenlabs:user:active';
    if (S.liveTextStreams.has(pendingUserKey)) {
      finalizeVoiceStream('user', pendingUserKey, text);
      return;
    }
  } else {
    const responseId = String(props.response_id || props.responseId || '').trim();
    if (responseId) {
      const streamKey = 'elevenlabs:assistant:' + responseId;
      if (S.liveTextStreams.has(streamKey)) {
        finalizeVoiceStream('assistant', streamKey, text);
        return;
      }
      const completed = S.completedTextStreams.get(streamKey);
      if (completed) {
        if (replaceCompletedVoiceStream(completed, text)) return;
        S.completedTextStreams.delete(streamKey);
      }
    }
  }
  const key = role + '|' + text;
  const now = Date.now();
  const previous = S.seen.get(key);
  if (previous && now - previous < 1800) return;
  S.seen.set(key, now);
  if (S.seen.size > 100) {
    for (const [item, at] of S.seen) if (now - at > 30000) S.seen.delete(item);
  }
  const node = document.createElement('div');
  node.className = 'obot-msg ' + (role === 'user' ? 'me' : 'bot');
  node.dataset.orbitRaw = text;
  if (role === 'assistant' && window.ORBITXMessageRenderer?.render) {
    try { window.ORBITXMessageRenderer.render(node, text); }
    catch (_) { node.textContent = text; }
    if (!node.textContent) node.textContent = text;
  } else node.textContent = text;
  log.appendChild(node);
  log.scrollTop = log.scrollHeight;
  dispatchVoiceMessage(role, text);
}

const setState = mode => { try { OC.setState(mode || ''); } catch (_) {} };

function closeUi() {
  if (!OC.isActive()) return;
  S.suppress = true;
  try { OC.stop(); } catch (_) {}
  S.suppress = false;
}

let sdkPromise = null;
function loadSdk() {
  if (S.sdk) return Promise.resolve(S.sdk);
  if (sdkPromise) return sdkPromise;
  sdkPromise = (async () => {
    let last;
    for (const url of ['https://esm.sh/@elevenlabs/client@1.45.0', 'https://cdn.jsdelivr.net/npm/@elevenlabs/client@1.45.0/+esm']) {
      try {
        const module = await import(url);
        if (module?.Conversation?.startSession) {
          S.sdk = module;
          return module;
        }
      } catch (error) { last = error; }
    }
    throw last || new Error('SDK_NOT_AVAILABLE');
  })().catch(error => {
    sdkPromise = null;
    throw error;
  });
  return sdkPromise;
}

async function fetchVoiceToken(voiceKey, transport = 'webrtc') {
  const memoryBridge = window.ORBITAI_CHAT_MEMORY;
  // The current conversation ID is already available synchronously in the bridge.
  // Do not block voice startup on the Neon identity/bootstrap round trip. The chat
  // route safely rebinds a deleted conversation before persisting the voice turn.
  const conversationId = typeof memoryBridge?.conversationId === 'function' ? memoryBridge.conversationId() : '';
  const params = new URLSearchParams();
  if (conversationId) params.set('conversationId', conversationId);
  if (voiceKey) params.set('voice', voiceKey);
  params.set('transport', transport === 'websocket' ? 'websocket' : 'webrtc');
  const suffix = params.toString() ? '?' + params.toString() : '';
  // Issuing the real conversation token is the live ElevenLabs preflight.
  // Do not make a second probe request that could waste quota or add latency.
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch('/api/voice/token' + suffix, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    const payload = await response.json().catch(() => ({}));
    const credential = transport === 'websocket' ? payload.signedUrl : payload.token;
    if (!response.ok || typeof credential !== 'string' || !credential) {
      const error = new Error(payload.error || 'VOICE_TOKEN_FAILED');
      error.code = payload.code || 'VOICE_TOKEN_FAILED';
      throw error;
    }
    return credential;
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw Object.assign(new Error('ElevenLabs preflight timed out.'), { code: 'VOICE_PREFLIGHT_TIMEOUT' });
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

let voiceCatalogReady = false;
let voicesLoadPromise = null;
function loadVoices() {
  if (voiceCatalogReady) return Promise.resolve(true);
  if (voicesLoadPromise) return voicesLoadPromise;
  OC.setVoicesState('loading');
  const task = (async () => {
    try {
      const response = await fetch('/api/voice/voices', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const payload = await response.json();
      const voices = (Array.isArray(payload.voices) ? payload.voices : [])
        .filter(voice => voice && voice.available === true && voice.providerVerified === true);
      OC.setVoices(voices.map(voice => ({
        id: voice.id,
        name: voice.name,
        desc: voice.desc,
        descEn: voice.descEn,
        provider: voice.provider || 'elevenlabs',
        preview: voice.preview
      })));
      OC.setVoicesState(voices.length ? 'ready' : 'error');
      voiceCatalogReady = voices.length > 0;
      return voiceCatalogReady;
    } catch (error) {
      console.warn('[ORBIT X] voice list could not be loaded:', String(error?.name || 'Error'));
      OC.setVoicesState('error');
      return false;
    }
  })();
  const tracked = task.finally(() => {
    if (voicesLoadPromise === tracked) voicesLoadPromise = null;
  });
  voicesLoadPromise = tracked;
  return tracked;
}
window.addEventListener('orbitx:conversation-voices-retry', loadVoices);

let botVoicePrewarmPromise = null;
function prewarmOnBotEntry() {
  if (botVoicePrewarmPromise) return botVoicePrewarmPromise;
  botVoicePrewarmPromise = Promise.allSettled([getGeminiStatus(), loadVoices()]).then(results => {
    const failures = results.filter(result => result.status === 'rejected').length;
    if (failures) console.debug('[ORBIT X] bot voice prewarm completed with recoverable failures:', failures);
    return results;
  });
  return botVoicePrewarmPromise;
}
function watchBotEntryForVoicePrewarm() {
  if (panel.classList.contains('active')) {
    void prewarmOnBotEntry();
    return;
  }
  if (typeof MutationObserver !== 'function') return;
  const observer = new MutationObserver(() => {
    if (!panel.classList.contains('active')) return;
    observer.disconnect();
    void prewarmOnBotEntry();
  });
  observer.observe(panel, { attributes: true, attributeFilter: ['class'] });
}
watchBotEntryForVoicePrewarm();

async function applyMic() {
  if (!S.session) return;
  try { await S.session.setMicMuted(S.muted || S.previewing); } catch (_) {}
}
async function applySpeaker() {
  if (!S.session) return;
  try { await S.session.setVolume({ volume: S.speaker ? 1 : 0 }); } catch (_) {}
}
function stopMeter() {
  clearInterval(S.meter);
  S.meter = 0;
  try { OC.setLevel(0); OC.setOutputLevel(0); } catch (_) {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    voiceHiddenAt = performance.now();
    return;
  }
  const hiddenAt = voiceHiddenAt;
  voiceHiddenAt = 0;
  if (!hiddenAt) return;
  const hiddenMs = performance.now() - hiddenAt;
  if (hiddenMs < FOREGROUND_RECOVERY_MIN_HIDDEN_MS ||
      Date.now() - lastForegroundRecoveryAt < FOREGROUND_RECOVERY_COOLDOWN_MS ||
      !S.wanted || S.provider !== 'elevenlabs' || !S.session ||
      S.starting || S.reconnectTimer || !OC.isActive()) return;
  const expectedGeneration = S.generation;
  const expectedSession = S.session;
  window.setTimeout(() => {
    if (document.visibilityState === 'hidden' || !S.wanted ||
        S.generation !== expectedGeneration || S.session !== expectedSession ||
        S.provider !== 'elevenlabs' || S.starting || !OC.isActive()) return;
    lastForegroundRecoveryAt = Date.now();
    console.warn('[ORBIT X] restoring ElevenLabs session after mobile background suspension:', {
      hiddenMs: Math.round(hiddenMs)
    });
    void restartForVoice();
  }, 750);
});

function startMeter(session) {
  stopMeter();
  let busy = false;
  S.meter = setInterval(async () => {
    if (busy || S.session !== session) return;
    busy = true;
    try {
      const input = Number(await Promise.resolve(session.getInputVolume?.() ?? 0)) || 0;
      const output = Number(await Promise.resolve(session.getOutputVolume?.() ?? 0)) || 0;
      if (S.session !== session) return;
      OC.setLevel(S.muted ? 0 : Math.min(1, Math.max(0, input)));
      OC.setOutputLevel(S.speaker ? Math.min(1, Math.max(0, output)) : 0);
    } catch (_) {
      try { OC.setLevel(0); OC.setOutputLevel(0); } catch (_) {}
    } finally { busy = false; }
  }, 40);
}


function clearReplyWatchdog() {
  if (S.responseWatchdog) window.clearTimeout(S.responseWatchdog);
  S.responseWatchdog = 0;
  if (S.audioWatchdog) window.clearTimeout(S.audioWatchdog);
  S.audioWatchdog = 0;
}
function clearConnectionWatchdog() {
  if (S.connectWatchdog) window.clearTimeout(S.connectWatchdog);
  S.connectWatchdog = 0;
}
function armElevenLabsReplyWatchdog(text) {
  clearReplyWatchdog();
  if (!text || S.provider !== 'elevenlabs' || !S.wanted) return;
  S.responseWatchdog = window.setTimeout(() => {
    S.responseWatchdog = 0;
    if (S.provider !== 'elevenlabs' || !S.wanted || S.lastUserText !== text) return;
    if (S.fallbackActive) {
      console.warn('[ORBIT X] ElevenLabs fallback did not answer before the reply deadline.');
      scheduleReconnect(S.generation, { reason: 'error' });
    } else {
      void activateGeminiFallback('elevenlabs_reply_timeout', text);
    }
  }, 8000);
}
function prepareFallbackAudio() {
  if (S.fallbackAudioContext || S.provider === 'gemini') return;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return;
  try {
    S.fallbackAudioContext = new AudioCtor({ latencyHint: 'interactive' });
    void S.fallbackAudioContext.resume().catch(() => {});
  } catch (_) {
    S.fallbackAudioContext = null;
  }
}
function mergeTranscript(current, next) {
  const a = String(current || '').trim();
  const b = String(next || '').trim();
  if (!b) return a;
  if (!a) return b;
  if (b.startsWith(a)) return b;
  if (a.startsWith(b)) return a;
  const left = a.match(/\S+/gu) || [];
  const right = b.match(/\S+/gu) || [];
  const key = value => String(value).toLocaleLowerCase()
    .replace(/[\p{P}\p{S}]/gu, '')
    .replace(/[\s\u200c]+/gu, '');
  const maxOverlap = Math.min(12, left.length, right.length);
  for (let size = maxOverlap; size > 0; size--) {
    let matches = true;
    for (let i = 0; i < size; i++) {
      if (key(left[left.length - size + i]) !== key(right[i])) { matches = false; break; }
    }
    if (matches) {
      const remainder = right.slice(size).join(' ');
      return remainder ? a + ' ' + remainder : a;
    }
  }
  return a + ' ' + b;
}
function updateGeminiInputTranscript(state, content) {
  const finalText = String(content?.inputTranscription?.text || '').trim();
  const interimText = String(content?.interimInputTranscription?.text || '').trim();

  // Interim hypotheses are snapshots that can be revised on every audio frame.
  // Never append one interim snapshot to the previous snapshot.
  if (finalText) {
    state.inputFinalText = mergeTranscript(state.inputFinalText, finalText);
    state.inputInterimText = '';
  } else if (interimText) {
    state.inputInterimText = interimText;
  }

  const previousText = String(state.inputText || '');
  state.inputText = state.inputInterimText
    ? mergeTranscript(state.inputFinalText, state.inputInterimText)
    : String(state.inputFinalText || '');
  if (state.inputText && state.inputText !== previousText && !state.seededUserText) {
    dispatchVoiceInterimMessage('user', state.inputText, 'gemini');
  }
  return state.inputText;
}

function recentConversationContext(pendingText) {
  if (!log) return '';
  const items = Array.from(log.querySelectorAll('.obot-msg.me, .obot-msg.bot'))
    .map(node => ({
      role: node.classList.contains('me') ? 'user' : 'assistant',
      text: String(node.innerText || node.textContent || '').trim().slice(-900)
    }))
    .filter(item => item.text)
    .slice(-10);
  const pending = String(pendingText || '').trim();
  if (pending && items.length) {
    const last = items[items.length - 1];
    if (last.role === 'user') items.pop();
  }
  return items.map(item => (item.role === 'user' ? 'کاربر: ' : 'دستیار: ') + item.text).join('\n').slice(-5000);
}
function makeGeminiSystemInstruction(pendingText) {
  const isEnglish = document.documentElement.lang === 'en';
  const base = isEnglish
    ? 'You are ORBIT X, a helpful real-time voice assistant. Continue the existing conversation naturally. Listen carefully to the exact words the user says. Preserve names, numbers, technical terms, and mixed Persian-English phrases; do not silently substitute or guess unclear words. Ask a brief clarification when a key word is genuinely unclear. Be accurate, concise when appropriate, and never claim to have used tools you did not use. Speak in the language the user uses.'
    : 'تو دستیار صوتی ORBIT X هستی. مکالمه را طبیعی و پیوسته ادامه بده. زبان پیش‌فرض فارسی معیار ایران است و ممکن است کاربر واژه‌های انگلیسی را میان جملهٔ فارسی به کار ببرد. به واژه‌های دقیق گفته‌شده، نام‌ها، عددها، اصطلاحات فنی و عبارت‌های ریاضی توجه کن؛ آن‌ها را خودسرانه جایگزین یا ترجمه نکن. اگر یک واژهٔ مهم واقعاً نامفهوم بود، به‌جای حدس‌زدن کوتاه سؤال کن. اگر پاسخ قبلی در دسترس نیست، صادقانه بگو و از ادعای استفاده از ابزار یا حافظه‌ای که در این اتصال نداری خودداری کن.';
  const context = recentConversationContext(pendingText);
  return context ? base + '\n\nزمینهٔ اخیر گفت‌وگو (برای حفظ پیوستگی):\n' + context : base;
}
const GEMINI_TARGET_AUDIO_FRAMES_PER_SECOND = 48;
const GEMINI_SCRIPT_PROCESSOR_BUFFER_SIZES = Object.freeze([
  256, 512, 1024, 2048, 4096, 8192, 16384
]);

// Keep realtime frame traffic comfortably below the proxy's 60-message/second
// guard, independent of the microphone AudioContext's native sample rate.
function getGeminiProcessorBufferSize(sampleRate) {
  const rate = Number(sampleRate);
  if (!Number.isFinite(rate) || rate <= 0) return 1024;
  const minimumSamples = rate / GEMINI_TARGET_AUDIO_FRAMES_PER_SECOND;
  return GEMINI_SCRIPT_PROCESSOR_BUFFER_SIZES.find(size => size >= minimumSamples)
    || GEMINI_SCRIPT_PROCESSOR_BUFFER_SIZES[GEMINI_SCRIPT_PROCESSOR_BUFFER_SIZES.length - 1];
}

const RESAMPLER_RADIUS = 8;
const RESAMPLER_PHASES = 256;
const geminiResamplerKernels = new Map();

function getGeminiResamplerKernel(inputRate) {
  const rate = Math.round(Number(inputRate));
  const cached = geminiResamplerKernels.get(rate);
  if (cached) return cached;
  const ratio = rate / 16000;
  const cutoff = Math.min(0.499, 8000 / rate);
  const coefficients = new Array(RESAMPLER_PHASES);
  const sums = new Float64Array(RESAMPLER_PHASES);
  const pi = Math.PI;
  for (let phase = 0; phase < RESAMPLER_PHASES; phase++) {
    const fraction = phase / RESAMPLER_PHASES;
    const taps = new Float64Array(RESAMPLER_RADIUS * 2 + 1);
    let total = 0;
    for (let tap = 0; tap < taps.length; tap++) {
      const distance = (tap - RESAMPLER_RADIUS) - fraction;
      const x = 2 * cutoff * distance;
      const sinc = Math.abs(x) < 1e-8 ? 1 : Math.sin(pi * x) / (pi * x);
      const window = 0.54 + 0.46 * Math.cos(pi * distance / (RESAMPLER_RADIUS + 1));
      const weight = 2 * cutoff * sinc * window;
      taps[tap] = weight;
      total += weight;
    }
    coefficients[phase] = taps;
    sums[phase] = total;
  }
  const kernel = { ratio, coefficients, sums };
  if (geminiResamplerKernels.size >= 8) geminiResamplerKernels.delete(geminiResamplerKernels.keys().next().value);
  geminiResamplerKernels.set(rate, kernel);
  return kernel;
}

function resampleTo16k(input, inputRate) {
  const rate = Number(inputRate);
  const ratio = rate / 16000;
  if (!input || !input.length || !Number.isFinite(ratio) || ratio <= 0) return new Float32Array(0);
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(outputLength);
  if (ratio >= 1) {
    const kernel = getGeminiResamplerKernel(rate);
    const radius = RESAMPLER_RADIUS;
    for (let i = 0; i < outputLength; i++) {
      const center = i * kernel.ratio;
      let base = Math.floor(center);
      let phase = Math.round((center - base) * RESAMPLER_PHASES);
      if (phase === RESAMPLER_PHASES) {
        base++;
        phase = 0;
      }
      const weights = kernel.coefficients[phase];
      let weighted = 0;
      if (base >= radius && base + radius < input.length) {
        for (let tap = 0; tap < weights.length; tap++) {
          weighted += input[base + tap - radius] * weights[tap];
        }
        output[i] = weighted / kernel.sums[phase];
      } else {
        let weightTotal = 0;
        for (let tap = 0; tap < weights.length; tap++) {
          const index = base + tap - radius;
          if (index < 0 || index >= input.length) continue;
          const weight = weights[tap];
          weighted += input[index] * weight;
          weightTotal += weight;
        }
        output[i] = weightTotal
          ? weighted / weightTotal
          : input[Math.min(input.length - 1, Math.max(0, Math.round(center)))];
      }
    }
    return output;
  }
  for (let i = 0; i < outputLength; i++) {
    const position = i * ratio;
    const left = Math.min(input.length - 1, Math.floor(position));
    const right = Math.min(input.length - 1, left + 1);
    const fraction = position - left;
    output[i] = input[left] + (input[right] - input[left]) * fraction;
  }
  return output;
}

function pcmToBase64(input, inputRate) {
  const samples = resampleTo16k(input, inputRate);
  if (!samples.length) return '';
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
  }
  let binary = '';
  const block = 0x8000;
  for (let i = 0; i < bytes.length; i += block) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(bytes.length, i + block)));
  }
  return window.btoa(binary);
}
function disposeGeminiState(state) {
  if (!state || state.disposed) return;
  state.disposed = true;
  state.manual = true;
  if (state.turnTimer) window.clearTimeout(state.turnTimer);
  if (state.setupTimer) window.clearTimeout(state.setupTimer);
  if (state.goAwayTimer) window.clearTimeout(state.goAwayTimer);
  state.goAwayPending = null;
  clearGeminiHealthMonitor(state);
  if (state.processor) state.processor.onaudioprocess = null;
  for (const source of state.sources || []) {
    try { source.stop(); } catch (_) {}
    try { source.disconnect(); } catch (_) {}
  }
  if (!state.sharedAudioResources && state.inputStream) {
    try { state.inputStream.getTracks().forEach(track => track.stop()); } catch (_) {}
  }
  for (const node of [state.inputSource, state.processor, state.silentGain, state.outputGain]) {
    try { node && node.disconnect(); } catch (_) {}
  }
  if (state.socket && state.socket.readyState < 2) {
    try { state.socket.close(1000, 'ORBIT X session ended'); } catch (_) {}
  }
  if (!state.sharedAudioResources && state.audioContext && state.audioContext.state !== 'closed') {
    try { void state.audioContext.close(); } catch (_) {}
  }
}

async function persistGeminiVoiceMessages(state, messages) {
  if (!Array.isArray(messages) || !messages.length || !state || state.disposed) return;
  state.persistence = (state.persistence || Promise.resolve()).then(async () => {
    let bridge = window.ORBITAI_CHAT_MEMORY;
    for (let attempt = 0; !bridge && attempt < 12; attempt++) {
      await new Promise(resolve => window.setTimeout(resolve, 150));
      bridge = window.ORBITAI_CHAT_MEMORY;
    }
    if (!bridge || typeof bridge.conversationId !== 'function') return;
    if (bridge.ready) await Promise.resolve(bridge.ready);
    const conversationId = String(bridge.conversationId() || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(conversationId)) return;
    const response = await fetch('/api/voice/gemini-live/transcript', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ conversationId, messages })
    });
    if (!response.ok) throw new Error('Neon voice transcript sync failed: ' + response.status);
  }).catch(error => {
    console.warn('[ORBIT X] Gemini voice transcript persistence unavailable:', String(error?.name || 'Error'));
  });
}
function commitGeminiTranscripts(state) {
  if (!state || state.disposed) return;
  const inputText = String(state.inputText || '').trim();
  const outputText = String(state.outputText || '').trim();
  const seeded = String(state.seededUserText || '').trim();
  const canonicalUserText = seeded || inputText;
  if (inputText && !seeded) {
    finalizeVoiceStream('user', state.inputStreamKey || ('gemini:' + state.generation + ':user:final'), inputText);
  }
  if (outputText && outputText !== state.lastCommittedOutput) {
    finalizeVoiceStream('assistant', state.outputStreamKey || ('gemini:' + state.generation + ':assistant:final'), outputText);
    state.lastCommittedOutput = outputText;
  }
  if (outputText) S.lastUserText = '';
  else if (inputText) S.lastUserText = inputText;
  const persisted = [];
  if (canonicalUserText) persisted.push({ role: 'user', content: canonicalUserText });
  if (outputText) persisted.push({ role: 'assistant', content: outputText });
  if (persisted.length) void persistGeminiVoiceMessages(state, persisted);
  state.seededUserText = '';
  state.inputText = '';
  state.inputFinalText = '';
  state.inputInterimText = '';
  state.outputText = '';
  state.inputStreamKey = '';
  state.outputStreamKey = '';
}
function scheduleGeminiTranscriptCommit(state) {
  if (!state.turnComplete) return;
  if (state.turnTimer) window.clearTimeout(state.turnTimer);
  state.turnTimer = window.setTimeout(() => {
    state.turnTimer = 0;
    commitGeminiTranscripts(state);
  }, 400);
}
function flushGeminiPlayback(state) {
  if (!state) return;
  for (const source of state.sources) {
    try { source.stop(); } catch (_) {}
    try { source.disconnect(); } catch (_) {}
  }
  state.sources.clear();
  state.playhead = 0;
  state.outputLevel = 0;
  if (state.pendingOutputAudio) state.pendingOutputAudio.length = 0;
}
function drainGeminiPendingAudio(state) {
  if (state.drainingAudio || state.audioContext?.state !== 'running' || !state.pendingOutputAudio?.length) return;
  state.drainingAudio = true;
  try {
    for (const chunk of state.pendingOutputAudio.splice(0)) queueGeminiAudio(state, chunk);
  } finally { state.drainingAudio = false; }
}
function queueGeminiAudio(state, base64Data) {
  if (!state || state.disposed || !state.audioContext || !state.outputGain) return;
  if (state.audioContext.state !== 'running') {
    const pending = state.pendingOutputAudio || (state.pendingOutputAudio = []);
    pending.push(base64Data);
    let size = pending.reduce((total, chunk) => total + String(chunk).length, 0);
    while (size > MAX_SUSPENDED_AUDIO_CHARS && pending.length > 1) {
      size -= String(pending.shift()).length;
      diagVoice('audio_dropped', { queued: pending.length });
    }
    requestGeminiAudioResume(state, performance.now());
    return;
  }
  drainGeminiPendingAudio(state);
  let binary;
  try { binary = window.atob(String(base64Data || '')); } catch (_) { return; }
  if (!binary || binary.length < 2) return;
  const sampleCount = Math.floor(binary.length / 2);
  const bytes = new Uint8Array(sampleCount * 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const buffer = state.audioContext.createBuffer(1, sampleCount, 24000);
  const channel = buffer.getChannelData(0);
  let squares = 0;
  for (let i = 0; i < sampleCount; i++) {
    const value = view.getInt16(i * 2, true) / 32768;
    channel[i] = value;
    squares += value * value;
  }
  state.outputLevel = Math.min(1, Math.sqrt(squares / Math.max(1, sampleCount)) * 3);
  const source = state.audioContext.createBufferSource();
  source.buffer = buffer;
  source.connect(state.outputGain);
  state.sources.add(source);
  const now = state.audioContext.currentTime;
  const startAt = Math.max(now + 0.025, state.playhead || 0);
  state.playhead = startAt + buffer.duration;
  source.onended = () => {
    state.sources.delete(source);
    try { source.disconnect(); } catch (_) {}
    if (!state.sources.size && !state.disposed && S.provider === 'gemini') {
      state.outputLevel = 0;
      setState('listening');
    }
    if (state.goAwayPending && state.turnComplete && !state.sources.size) state.goAwayPending();
  };
  setState('speaking');
  state.turnChunks = (state.turnChunks || 0) + 1;
  try {
    source.start(startAt);
    if (state.turnChunks === 1) diagVoice('playback_start', { startsInMs: Math.round((startAt - now) * 1000) });
  } catch (_) {
    state.sources.delete(source);
    diagVoice('playback_failed');
  }
}
function sendGeminiAudioStreamEnd(state) {
  if (!state || state.disposed || !state.setupComplete || state.audioStreamEnded ||
      !state.socket || state.socket.readyState !== WebSocket.OPEN) return false;
  try {
    state.socket.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    state.audioStreamEnded = true;
    return true;
  } catch (_) {
    console.warn('[ORBIT X] Gemini audio-stream end marker could not be sent.');
    return false;
  }
}

async function initializeGeminiAudio(state, resources) {
  if (!resources?.stream || !resources?.context) {
    throw Object.assign(new Error('Audio capture is not supported.'), { code: 'GEMINI_AUDIO_UNAVAILABLE' });
  }
  const context = resources.context;
  state.inputStream = resources.stream;
  state.audioContext = context;
  state.sharedAudioResources = true;
  if (context.state === 'suspended') await context.resume();
  state.outputGain = context.createGain();
  state.outputGain.gain.value = S.speaker ? 1 : 0;
  state.outputGain.connect(context.destination);
  state.inputSource = context.createMediaStreamSource(state.inputStream);
  const processorBufferSize = getGeminiProcessorBufferSize(context.sampleRate);
  state.processor = context.createScriptProcessor(processorBufferSize, 1, 1);
  console.info('[ORBIT X] Gemini microphone capture configured:', {
    sampleRateHz: context.sampleRate,
    processorBufferSamples: processorBufferSize,
    frameDurationMs: Math.round(processorBufferSize / context.sampleRate * 1000 * 10) / 10,
    estimatedFramesPerSecond: Math.round(context.sampleRate / processorBufferSize * 10) / 10,
    inputMimeType: 'audio/pcm;rate=16000'
  });
  state.silentGain = context.createGain();
  state.silentGain.gain.value = 0;
  state.inputSource.connect(state.processor);
  state.processor.connect(state.silentGain);
  state.silentGain.connect(context.destination);
  state.lastCaptureFrameAt = performance.now();
  state.lastAudioFrameAt = performance.now();
  state.backpressureSinceAt = 0;
  state.lastBackpressureWarningAt = 0;
  state.processor.onaudioprocess = event => {
    if (state.disposed || !state.setupComplete || !state.socket || state.socket.readyState !== WebSocket.OPEN) return;
    const frameNow = performance.now();
    state.lastCaptureFrameAt = frameNow;
    const bufferedBytes = Number(state.socket.bufferedAmount) || 0;
    if (S.muted || S.previewing) {
      state.inputLevel = 0;
      state.backpressureSinceAt = 0;
      sendGeminiAudioStreamEnd(state);
      return;
    }
    state.audioStreamEnded = false;
    if (bufferedBytes > MAX_PENDING_AUDIO_BYTES) {
      state.inputLevel = 0;
      if (!state.backpressureSinceAt) state.backpressureSinceAt = frameNow;
      if (!state.lastBackpressureWarningAt || frameNow - state.lastBackpressureWarningAt > 5000) {
        state.lastBackpressureWarningAt = frameNow;
        console.warn('[ORBIT X] Gemini Live audio backpressure; dropping stale frames to keep speech realtime.', {
          bufferedBytes,
          pressureMs: Math.round(frameNow - state.backpressureSinceAt)
        });
      }
      return;
    }
    state.backpressureSinceAt = 0;
    const input = event.inputBuffer.getChannelData(0);
    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
    state.inputLevel = Math.min(1, Math.sqrt(sum / Math.max(1, input.length)) * 3);
    const data = pcmToBase64(input, context.sampleRate);
    if (!data) return;
    try {
      state.socket.send(JSON.stringify({
        realtimeInput: {
          audio: { mimeType: 'audio/pcm;rate=16000', data }
        }
      }));
      state.lastAudioFrameAt = frameNow;
      if (!state.sentFirstInput) {
        state.sentFirstInput = true;
        diagVoice('first_input');
      }
    } catch (_) {
      recoverGeminiSession(state, Object.assign(new Error('Gemini Live audio frame could not be sent.'), {
        code: 'GEMINI_AUDIO_SEND_FAILED'
      }));
    }
  };
  state.inputStream.getAudioTracks().forEach(track => { track.enabled = !S.muted && !S.previewing; });
}

function clearGeminiHealthMonitor(state) {
  if (!state) return;
  if (state.healthTimer) window.clearInterval(state.healthTimer);
  state.healthTimer = 0;
  if (state.visibilityHandler) {
    document.removeEventListener('visibilitychange', state.visibilityHandler);
    state.visibilityHandler = null;
  }
}

function requestGeminiAudioResume(state, now = performance.now()) {
  const context = state?.audioContext;
  if (!context || context.state === 'running' || context.state === 'closed' || state.disposed) return;
  if (!state.audioContextSuspendedAt) state.audioContextSuspendedAt = now;
  const lastAttempt = Number(state.lastAudioResumeAttemptAt) || 0;
  if (!state.audioResumePromise && now - lastAttempt >= 4000) {
    state.lastAudioResumeAttemptAt = now;
    state.audioResumePromise = Promise.resolve()
      .then(() => new Promise((resolve, reject) => {
        // resume() can stay pending without a user gesture; do not block later attempts.
        const timer = window.setTimeout(() => reject(Object.assign(new Error('resume timed out'), { name: 'ResumeTimeout' })), 3000);
        context.resume().then(resolve, reject).finally(() => window.clearTimeout(timer));
      }))
      .then(() => {
        if (state.disposed || context.state !== 'running') return;
        state.audioContextSuspendedAt = 0;
        drainGeminiPendingAudio(state);
      })
      .catch(error => {
        console.warn('[ORBIT X] Gemini output AudioContext resume failed:', String(error?.name || 'Error'));
      })
      .finally(() => { state.audioResumePromise = null; });
  }
}

function sendGeminiHeartbeat(state, now = performance.now()) {
  if (!state || state.disposed || !state.setupComplete || !state.socket || state.socket.readyState !== WebSocket.OPEN) return false;
  if (state.transport === 'direct') {
    state.nextHeartbeatAt = now + GEMINI_HEARTBEAT_INTERVAL_MS;
    return true;
  }
  if (state.heartbeatPendingSeq) return true;
  const seq = (Number(state.heartbeatSeq) || 0) + 1;
  state.heartbeatSeq = seq;
  state.heartbeatPendingSeq = seq;
  state.heartbeatSentAt = now;
  state.nextHeartbeatAt = now + GEMINI_HEARTBEAT_INTERVAL_MS;
  try {
    state.socket.send(JSON.stringify({ orbitx: { type: 'ping', seq } }));
    return true;
  } catch (_) {
    recoverGeminiSession(state, Object.assign(new Error('Gemini Live heartbeat could not be sent.'), {
      code: 'GEMINI_UPSTREAM_HEARTBEAT_FAILED'
    }));
    return false;
  }
}

function getGeminiAudioHealthFailure(state, now) {
  const captureAt = Number(state?.lastCaptureFrameAt) || 0;
  if (!captureAt || now - captureAt > GEMINI_AUDIO_CAPTURE_TIMEOUT_MS) return 'GEMINI_AUDIO_CAPTURE_STALLED';
  const pressureAt = Number(state?.backpressureSinceAt) || 0;
  if (pressureAt && now - pressureAt > GEMINI_AUDIO_BACKPRESSURE_TIMEOUT_MS) return 'GEMINI_AUDIO_BACKPRESSURE';
  const sentAt = Number(state?.lastAudioFrameAt) || 0;
  if (!pressureAt && sentAt && now - sentAt > GEMINI_AUDIO_CAPTURE_TIMEOUT_MS) return 'GEMINI_AUDIO_STREAM_STALLED';
  return '';
}

function geminiHealthTick(state) {
  if (!state || state.disposed || state.generation !== S.generation || !S.wanted || S.provider !== 'gemini') return;
  if (!state.socket || state.socket.readyState !== WebSocket.OPEN) {
    recoverGeminiSession(state, Object.assign(new Error('Gemini Live browser socket is no longer open.'), {
      code: 'GEMINI_BROWSER_SOCKET_STALLED'
    }));
    return;
  }
  if (document.visibilityState === 'hidden') {
    state.wasHidden = true;
    state.heartbeatPendingSeq = 0;
    state.heartbeatSentAt = 0;
    state.nextHeartbeatAt = performance.now() + GEMINI_HEARTBEAT_INTERVAL_MS;
    return;
  }
  const now = performance.now();
  if (state.wasHidden) {
    state.wasHidden = false;
    state.heartbeatPendingSeq = 0;
    state.heartbeatSentAt = 0;
    state.lastAudioFrameAt = now;
    state.nextHeartbeatAt = now;
    requestGeminiAudioResume(state, now);
  }

  const track = state.inputStream?.getAudioTracks?.()[0];
  if (track && track.readyState !== 'live') {
    recoverGeminiSession(state, Object.assign(new Error('The microphone track ended.'), {
      code: 'GEMINI_AUDIO_TRACK_ENDED'
    }));
    return;
  }

  const context = state.audioContext;
  if (context?.state === 'closed') {
    recoverGeminiSession(state, Object.assign(new Error('The microphone AudioContext closed unexpectedly.'), {
      code: 'GEMINI_AUDIO_CONTEXT_CLOSED'
    }));
    return;
  }
  drainGeminiPendingAudio(state);
  if (context && context.state !== 'running' && context.state !== 'closed') {
    requestGeminiAudioResume(state, now);
    if (state.audioContextSuspendedAt && now - state.audioContextSuspendedAt > 15000) {
      recoverGeminiSession(state, Object.assign(new Error('The microphone AudioContext remained suspended.'), {
        code: 'GEMINI_AUDIO_CONTEXT_SUSPENDED'
      }));
      return;
    }
  } else {
    state.audioContextSuspendedAt = 0;
    state.lastAudioResumeAttemptAt = 0;
  }

  if (!S.muted && !S.previewing && context?.state === 'running' && now >= (Number(state.foregroundGraceUntil) || 0)) {
    const audioFailure = getGeminiAudioHealthFailure(state, now);
    if (audioFailure) {
      recoverGeminiSession(state, Object.assign(new Error('Gemini realtime audio path became unhealthy.'), {
        code: audioFailure
      }));
      return;
    }
  }

  if (state.audioExpectedAt && now - state.audioExpectedAt > GEMINI_AUDIO_OUTPUT_STALL_TIMEOUT_MS) {
    console.warn('[ORBIT X] Gemini returned response text but no playable audio chunk arrived:', {
      waitedMs: Math.round(now - state.audioExpectedAt), connectionId: state.connectionId || undefined
    });
    state.audioExpectedAt = 0;
    recoverGeminiSession(state, Object.assign(new Error('Gemini audio output stalled after response text.'), {
      code: 'GEMINI_AUDIO_OUTPUT_STALLED'
    }));
    return;
  }

  if (state.responseExpectedAt && now - state.responseExpectedAt > GEMINI_RESPONSE_STALL_TIMEOUT_MS) {
    const pendingText = String(state.responseExpectedText || S.lastUserText || '').trim();
    console.warn('[ORBIT X] Gemini Live response stalled after finalized user speech:', {
      waitedMs: Math.round(now - state.responseExpectedAt),
      hasPendingText: !!pendingText,
      connectionId: state.connectionId || undefined
    });
    state.responseExpectedAt = 0;
    state.responseExpectedText = '';
    recoverGeminiSession(state, Object.assign(new Error('Gemini Live did not respond after finalized user speech.'), {
      code: 'GEMINI_RESPONSE_STALLED'
    }));
    return;
  }

  if (state.heartbeatPendingSeq && state.heartbeatSentAt &&
      now - state.heartbeatSentAt > GEMINI_HEARTBEAT_TIMEOUT_MS) {
    recoverGeminiSession(state, Object.assign(new Error('Gemini Live heartbeat timed out.'), {
      code: 'GEMINI_HEARTBEAT_TIMEOUT'
    }));
    return;
  }
  if (!state.heartbeatPendingSeq && now >= (Number(state.nextHeartbeatAt) || 0)) {
    sendGeminiHeartbeat(state, now);
  }
}

function startGeminiHealthMonitor(state) {
  if (!state || state.disposed || state.healthTimer) return;
  state.lastAudioFrameAt = performance.now();
  state.nextHeartbeatAt = performance.now() + GEMINI_HEARTBEAT_INTERVAL_MS;
  state.visibilityHandler = () => {
    if (state.disposed) return;
    if (document.visibilityState === 'hidden') {
      state.wasHidden = true;
      state.heartbeatPendingSeq = 0;
      state.heartbeatSentAt = 0;
      return;
    }
    const foregroundAt = performance.now();
    state.heartbeatPendingSeq = 0;
    state.heartbeatSentAt = 0;
    state.lastAudioFrameAt = foregroundAt;
    state.lastCaptureFrameAt = foregroundAt;
    state.foregroundGraceUntil = foregroundAt + 8000;
    state.nextHeartbeatAt = foregroundAt;
    requestGeminiAudioResume(state, foregroundAt);
    geminiHealthTick(state);
  };
  document.addEventListener('visibilitychange', state.visibilityHandler);
  state.healthTimer = window.setInterval(() => geminiHealthTick(state), GEMINI_HEALTH_POLL_MS);
}


function handleGeminiServerMessage(state, payload) {
  if (!payload || typeof payload !== 'object') return;
  if (payload.orbitx?.type === 'proxy_error') {
    const error = new Error('Gemini Live proxy error.');
    error.code = String(payload.orbitx.code || 'GEMINI_UPSTREAM_ERROR');
    throw error;
  }
  if (payload.setupComplete) return;
  const content = payload.serverContent || (
    payload.inputTranscription || payload.outputTranscription || payload.interimInputTranscription
      ? {
          inputTranscription: payload.inputTranscription,
          outputTranscription: payload.outputTranscription,
          interimInputTranscription: payload.interimInputTranscription
        }
      : null
  );
  if (!content) return;
  if (content.interrupted) {
    // A high micLevel while audio is queued suggests real barge-in or speaker echo reaching the mic.
    diagVoice('interrupted', { queued: state.sources.size, chunks: state.turnChunks || 0, micLevel: Math.round((state.inputLevel || 0) * 100) });
    state.responseExpectedAt = 0;
    state.responseExpectedText = '';
    state.audioExpectedAt = 0;
    state.audioReceivedForTurn = false;
    state.turnCompletedAt = 0;
    state.turnInterrupted = true;
    state.turnChunks = 0;
    flushGeminiPlayback(state);
    setState('listening');
  }
  const turnJustCompleted = !!state.turnCompletedAt && performance.now() - state.turnCompletedAt < LATE_TRANSCRIPT_WINDOW_MS;
  const hasInputTranscription = !!(content.inputTranscription || content.interimInputTranscription);
  const outputText = content.outputTranscription?.text || '';
  if (hasInputTranscription) {
    if (state.turnComplete) state.turnComplete = false;
    state.inputText = updateGeminiInputTranscript(state, content);
    const finalizedInput = String(content.inputTranscription?.text || '').trim();
    if (finalizedInput) diagVoice('input_transcript');
    // Transcriptions are not ordered against audio: a late one must not arm the stall watchdog.
    if (finalizedInput && !state.seededUserText && !state.audioReceivedForTurn && !turnJustCompleted) {
      state.audioExpectedAt = 0;
      state.audioReceivedForTurn = false;
      state.responseExpectedAt = performance.now();
      state.responseExpectedText = String(state.inputText || finalizedInput).trim();
      if (state.responseExpectedText) S.lastUserText = state.responseExpectedText;
    }
    if (state.inputText && !state.seededUserText) {
      state.inputStreamKey ||= 'gemini:' + state.generation + ':user:' + (++state.streamSequence);
      updateVoiceStream('user', state.inputStreamKey, state.inputText);
    }
    scheduleGeminiTranscriptCommit(state);
  }
  if (outputText) {
    state.responseExpectedAt = 0;
    state.responseExpectedText = '';
    if (!state.audioReceivedForTurn && !state.audioExpectedAt && !turnJustCompleted) {
      state.audioExpectedAt = performance.now();
      diagVoice('first_text');
    }
    state.outputText = mergeTranscript(state.outputText, outputText);
    state.outputStreamKey ||= 'gemini:' + state.generation + ':assistant:' + (++state.streamSequence);
    updateVoiceStream('assistant', state.outputStreamKey, state.outputText);
    scheduleGeminiTranscriptCommit(state);
  }
  const parts = content.modelTurn?.parts;
  if (Array.isArray(parts)) {
    for (const part of parts) {
      const data = part?.inlineData?.data;
      if (typeof data === 'string' && data) {
        state.responseExpectedAt = 0;
        state.responseExpectedText = '';
        state.audioExpectedAt = 0;
        if (!state.audioReceivedForTurn) diagVoice('first_audio_chunk');
        state.audioReceivedForTurn = true;
        state.turnCompletedAt = 0;
        queueGeminiAudio(state, data);
      }
    }
  }
  if (content.turnComplete) {
    state.turnComplete = true;
    scheduleGeminiTranscriptCommit(state);
    const silent = !state.audioReceivedForTurn && !state.turnInterrupted && !turnJustCompleted && !!state.outputText;
    diagVoice(silent ? 'NO_AUDIO' : 'turn_complete', { chunks: state.turnChunks || 0, queued: state.sources.size + (state.pendingOutputAudio?.length || 0) });
    if (silent) {
      console.warn('[ORBIT X] NO_AUDIO: Gemini completed a turn with text but without audio.');
      toast(T('متن پاسخ رسید اما صدایی دریافت نشد.', 'The reply text arrived but no audio was received.'));
    }
    state.responseExpectedAt = 0;
    state.responseExpectedText = '';
    state.audioExpectedAt = 0;
    state.audioReceivedForTurn = false;
    state.turnInterrupted = false;
    state.turnChunks = 0;
    state.turnCompletedAt = performance.now();
    if (!state.sources.size) {
      setState('listening');
      if (state.goAwayPending) state.goAwayPending();
    }
  }
}

function registerGeminiResumeConflict(stage) {
  S.geminiResumeConflictCount = (Number(S.geminiResumeConflictCount) || 0) + 1;
  const hadResumeHandle = !!S.geminiResumeHandle;
  const conflictCount = S.geminiResumeConflictCount;
  const discardedResumeHandle = hadResumeHandle && conflictCount >= 2;
  if (conflictCount >= 2) {
    if (discardedResumeHandle) S.geminiResumeHandle = '';
    S.geminiResumeConflictCount = 0;
  }
  S.reconnectAttempts = Math.max(1, Number(S.reconnectAttempts) || 0);
  console.warn('[ORBIT X] Gemini session is still attached to another client; delaying a bounded retry:', {
    stage: String(stage || 'unknown'),
    hasResumeHandle: hadResumeHandle,
    conflictCount,
    discardedResumeHandle,
    retryDelayMs: 3200
  });
  return 3200;
}

function recoverGeminiSession(state, error) {
  if (!state || state.disposed || state.generation !== S.generation || !S.wanted || S.provider !== 'gemini') return;
  const code = String(error?.code || 'GEMINI_UPSTREAM_UNAVAILABLE');
  const failure = Object.assign(new Error('Gemini Live is unavailable.'), { code });
  const now = performance.now();
  const track = state.inputStream?.getAudioTracks?.()[0];
  diagVoice('recovery', { code, transport: state.transport });
  console.warn('[ORBIT X] Gemini Live recovery requested:', {
    code,
    captureAgeMs: state.lastCaptureFrameAt ? Math.round(now - state.lastCaptureFrameAt) : null,
    sendAgeMs: state.lastAudioFrameAt ? Math.round(now - state.lastAudioFrameAt) : null,
    backpressureMs: state.backpressureSinceAt ? Math.round(now - state.backpressureSinceAt) : 0,
    bufferedBytes: Number(state.socket?.bufferedAmount) || 0,
    audioContextState: String(state.audioContext?.state || 'unavailable'),
    microphoneTrackState: String(track?.readyState || 'unavailable'),
    pageHidden: document.visibilityState === 'hidden',
    connectionId: state.connectionId || undefined
  });
  S.session = null;
  if (S.gemini === state) S.gemini = null;
  disposeGeminiState(state);
  if (state.transport === 'direct' && ![
    'GEMINI_GOAWAY', 'GEMINI_SESSION_ALREADY_CONNECTED', 'GEMINI_SETUP_INVALID',
    'GEMINI_AUTH_FAILED', 'GEMINI_PERMISSION_DENIED', 'GEMINI_RATE_LIMITED',
    'GEMINI_DAILY_LIMIT', 'GEMINI_CAPACITY_LIMIT', 'GEMINI_MODEL_UNAVAILABLE'
  ].includes(code)) {
    S.geminiTransportPreference = 'proxy';
    console.warn('[ORBIT X] Gemini direct stream became unhealthy; switching the next attempt to proxy fallback:', { code });
  }
  if (code === 'GEMINI_SESSION_ALREADY_CONNECTED') {
    const delayMs = registerGeminiResumeConflict('runtime');
    scheduleReconnect(state.generation, { reason: 'error', delayMs });
    return;
  }
  if (code === 'GEMINI_SETUP_INVALID' && S.geminiResumeHandle) {
    S.geminiResumeHandle = '';
    console.warn('[ORBIT X] Gemini resumption handle was rejected; retrying with a clean session.');
    scheduleReconnect(state.generation, { reason: 'error' });
    return;
  }
  if ([
    'GEMINI_AUTH_FAILED', 'GEMINI_PERMISSION_DENIED', 'GEMINI_RATE_LIMITED',
    'GEMINI_DAILY_LIMIT', 'GEMINI_CAPACITY_LIMIT', 'GEMINI_MODEL_INVALID',
    'GEMINI_MODEL_UNAVAILABLE', 'GEMINI_SETUP_INVALID', 'GEMINI_PROXY_TRAFFIC_LIMIT'
  ].includes(code)) {
    if (S.primaryProvider === 'gemini' && !S.fallbackActive && shouldFallbackToElevenLabs(failure)) {
      void activateElevenLabsFallback('gemini_runtime_error', S.lastUserText);
    } else {
      finishVoiceSession(state.generation, explain(failure));
    }
  } else {
    scheduleReconnect(state.generation, { reason: 'error' });
  }
}

async function fetchGeminiEphemeralToken() {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch('/api/voice/gemini-live/token', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { Accept: 'application/json' }, signal: controller.signal
    });
    let payload = {};
    try { payload = await response.json(); } catch (_) {}
    if (!response.ok || typeof payload?.token !== 'string' || !payload.token.startsWith('auth_tokens/')) {
      throw Object.assign(new Error('Gemini Live temporary token could not be issued.'), {
        code: String(payload?.code || 'GEMINI_TOKEN_UNAVAILABLE')
      });
    }
    return payload.token;
  } catch (error) {
    if (error?.code) throw error;
    throw Object.assign(new Error('Gemini Live temporary token request failed.'), { code: 'GEMINI_TOKEN_UNAVAILABLE' });
  } finally { window.clearTimeout(timeout); }
}

async function startGeminiLiveSession(generation, pendingText, voiceKey = '', timing = null) {


  markVoiceTiming(timing, 'start');
  // Capture and audio-device initialization begin synchronously from the user's
  // conversation-mode gesture, in parallel with the cached server status check.
  const audioResourcesPromise = prepareGeminiAudioResources(generation, timing);
  const ephemeralTokenPromise = S.geminiTransportPreference === 'proxy'
    ? null
    : fetchGeminiEphemeralToken().then(token => ({ token }), error => ({ error }));
  // Attach a rejection observer immediately; the status fetch below may still be
  // pending when microphone permission fails. The original promise remains rejecting
  // and is awaited by the session setup path.
  audioResourcesPromise.catch(() => {});
  let status;
  try {
    status = await getGeminiStatus();
    markVoiceTiming(timing, 'status-ready');
  } catch (error) {
    void audioResourcesPromise.then(() => {
      if (generation === S.generation && S.wanted && S.provider === 'gemini') releaseGeminiAudioResources();
    }).catch(() => {});
    throw error;
  }
  if (!status.enabled) {
    void audioResourcesPromise.then(() => {
      if (generation === S.generation && S.wanted && S.provider === 'gemini') releaseGeminiAudioResources();
    }).catch(() => {});
    throw Object.assign(new Error('Google Gemini Live is not configured.'), {
      code: status.code || 'GEMINI_NOT_CONFIGURED'
    });
  }
  const selectedGeminiProfile = GEMINI_VOICE_PROFILES[String(voiceKey || '').trim().toLowerCase()] || null;
  const geminiVoiceSelection = getGeminiVoiceSelection(selectedGeminiProfile, status.model);
  const requestedGeminiModel = geminiVoiceSelection.model;
  const requestedGeminiVoiceName = geminiVoiceSelection.voiceName;
  let ephemeralToken = '';
  if (ephemeralTokenPromise) {
    const tokenResult = await ephemeralTokenPromise;
    if (tokenResult.error) {
      const tokenCode = String(tokenResult.error?.code || 'GEMINI_TOKEN_UNAVAILABLE');
      if (['GEMINI_AUTH_FAILED', 'GEMINI_PERMISSION_DENIED', 'GEMINI_RATE_LIMITED', 'GEMINI_DAILY_LIMIT', 'GEMINI_NOT_CONFIGURED'].includes(tokenCode)) {
        void audioResourcesPromise.then(() => {
          if (generation === S.generation && S.wanted && S.provider === 'gemini') releaseGeminiAudioResources();
        }).catch(() => {});
        throw tokenResult.error;
      }
      S.geminiTransportPreference = 'proxy';
      console.warn('[ORBIT X] Gemini direct token unavailable; using existing Render proxy fallback:', { code: tokenCode });
      diagVoice('token_proxy_fallback', { code: tokenCode });
    } else {
      ephemeralToken = tokenResult.token;
      markVoiceTiming(timing, 'token-ready');
    }
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const transport = ephemeralToken ? 'direct' : 'proxy';
  const socketUrl = transport === 'direct'
    ? 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=' + encodeURIComponent(ephemeralToken)
    : protocol + '//' + window.location.host + '/api/voice/gemini-live';
  const socket = new WebSocket(socketUrl);
  socket.binaryType = 'arraybuffer';
  const frameDecoder = typeof TextDecoder === 'function' ? new TextDecoder() : null;
  const state = {
    socket, transport, generation, manual: false, disposed: false, setupSent: false, setupComplete: false,
    voiceKey: String(voiceKey || '').trim().toLowerCase(),
    inputStream: null, inputSource: null, processor: null, silentGain: null, outputGain: null,
    audioContext: null, sharedAudioResources: true, audioReadyPromise: null,
    sources: new Set(), pendingOutputAudio: [], playhead: 0, inputLevel: 0, outputLevel: 0,
    inputText: '', inputFinalText: '', inputInterimText: '',
    outputText: '', seededUserText: String(pendingText || '').trim(),
    inputStreamKey: '', outputStreamKey: '', streamSequence: 0,
    lastCommittedOutput: '', turnComplete: false, turnTimer: 0, setupTimer: 0,
    responseExpectedAt: 0, responseExpectedText: '', audioExpectedAt: 0, audioReceivedForTurn: false, audioStreamEnded: false,
    audioStarting: false, timing
  };
  S.gemini = state;
  state.audioReadyPromise = audioResourcesPromise
    .then(resources => initializeGeminiAudio(state, resources))
    .then(() => markVoiceTiming(timing, 'audio-graph-ready'));
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = error => {
      if (settled) return;
      settled = true;
      if (state.transport === 'direct' && ![
        'GEMINI_AUTH_FAILED', 'GEMINI_PERMISSION_DENIED', 'GEMINI_RATE_LIMITED',
        'GEMINI_DAILY_LIMIT', 'GEMINI_MODEL_UNAVAILABLE', 'NotAllowedError',
        'NotFoundError', 'NotReadableError', 'OverconstrainedError', 'SecurityError'
      ].includes(String(error?.code || error?.name || ''))) {
        S.geminiTransportPreference = 'proxy';
        console.warn('[ORBIT X] Gemini direct WebSocket failed before setup; next retry will use proxy fallback.');
      }
      if (error?.code === 'GEMINI_SESSION_ALREADY_CONNECTED') {
        S.geminiResumeHandle = '';
        S.reconnectAttempts = 1;
        console.warn('[ORBIT X] Gemini resume target is still attached to an older socket; retrying with a fresh session.');
      }
      if (state.usedResumeHandle && !state.setupComplete &&
          ['GEMINI_SETUP_INVALID', 'GEMINI_PERMISSION_DENIED', 'GEMINI_SESSION_CLOSED'].includes(error?.code)) {
        S.geminiResumeHandle = '';
        diagVoice('resume_rejected', { reason: error.code });
        error = Object.assign(new Error('Gemini resumption handle was rejected.'), { code: 'GEMINI_RESUME_REJECTED' });
      }
      if (state.setupTimer) window.clearTimeout(state.setupTimer);
      disposeGeminiState(state);
      if (S.gemini === state) S.gemini = null;
      reject(error);
    };
    state.audioReadyPromise.catch(error => {
      if (!settled) fail(error);
    });
    state.setupTimer = window.setTimeout(() => {
      fail(Object.assign(new Error('Gemini Live connection timed out.'), { code: 'GEMINI_CONNECT_TIMEOUT' }));
    }, 15000);
    const sendSetup = () => {
      if (state.setupSent || socket.readyState !== WebSocket.OPEN || state.disposed) return;
      state.setupSent = true;
      state.usedResumeHandle = !!S.geminiResumeHandle;
      const setup = {
        setup: {
          model: 'models/' + requestedGeminiModel,
          sessionResumption: S.geminiResumeHandle
            ? { handle: S.geminiResumeHandle }
            : {},
          contextWindowCompression: {
            triggerTokens: 96000,
            slidingWindow: { targetTokens: 72000 }
          },
          generationConfig: {
            responseModalities: ['AUDIO'],
            ...(requestedGeminiVoiceName ? {
              speechConfig: {
                languageCode: 'fa-IR',
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: requestedGeminiVoiceName }
                }
              }
            } : {})
          },
          systemInstruction: { parts: [{ text: makeGeminiSystemInstruction(pendingText) }] },
          realtimeInputConfig: {
            automaticActivityDetection: {
              disabled: false,
              startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH',
              endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH',
              prefixPaddingMs: 200,
              silenceDurationMs: 450
            },
            activityHandling: 'START_OF_ACTIVITY_INTERRUPTS'
          },
          inputAudioTranscription: {
            languageCodes: ['fa-IR', 'en-US'],
            mode: 'VERBATIM',
            customVocabulary: [
              'ORBIT X', 'OrbitX', 'اوربیت ایکس',
              'ChatGPT', 'چت‌جی‌پی‌تی', 'چت جی پی تی',
              'Gemini', 'Google Gemini', 'جمنای', 'گوگل جمنای',
              'ElevenLabs', 'ایلیون‌لبز',
              'Groq', 'گروک', 'GitHub', 'گیت‌هاب', 'Render', 'Neon',
              'JavaScript', 'جاوااسکریپت', 'TypeScript', 'تایپ‌اسکریپت',
              'LaTeX', 'لاتک', 'KaTeX', 'کیتکس', 'WebSocket', 'وب‌سوکت',
              'API', 'ای‌پی‌آی', 'Android', 'اندروید',
              'معادله', 'نامعادله', 'مشتق', 'انتگرال', 'حد', 'تابع',
              'چندجمله‌ای', 'ماتریس', 'بردار', 'لگاریتم', 'مثلثات',
              'احتمال', 'هندسه', 'حسابان', 'کسر', 'توان', 'رادیکال',
              'مخرج', 'صورت', 'ضریب', 'ریشه', 'نمودار', 'محاسبه',
              'فیزیک', 'شیمی', 'فرمول', 'متغیر',
              'ماشین حساب', 'تاریخچه', 'ابزارها', 'حلگر', 'گالری تم',
              'میانگین', 'درصد', 'معادله درجه دو', 'آمار توصیفی', 'دایره',
              'تبدیل سرعت', 'تبدیل دما', 'تبدیل زمان', 'تبدیل تاریخ',
              'تبدیل طول', 'تبدیل مساحت', 'تبدیل فشار', 'تبدیل حجم',
              'تبدیل انرژی', 'تبدیل نیرو', 'تبدیل چگالی', 'تبدیل توان',
              'میکروفون', 'بلندگو', 'صدای دستیار', 'تنظیمات صدا',
              'رادیان', 'درجه', 'تم روشن', 'تم تاریک', 'اقیانوس عمیق',
              'زمردی', 'گرافیتی', 'نئونی', 'ساکورا', 'زعفرانی'
            ]
          },
          outputAudioTranscription: {}
        }
      };
      markVoiceTiming(timing, 'setup-sent');
      try { socket.send(JSON.stringify(setup)); }
      catch (_) { fail(Object.assign(new Error('Could not send Gemini setup.'), { code: 'GEMINI_SETUP_FAILED' })); }
    };
    socket.onopen = () => {
      markVoiceTiming(timing, 'client-websocket-open');
      // Direct Google and the fallback proxy both accept the same initial setup frame.
      sendSetup();
    };
    socket.onmessage = async event => {
      if (generation !== S.generation || !S.wanted || state.disposed) return;
      let payload;
      try {
        payload = JSON.parse(typeof event.data === 'string' ? event.data
          : frameDecoder && event.data instanceof ArrayBuffer ? frameDecoder.decode(event.data) : await event.data.text());
      }
      catch (_) { return; }
      if (payload?.orbitx?.type === 'pong') {
        if (Number(payload.orbitx.seq) === state.heartbeatPendingSeq) {
          state.heartbeatPendingSeq = 0;
          state.heartbeatSentAt = 0;
        }
        return;
      }
      if (payload?.orbitx?.type === 'proxy_ready') {
        state.connectionId = String(payload.orbitx.connectionId || '').slice(0, 64);
        console.info('[ORBIT X] Gemini Live proxy ready:', { connectionId: state.connectionId || undefined });
        markVoiceTiming(timing, 'google-upstream-open');
        // Compatibility with proxies or cached clients that signal readiness first.
        sendSetup();
        return;
      }
      const resumeUpdate = payload?.sessionResumptionUpdate;
      if (resumeUpdate?.resumable === true &&
          typeof resumeUpdate.newHandle === 'string' && resumeUpdate.newHandle.trim()) {
        S.geminiResumeHandle = resumeUpdate.newHandle.trim();
        console.info('[ORBIT X] Gemini Live resumption checkpoint refreshed.', {
          connectionId: state.connectionId || undefined
        });
      }
      if (payload?.goAway) {
        const timeLeft = String(payload.goAway.timeLeft || '').slice(0, 32);
        const goAwayError = Object.assign(new Error('Gemini Live requested connection renewal.'), {
          code: 'GEMINI_GOAWAY'
        });
        console.warn('[ORBIT X] Gemini Live connection is nearing its lifetime limit:', {
          timeLeft,
          hasResumeHandle: !!S.geminiResumeHandle,
          connectionId: state.connectionId || undefined
        });
        if (!settled) fail(goAwayError);
        else if (state.sources.size || (state.audioReceivedForTurn && !state.turnComplete)) {
          const seconds = parseFloat(timeLeft);
          const graceMs = Number.isFinite(seconds) ? Math.max(0, Math.min(15000, seconds * 1000 - 1000)) : 4000;
          state.goAwayPending = () => {
            window.clearTimeout(state.goAwayTimer);
            state.goAwayPending = null;
            recoverGeminiSession(state, goAwayError);
          };
          state.goAwayTimer = window.setTimeout(() => state.goAwayPending?.(), graceMs);
        } else recoverGeminiSession(state, goAwayError);
        return;
      }
      if (payload?.orbitx?.type === 'proxy_error') {
        console.warn('[ORBIT X] Gemini Live proxy reported an upstream error:', {
          code: String(payload.orbitx.code || 'GEMINI_UPSTREAM_ERROR'),
          closeCode: Number(payload.orbitx.closeCode) || undefined,
          connectionId: String(payload.orbitx.connectionId || state.connectionId || '').slice(0, 64) || undefined
        });
        const error = Object.assign(new Error('Gemini Live proxy rejected the connection.'), {
          code: String(payload.orbitx.code || 'GEMINI_UPSTREAM_ERROR')
        });
        if (!settled) fail(error); else recoverGeminiSession(state, error);
        return;
      }
      if (payload?.error) {
        const error = Object.assign(new Error('Gemini Live returned an error.'), { code: 'GEMINI_UPSTREAM_ERROR' });
        if (!settled) fail(error); else recoverGeminiSession(state, error);
        return;
      }
      if (payload?.setupComplete) {
        if (state.audioStarting || state.setupComplete) return;
        state.audioStarting = true;
        try {
          // Microphone permission and AudioContext graph are already prepared in parallel
          // with the network handshake; setupComplete no longer starts audio initialization.
          await state.audioReadyPromise;
          if (generation !== S.generation || !S.wanted || state.disposed) {
            disposeGeminiState(state);
            return;
          }
          state.setupComplete = true;
          S.geminiResumeConflictCount = 0;
          clearReconnectTimer();
          startGeminiHealthMonitor(state);
          markVoiceTiming(timing, 'google-setup-complete');
          if (state.setupTimer) window.clearTimeout(state.setupTimer);
          state.setupTimer = 0;
          const facade = {
            setMicMuted: async muted => {
              S.muted = !!muted;
              state.inputStream?.getAudioTracks().forEach(track => { track.enabled = !S.muted && !S.previewing; });
              if (S.muted || S.previewing) sendGeminiAudioStreamEnd(state);
              else state.audioStreamEnded = false;
            },
            setVolume: async value => {
              const volume = Number(value?.volume);
              if (state.outputGain) state.outputGain.gain.setTargetAtTime(Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 1, state.audioContext.currentTime, 0.025);
            },
            getInputVolume: () => state.inputLevel,
            getOutputVolume: () => state.outputLevel,
            endSession: async () => disposeGeminiState(state)
          };
          state.facade = facade;
          S.session = facade;
          S.starting = false;
          state.inputStream.getAudioTracks().forEach(track => { track.enabled = !S.muted && !S.previewing; });
          if (S.muted || S.previewing) sendGeminiAudioStreamEnd(state);
          if (pendingText && String(pendingText).trim()) {
            state.responseExpectedAt = performance.now();
            state.responseExpectedText = String(pendingText).trim().slice(0, 6000);
            S.lastUserText = state.responseExpectedText;
            socket.send(JSON.stringify({
              realtimeInput: { text: state.responseExpectedText }
            }));
          }
          setState('listening');
          startMeter(facade);
          clearStableTimer();
          if (S.reconnectAttempts > 0) {
            S.stableTimer = window.setTimeout(() => {
              if (generation === S.generation && S.session === facade) S.reconnectAttempts = 0;
            }, 30000);
          }
          completeVoiceTiming(timing);
          settled = true;
          resolve();
        } catch (error) {
          fail(Object.assign(error instanceof Error ? error : new Error('Gemini audio initialization failed.'), {
            code: error?.code || 'GEMINI_AUDIO_INIT_FAILED'
          }));
        }
        return;
      }
      try { handleGeminiServerMessage(state, payload); }
      catch (error) {
        if (!settled) fail(error); else recoverGeminiSession(state, error);
      }
    };
    socket.onerror = () => {
      const error = Object.assign(new Error('Gemini Live websocket failed.'), { code: 'GEMINI_UPSTREAM_UNAVAILABLE' });
      if (!settled) fail(error);
      else diagVoice('socket_error', { code: 'GEMINI_UPSTREAM_UNAVAILABLE', transport: state.transport });
      // For an established socket, let the following close event drive exactly one recovery.
    };
    socket.onclose = event => {
      const diagnosticCloseCode = Number(event?.code) || 0;
      const diagnosticReason = String(event?.reason || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 48) || 'none';
      diagVoice('socket_closed', { closeCode: diagnosticCloseCode, reason: diagnosticReason, transport: state.transport });
      console.warn('[ORBIT X] Gemini Live browser socket closed:', {
        closeCode: Number(event?.code) || 0,
        reason: String(event?.reason || '').slice(0, 120),
        wasClean: event?.wasClean === true,
        manual: state.manual,
        setupComplete: state.setupComplete,
        connectionId: state.connectionId || undefined
      });
      if (!settled) {
        const closeCode = Number(event?.code) || 0;
        const reason = String(event?.reason || '').toLowerCase();
        const code = /already connected to an existing client|session is already connected/.test(reason)
          ? 'GEMINI_SESSION_ALREADY_CONNECTED'
          : closeCode === 1008 ? 'GEMINI_PERMISSION_DENIED'
            : closeCode === 1007 ? 'GEMINI_SETUP_INVALID'
              : closeCode === 1013 ? 'GEMINI_RATE_LIMITED' : 'GEMINI_UPSTREAM_UNAVAILABLE';
        fail(Object.assign(new Error('Gemini Live closed before setup completed.'), { code }));
        return;
      }
      if (!state.manual && generation === S.generation && S.wanted && S.provider === 'gemini') {
        if (state.transport === 'direct') {
          S.geminiTransportPreference = 'proxy';
          console.warn('[ORBIT X] Gemini direct socket disconnected; reconnecting through proxy fallback.', {
            closeCode: Number(event?.code) || 0
          });
        }
        S.session = null;
        if (S.gemini === state) S.gemini = null;
        disposeGeminiState(state);
        scheduleReconnect(generation, { reason: 'error' });
      }
    };
  });
}
function shouldRetryGeminiStart(error) {
  const code = String(error?.code || '');
  return ![
    'GEMINI_NOT_CONFIGURED', 'GEMINI_AUTH_FAILED', 'GEMINI_PERMISSION_DENIED',
    'GEMINI_RATE_LIMITED', 'GEMINI_DAILY_LIMIT', 'GEMINI_CAPACITY_LIMIT',
    'GEMINI_MODEL_INVALID', 'GEMINI_MODEL_UNAVAILABLE', 'GEMINI_ORIGIN_FORBIDDEN',
    'GEMINI_AUDIO_UNAVAILABLE', 'GEMINI_SETUP_INVALID', 'GEMINI_PROXY_TRAFFIC_LIMIT',
    'NotAllowedError', 'NotFoundError', 'NotReadableError', 'OverconstrainedError', 'SecurityError'
  ].includes(code);
}

/* Do not switch providers when the underlying microphone/device permission is broken. */
function shouldFallbackToElevenLabs(error) {
  const code = String(error?.code || error?.name || '');
  return ![
    'GEMINI_AUDIO_UNAVAILABLE', 'NotAllowedError', 'NotFoundError', 'NotReadableError',
    'OverconstrainedError', 'SecurityError', 'secure_context_required'
  ].includes(code);
}

async function activateGeminiFallback(reason, pendingText) {
  if (S.wanted && S.fallbackActive && S.provider === 'elevenlabs') {
    diagVoice('fallback_exhausted', { reason: String(reason || '').slice(0, 64) });
    finishVoiceSession(S.generation, T('هر دو موتور صوتی در دسترس نیستند. کمی بعد دوباره تلاش کن.', 'Both voice engines are unavailable. Please try again shortly.'));
    return;
  }
  if (!S.wanted || S.provider === 'gemini' || S.fallbackStarting || S.fallbackActive) return;
  S.fallbackStarting = true;
  diagVoice('fallback', { reason: String(reason || 'unknown').slice(0, 64) });
  clearReplyWatchdog();
  clearConnectionWatchdog();
  clearReconnectTimer();
  clearStableTimer();
  const generation = ++S.generation;
  S.attempt++;
  S.reconnectAttempts = 0;
  const previous = S.session;
  S.session = null;
  S.starting = true;
  S.fallbackActive = true;
  stopMeter();
  setState('thinking');
  if (previous) {
    try { await previous.endSession(); } catch (_) {}
  }
  if (generation !== S.generation || !S.wanted) return;
  S.provider = 'gemini';
  S.geminiVoiceKey = '';
  S.geminiTransportPreference = 'proxy';
  console.warn('[ORBIT X] switching voice provider from ElevenLabs to Gemini fallback:', { reason: String(reason || 'unknown').slice(0, 64) });
  try {
    await startGeminiLiveSession(generation, String(pendingText || S.lastUserText || '').trim(), S.geminiVoiceKey, createVoiceTiming('gemini-fallback'));
  } catch (error) {
    if (generation !== S.generation || !S.wanted) return;
    S.starting = false;
    console.warn('[ORBIT X] Gemini Live fallback unavailable:', String(error?.code || error?.name || 'Error'));
    if (shouldRetryGeminiStart(error)) scheduleReconnect(generation, { reason: 'error' });
    else finishVoiceSession(generation, explain(error));
  } finally {
    if (generation === S.generation) S.fallbackStarting = false;
  }
}

async function activateElevenLabsFallback(reason, pendingText) {
  if (!S.wanted || S.provider !== 'gemini' || S.primaryProvider !== 'gemini' || S.fallbackStarting || S.fallbackActive) return;
  S.fallbackStarting = true;
  diagVoice('fallback', { reason: String(reason || 'unknown').slice(0, 64) });
  clearReplyWatchdog();
  clearConnectionWatchdog();
  clearReconnectTimer();
  clearStableTimer();
  const generation = ++S.generation;
  S.attempt++;
  S.reconnectAttempts = 0;
  const previousSession = S.session;
  const previousGemini = S.gemini;
  S.session = null;
  S.gemini = null;
  S.geminiResumeHandle = '';
  S.starting = true;
  stopMeter();
  setState('thinking');
  if (previousSession) {
    try { await previousSession.endSession(); } catch (_) {}
  }
  if (previousGemini) disposeGeminiState(previousGemini);
  releaseGeminiAudioResources();
  if (generation !== S.generation || !S.wanted) return;
  S.provider = 'elevenlabs';
  S.geminiVoiceKey = '';
  S.geminiResumeHandle = '';
  S.fallbackActive = true;
  S.starting = false;
  console.warn('[ORBIT X] switching voice provider from Gemini to ElevenLabs fallback:', { reason: String(reason || 'unknown').slice(0, 64) });
  toast(T('اتصال Gemini پایدار نماند؛ موتور صوتی پشتیبان فعال می‌شود.', 'Gemini Live is unavailable; switching to the backup voice engine.'));
  try {
    /* Run the retry path directly: this helper may be called from startInternal itself. */
    await startInternal({ retry: true });
  } catch (error) {
    if (generation === S.generation && S.wanted) finishVoiceSession(generation, explain(error));
  } finally {
    if (generation === S.generation) S.fallbackStarting = false;
  }
}

function clearReconnectTimer() {
  if (S.reconnectTimer) window.clearTimeout(S.reconnectTimer);
  S.reconnectTimer = 0;
  if (S.onlineHandler) window.removeEventListener('online', S.onlineHandler);
  S.onlineHandler = null;
}
function waitForNetwork(generation) {
  S.session = null;
  S.starting = false;
  clearStableTimer();
  stopMeter();
  setState('thinking');
  diagVoice('waiting_for_network');
  toast(T('اینترنت قطع است؛ پس از وصل شدن ادامه می‌دهیم.', 'You are offline; the conversation resumes when the connection returns.'));
  S.onlineHandler = () => {
    clearReconnectTimer();
    if (generation === S.generation && S.wanted) scheduleReconnect(generation, { reason: 'error' });
  };
  window.addEventListener('online', S.onlineHandler);
  S.reconnectTimer = window.setTimeout(() => {
    clearReconnectTimer();
    finishVoiceSession(generation, T('اتصال اینترنت برنگشت. دوباره شروع کن.', 'The connection did not return. Please start again.'));
  }, 90000);
}
function clearStableTimer() {
  if (S.stableTimer) window.clearTimeout(S.stableTimer);
  S.stableTimer = 0;
}
function finishVoiceSession(generation, message) {
  if (generation !== S.generation) return;
  finalizeActiveVoiceStreams();
  clearConnectionWatchdog();
  clearReconnectTimer();
  clearStableTimer();
  S.generation++;
  S.wanted = false;
  S.starting = false;
  S.geminiResumeHandle = '';
  clearReplyWatchdog();
  const previousSession = S.session;
  const previousGemini = S.gemini;
  S.session = null;
  S.gemini = null;
  S.provider = 'elevenlabs';
  S.primaryProvider = 'elevenlabs';
  S.fallbackStarting = false;
  S.fallbackActive = false;
  S.reconnectAttempts = 0;
  S.previewing = false;
  stopMeter();
  if (previousSession) { try { void previousSession.endSession(); } catch (_) {} }
  else if (previousGemini) disposeGeminiState(previousGemini);
  if (S.fallbackAudioContext && S.fallbackAudioContext.state !== 'closed') {
    try { void S.fallbackAudioContext.close(); } catch (_) {}
    S.fallbackAudioContext = null;
  }
  releaseGeminiAudioResources();
  setState('');
  if (message) toast(message);
  closeUi();
}
function canRetryStart(error) {
  const code = String(error?.code || error?.name || '');
  const permanent = new Set([
    'NotAllowedError', 'NotFoundError', 'NotReadableError', 'OverconstrainedError', 'SecurityError',
    'VOICE_NOT_CONFIGURED', 'VOICE_TOKEN_FAILED', 'VOICE_TOKEN_RATE_LIMITED',
    'VOICE_ORIGIN_FORBIDDEN', 'VOICE_ENGINE_NOT_READY', 'VOICE_KEY_INVALID'
  ]);
  return !permanent.has(code);
}
function isIntentionalAgentEnd(details) {
  const contextType = String(details?.context?.type || '').toLowerCase();
  const contextReason = String(details?.context?.reason || '').toLowerCase();
  const closeReason = String(details?.closeReason || '').toLowerCase();
  return contextType === 'end_call' ||
    /agent ended the call|end_call/.test(contextReason + ' ' + closeReason);
}

function getVoiceRecoveryAction(provider, reconnectAttempts, maxAttempts, primaryProvider = provider, fallbackActive = false) {
  const attempts = Math.max(0, Number(reconnectAttempts) || 0);
  const maximum = Math.max(1, Number(maxAttempts) || 1);
  if (attempts < maximum) return 'retry';
  if (fallbackActive || provider !== primaryProvider) return 'finish';
  if (provider === 'elevenlabs') return 'gemini-fallback';
  if (provider === 'gemini') return 'elevenlabs-fallback';
  return 'finish';
}

function scheduleReconnect(generation, details) {
  if (generation !== S.generation || !S.wanted || S.reconnectTimer) return;
  const reason = String(details?.reason || 'unknown').toLowerCase();
  if (reason === 'user') {
    finishVoiceSession(generation, '');
    return;
  }
  if (reason === 'agent' && isIntentionalAgentEnd(details)) {
    finishVoiceSession(generation, T('مکالمه توسط دستیار پایان یافت.', 'The assistant ended the conversation.'));
    return;
  }

  // A watchdog can get here while the old SDK session is still live: end it first.
  if (S.session && S.provider === 'elevenlabs') {
    const stale = S.session;
    S.session = null;
    S.attempt++;
    void Promise.resolve().then(() => stale.endSession()).catch(() => {});
  }
  diagVoice('disconnect', { reason: String(details?.closeCode || reason).slice(0, 24) });
  if (navigator.onLine === false) {
    waitForNetwork(generation);
    return;
  }

  const recovery = getVoiceRecoveryAction(
    S.provider, S.reconnectAttempts, MAX_RECONNECT_ATTEMPTS, S.primaryProvider, S.fallbackActive
  );
  if (recovery === 'gemini-fallback') {
    const pendingText = S.lastUserText;
    S.reconnectAttempts = 0;
    S.session = null;
    S.starting = false;
    clearStableTimer();
    stopMeter();
    void activateGeminiFallback('elevenlabs_reconnect_exhausted', pendingText);
    return;
  }
  if (recovery === 'elevenlabs-fallback') {
    const pendingText = S.lastUserText;
    S.reconnectAttempts = 0;
    S.session = null;
    S.gemini = null;
    S.starting = false;
    clearStableTimer();
    stopMeter();
    void activateElevenLabsFallback('gemini_reconnect_exhausted', pendingText);
    return;
  }
  if (recovery === 'finish') {
    finishVoiceSession(generation, T(
      'اتصال صوتی پایدار نماند. اتصال اینترنت را بررسی کن و دوباره شروع کن.',
      'The voice connection could not be restored. Check your connection and try again.'
    ));
    return;
  }

  S.session = null;
  S.starting = false;
  clearStableTimer();
  stopMeter();
  setState('thinking');
  const attempt = ++S.reconnectAttempts;
  const requestedDelay = Number(details?.delayMs);
  const delay = Number.isFinite(requestedDelay) && requestedDelay > 0
    ? Math.max(500, Math.min(10000, requestedDelay))
    : RECONNECT_DELAYS[Math.min(attempt - 1, RECONNECT_DELAYS.length - 1)];
  diagVoice('reconnect_scheduled', { attempt, delayMs: delay });
  console.info('[ORBIT X] scheduling voice reconnect:', { provider: S.provider, attempt, maxAttempts: MAX_RECONNECT_ATTEMPTS, delayMs: delay });
  if (attempt === 1) {
    toast(T('ارتباط صوتی ناپایدار شد؛ در حال تلاش برای اتصال مجدد…', 'Voice connection dropped briefly. Reconnecting…'));
  }
  S.reconnectTimer = window.setTimeout(() => {
    S.reconnectTimer = 0;
    if (generation !== S.generation || !S.wanted) return;
    const launchRetry = () => {
      if (generation !== S.generation || !S.wanted || S.starting || S.session) return;
      diagVoice('reconnect_start', { attempt });
      void start({ retry: true });
    };
    // Do not race a still-resolving startSession() against its replacement.
    const pendingStart = voiceStartTask;
    if (pendingStart) {
      void pendingStart.then(launchRetry, launchRetry);
      return;
    }
    launchRetry();
  }, delay);
}

async function stop() {
  S.wanted = false;
  S.generation++;
  S.attempt++;
  S.geminiResumeHandle = '';
  clearConnectionWatchdog();
  clearReconnectTimer();
  clearStableTimer();
  clearReplyWatchdog();
  S.reconnectAttempts = 0;
  const session = S.session;
  const gemini = S.gemini;
  S.session = null;
  S.gemini = null;
  S.starting = false;
  S.fallbackStarting = false;
  S.fallbackActive = false;
  S.provider = 'elevenlabs';
  S.primaryProvider = 'elevenlabs';
  S.previewing = false;
  stopMeter();
  setState('');
  if (session) {
    try { await session.endSession(); } catch (_) {}
  } else if (gemini) {
    disposeGeminiState(gemini);
  }
  if (S.fallbackAudioContext && S.fallbackAudioContext.state !== 'closed') {
    try { await S.fallbackAudioContext.close(); } catch (_) {}
    S.fallbackAudioContext = null;
  }
  releaseGeminiAudioResources();
}

function explain(error) {
  const code = String(error?.code || error?.name || '');
  if (code === 'NotAllowedError' || code === 'SecurityError') return T('اجازه دسترسی به میکروفون داده نشد. مجوز مرورگر را فعال کن.', 'Microphone access was denied. Allow it in browser settings.');
  if (code === 'NotFoundError' || code === 'OverconstrainedError') return T('میکروفونی پیدا نشد.', 'No microphone was found.');
  if (code === 'VOICE_NOT_CONFIGURED') return T('اتصال ElevenLabs هنوز در Render کامل تنظیم نشده است.', 'ElevenLabs has not been fully configured on Render.');
  if (code === 'VOICE_TOKEN_FAILED' || code === 'VOICE_TOKEN_UNREACHABLE') return T('دریافت مجوز مکالمه از ElevenLabs ناموفق بود. کلید و مجوز API را بررسی کن.', 'ElevenLabs could not issue a conversation token. Check API key permissions.');
  if (code === 'VOICE_ENGINE_NOT_READY') return T('موتور این صدا هنوز آماده نیست؛ صدای فعلی حفظ می‌شود.', 'This voice engine is not ready yet; your current voice is kept.');
  if (code === 'VOICE_ORIGIN_FORBIDDEN') return T('آدرس وب‌سایت در فهرست مجاز مکالمه صوتی نیست.', 'This website origin is not allowed.');
  if (code === 'GEMINI_NOT_CONFIGURED') return T('کلید Google Gemini در Environment سرویس Render تنظیم نشده است.', 'The Google Gemini API key is not configured in the Render service environment.');
  if (code === 'GEMINI_AUTH_FAILED') return T('Google کلید Gemini را نپذیرفت؛ مقدار GEMINI_API_KEY و وضعیت کلید را در Render بررسی کن.', 'Google rejected the Gemini API key. Check GEMINI_API_KEY in Render.');
  if (code === 'GEMINI_PERMISSION_DENIED') return T('پروژه یا کلید Google اجازهٔ استفاده از Gemini Live را ندارد؛ دسترسی API و پروژهٔ متصل به کلید را بررسی کن.', 'The Google project or API key is not permitted to use Gemini Live. Check API access and the key’s project.');
  if (code === 'GEMINI_MODEL_UNAVAILABLE' || code === 'GEMINI_MODEL_INVALID') return T('مدل Gemini Live 1 برای این پروژه در دسترس نیست؛ دسترسی مدل را در AI Studio بررسی کن.', 'Gemini Live 1 is unavailable to this project. Check model access in AI Studio.');
  if (code === 'GEMINI_DAILY_LIMIT') return T('سهمیهٔ روزانهٔ رایگان Gemini Live تمام شده است؛ سهمیه در نیمه‌شب به وقت Pacific بازنشانی می‌شود.', 'The free Gemini Live daily quota is exhausted. It resets at midnight Pacific Time.');
  if (code === 'GEMINI_RATE_LIMITED') return T('محدودیت موقت درخواست Gemini Live فعال شده است؛ کمی صبر کن و دوباره تلاش کن.', 'Gemini Live is temporarily rate-limited. Wait briefly, then try again.');
  if (code === 'GEMINI_PROXY_TRAFFIC_LIMIT') return T('سرعت ارسال داده‌های مکالمه از حد ایمنی بالاتر رفت؛ مکالمه را متوقف کن و دوباره شروع کن.', 'The live audio stream exceeded the proxy safety limit. Stop the conversation and start again.');
  if (code === 'GEMINI_CAPACITY_LIMIT') return T('ظرفیت پنج مکالمهٔ هم‌زمان Gemini Live پر شده است؛ پس از پایان یکی از نشست‌ها دوباره تلاش کن.', 'The five concurrent Gemini Live sessions are in use. Try again after a session ends.');
  if (code === 'GEMINI_SETUP_INVALID') return T('تنظیمات اتصال Gemini Live پذیرفته نشد؛ جزئیات خطا را در لاگ سرور بررسی می‌کنیم.', 'Google rejected the Gemini Live session setup. Check the server diagnostics.');
  if (code === 'GEMINI_TEMPORARY_OVERLOAD' || code === 'GEMINI_RATE_LIMITED' || code === 'GEMINI_CAPACITY_LIMIT') return T('ظرفیت یا محدودیت موقت Gemini Live مانع اتصال شد؛ کمی بعد دوباره تلاش کن.', 'Gemini Live is temporarily overloaded or rate-limited. Try again shortly.');
  if (code === 'GEMINI_AUDIO_UNAVAILABLE') return T('مرورگر یا میکروفون برای مکالمهٔ پشتیبان آماده نیست.', 'The browser or microphone is unavailable for Gemini fallback.');
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return T('مکالمه زنده فقط روی HTTPS و مرورگر سازگار کار می‌کند.', 'Live voice requires HTTPS and a supported browser.');
  return T('شروع مکالمه زنده ممکن نشد. دوباره تلاش کن.', 'Could not start live conversation. Try again.');
}

async function startInternal(options = {}) {
  const retry = options?.retry === true;
  if (S.starting || S.session || (!retry && S.wanted)) return;
  if (!retry) {
    clearReconnectTimer();
    clearStableTimer();
    clearReplyWatchdog();
    S.reconnectAttempts = 0;
    S.wanted = true;
    S.generation++;
    S.geminiResumeHandle = '';
    S.geminiResumeConflictCount = 0;
    S.geminiTransportPreference = 'proxy';
    const selectedVoiceKey = String(OC.getVoice?.() || '').trim().toLowerCase();
    S.geminiVoiceKey = Object.prototype.hasOwnProperty.call(GEMINI_VOICE_PROFILES, selectedVoiceKey)
      ? selectedVoiceKey : '';
    S.provider = S.geminiVoiceKey ? 'gemini' : 'elevenlabs';
    S.primaryProvider = S.provider;
    S.fallbackActive = false;
    S.lastUserText = '';
    prepareFallbackAudio();
  }
  if (!S.wanted) return;

  const timing = createVoiceTiming(S.provider);
  S.activeTiming = timing;
  S.agentSpeaking = false;
  if (S.provider === 'gemini') {
    S.starting = true;
    S.muted = !!OC.isMuted?.();
    S.speaker = OC.isSpeakerOn ? !!OC.isSpeakerOn() : true;
    setState('thinking');
    const generation = S.generation;
    try {
      await startGeminiLiveSession(generation, '', S.geminiVoiceKey, timing);
      if (generation === S.generation && S.wanted && S.provider === 'gemini' && S.reconnectAttempts > 0) {
        clearStableTimer();
        S.stableTimer = window.setTimeout(() => {
          if (generation === S.generation && S.wanted && S.provider === 'gemini' && S.gemini) S.reconnectAttempts = 0;
        }, 30000);
      }
    } catch (error) {
      if (generation !== S.generation || !S.wanted) return;
      S.starting = false;
      const resumeConflictDelay = error?.code === 'GEMINI_SESSION_ALREADY_CONNECTED'
        ? registerGeminiResumeConflict('start')
        : 0;
      const startCode = String(error?.code || error?.name || 'Error');
      console.warn('[ORBIT X] Gemini Live reconnect failed:', startCode);
      if (shouldRetryGeminiStart(error)) {
        scheduleReconnect(generation, { reason: 'error', ...(resumeConflictDelay ? { delayMs: resumeConflictDelay } : {}) });
      } else if (S.primaryProvider === 'gemini' && !S.fallbackActive && shouldFallbackToElevenLabs(error)) {
        void activateElevenLabsFallback('gemini_start_failed', S.lastUserText);
      } else {
        finishVoiceSession(generation, explain(error));
      }
    }
    return;
  }

  S.provider = 'elevenlabs';
  releaseGeminiAudioResources();
  S.starting = true;
  const generation = S.generation;
  const attemptId = ++S.attempt;
  S.agentSpeaking = false;
  let disconnectHandled = false;
  let connected = false;
  S.muted = !!OC.isMuted?.();
  S.speaker = OC.isSpeakerOn ? !!OC.isSpeakerOn() : true;
  setState('thinking');

  try {
    const voiceKey = String(OC.getVoice?.() || '').trim().toLowerCase();
    // Browser clients use the Speech Engine WebRTC conversation token. The engine's
    // configured ws_url is the separate server-side Speech Engine callback channel.
    // Keep the Android audio-route settling delay for mobile WebRTC startup.
    const transport = 'webrtc';
    console.info('[ORBIT X] starting ElevenLabs browser voice transport:', { transport });
    // Start the SDK download and signed credential request immediately.
    const modulePromise = loadSdk().then(module => {
      markVoiceTiming(timing, 'sdk-ready');
      return module;
    });
    const tokenPromise = (async () => {
      let token;
      try {
        token = await fetchVoiceToken(voiceKey, transport);
      } catch (error) {
        if (voiceKey && error?.code === 'VOICE_ENGINE_NOT_READY') {
          toast(T('این صدا هنوز روی سرور آماده نیست؛ صدای پیش‌فرض استفاده می‌شود.', 'This voice is not ready yet; using the default voice.'));
          token = await fetchVoiceToken('', transport);
        } else throw error;
      }
      markVoiceTiming(timing, 'token-ready');
      return token;
    })();
    const [module, token] = await Promise.all([modulePromise, tokenPromise]);
    if (generation !== S.generation || attemptId !== S.attempt || !S.wanted || S.provider !== 'elevenlabs') return;

    clearConnectionWatchdog();
    S.connectWatchdog = window.setTimeout(() => {
      S.connectWatchdog = 0;
      if (generation === S.generation && attemptId === S.attempt && S.wanted &&
          S.provider === 'elevenlabs' && !connected) {
        if (S.fallbackActive) {
          console.warn('[ORBIT X] ElevenLabs fallback did not connect before deadline; retrying within the bounded recovery budget.');
          scheduleReconnect(generation, { reason: 'error' });
        } else {
          console.warn('[ORBIT X] ElevenLabs session did not connect before deadline; activating Gemini fallback.');
          void activateGeminiFallback('elevenlabs_connect_timeout', S.lastUserText);
        }
      }
    }, 8500);
    const connectionOptions = transport === 'websocket'
      ? { signedUrl: token, connectionType: 'websocket' }
      : {
          conversationToken: token,
          connectionType: 'webrtc',
          // Keep the SDK's Android audio-route settling delay for WebRTC clients.
          connectionDelay: { android: 3000, ios: 0, default: 0 }
        };
    const session = await module.Conversation.startSession({
      ...connectionOptions,
      onConnect: () => {
        if (generation !== S.generation || attemptId !== S.attempt || S.provider !== 'elevenlabs') return;
        connected = true;
        clearConnectionWatchdog();
        clearReconnectTimer();
        S.starting = false;
        markVoiceTiming(timing, 'provider-connected');
        completeVoiceTiming(timing);
        setState('listening');
      },
      onDisconnect: details => {
        if (generation !== S.generation || attemptId !== S.attempt || disconnectHandled) return;
        disconnectHandled = true;
        clearConnectionWatchdog();
        S.starting = false;
        S.session = null;
        const reason = String(details?.reason || 'unknown').slice(0, 24);
        const contextType = String(details?.context?.type || '').slice(0, 48);
        const contextReason = String(details?.context?.reason || '').slice(0, 100);
        const closeReason = String(details?.closeReason || '').slice(0, 100);
        const closeCode = Number(details?.closeCode) || undefined;
        console.warn('[ORBIT X] voice session disconnected:', { reason, contextType, contextReason, closeReason, closeCode });
        if (/(?:3000|ai agent.*not available|agent.*not available)/i.test([reason, contextType, contextReason, closeReason, closeCode || ''].join(' '))) {
          console.warn('[ORBIT X] ElevenLabs agent is unavailable; switching immediately to Gemini fallback.');
          void activateGeminiFallback('elevenlabs_agent_unavailable', S.lastUserText);
          return;
        }
        scheduleReconnect(generation, details);
      },
      onError: (message, context) => {
        if (generation !== S.generation || attemptId !== S.attempt || S.provider !== 'elevenlabs' || disconnectHandled) return;
        const detail = [message, context?.message, context?.code, context?.error?.code, context?.error?.message]
          .filter(Boolean).join(' ').slice(0, 180);
        // A real transport failure also raises onDisconnect; only unusable-agent/auth errors are final here.
        if (S.session && !/(?:\b3000\b|agent.*not available|\b401\b|\b403\b|unauthori[sz]ed|permission|invalid (?:api )?(?:key|token)|authentication)/i.test(detail)) {
          diagVoice('sdk_error_ignored');
          return;
        }
        disconnectHandled = true;
        clearConnectionWatchdog();
        S.starting = false;
        const staleSession = S.session;
        S.session = null;
        if (staleSession) void Promise.resolve(staleSession.endSession()).catch(() => {});
        if (/(?:3000|ai agent.*not available|agent.*not available)/i.test(detail)) {
          console.warn('[ORBIT X] ElevenLabs agent is unavailable; switching immediately to Gemini fallback.');
          void activateGeminiFallback('elevenlabs_agent_unavailable', S.lastUserText);
        } else if (/\b(401|403)\b|unauthori[sz]ed|permission|invalid (?:api )?(?:key|token)|authentication/i.test(detail)) {
          if (S.fallbackActive) {
            console.warn('[ORBIT X] ElevenLabs fallback authorization failed; stopping bounded recovery:', detail);
            finishVoiceSession(generation, T('موتور پشتیبان صوتی احراز هویت نشد.', 'The backup voice engine could not authenticate.'));
          } else {
            console.warn('[ORBIT X] ElevenLabs authorization error; activating Gemini fallback:', detail);
            void activateGeminiFallback('elevenlabs_runtime_error', S.lastUserText);
          }
        } else {
          console.warn('[ORBIT X] transient ElevenLabs error; attempting primary reconnect:', detail);
          scheduleReconnect(generation, { reason: 'error' });
        }
      },
      onMessage: props => {
        if (generation !== S.generation || attemptId !== S.attempt || S.provider !== 'elevenlabs') return;
        addMessage(props);
      },
      onAgentChatResponsePart: part => {
        if (generation !== S.generation || attemptId !== S.attempt || S.provider !== 'elevenlabs') return;
        handleAgentChatResponsePart(part);
      },
      onIncomingEvent: event => {
        if (generation !== S.generation || attemptId !== S.attempt || S.provider !== 'elevenlabs') return;
        const eventType = String(event?.type || '');
        if (eventType === 'interruption') {
          S.agentSpeaking = false;
          clearReplyWatchdog();
          setState('listening');
          return;
        }
        if (eventType !== 'tentative_user_transcript' && eventType !== 'user_transcript') return;
        const transcriptEvent = event?.tentative_user_transcription_event ||
          event?.user_transcription_event || event?.user_transcript_event || {};
        const text = String(transcriptEvent?.user_transcript || '');
        if (text.trim()) {
          S.lastUserText = text.trim();
          updateVoiceStream('user', 'elevenlabs:user:active', text);
          if (eventType === 'tentative_user_transcript') {
            dispatchVoiceInterimMessage('user', S.lastUserText, 'elevenlabs');
          } else {
            // Dispatch the final ASR event immediately; display-message callbacks can follow later.
            dispatchVoiceMessage('user', S.lastUserText);
            armElevenLabsReplyWatchdog(S.lastUserText);
          }
        }
      },
      onModeChange: modeEvent => {
        if (generation !== S.generation || attemptId !== S.attempt || S.provider !== 'elevenlabs') return;
        const mode = String(modeEvent?.mode || modeEvent || '').toLowerCase();
        S.agentSpeaking = mode === 'speaking';
        if (mode === 'speaking') {
          clearReplyWatchdog();
          diagVoice('playback_start');
        }
        setState(mode === 'speaking' ? 'speaking' : mode === 'thinking' ? 'thinking' : 'listening');
      },
      onStatusChange: statusEvent => {
        if (generation !== S.generation || attemptId !== S.attempt || S.provider !== 'elevenlabs') return;
        const status = String(statusEvent?.status || '').toLowerCase();
        if (status === 'connecting' || status === 'disconnecting') setState('thinking');
        else if (status === 'connected') {
          connected = true;
          clearConnectionWatchdog();
          clearReconnectTimer();
          markVoiceTiming(timing, 'provider-connected');
          completeVoiceTiming(timing);
          setState('listening');
        }
      }
    });

    if (generation !== S.generation || attemptId !== S.attempt || !S.wanted || disconnectHandled || S.provider !== 'elevenlabs') {
      if (generation === S.generation && attemptId === S.attempt && S.provider === 'elevenlabs') S.starting = false;
      try { await session.endSession(); } catch (_) {}
      return;
    }
    S.session = session;
    S.starting = false;
    await applyMic();
    await applySpeaker();
    if (generation !== S.generation || attemptId !== S.attempt || !S.wanted || disconnectHandled || S.session !== session) {
      try { await session.endSession(); } catch (_) {}
      return;
    }
    startMeter(session);
    setState(connected ? 'listening' : 'thinking');
    clearStableTimer();
    if (S.reconnectAttempts > 0) {
      S.stableTimer = window.setTimeout(() => {
        if (generation === S.generation && attemptId === S.attempt && S.session === session) {
          S.reconnectAttempts = 0;
        }
      }, 30000);
    }
  } catch (error) {
    clearConnectionWatchdog();
    if (generation !== S.generation || attemptId !== S.attempt || !S.wanted) return;
    S.starting = false;
    stopMeter();
    const errorCode = String(error?.code || error?.name || 'Error').slice(0, 60);
    console.warn('[ORBIT X] ElevenLabs start failed:', { code: errorCode, retry });
    const micErrors = new Set(['NotAllowedError', 'NotFoundError', 'NotReadableError', 'OverconstrainedError', 'SecurityError', 'secure_context_required']);
    if (micErrors.has(errorCode)) {
      finishVoiceSession(generation, explain(error));
    } else if (retry && canRetryStart(error)) {
      scheduleReconnect(generation, { reason: 'error' });
    } else if (S.fallbackActive) {
      finishVoiceSession(generation, explain(error));
    } else {
      void activateGeminiFallback('elevenlabs_start_failed', S.lastUserText);
    }
  }
}
function start(options = {}) {
  if (voiceStartTask) return voiceStartTask;
  const task = startInternal(options);
  const tracked = task.finally(() => {
    if (voiceStartTask === tracked) voiceStartTask = null;
  });
  voiceStartTask = tracked;
  return tracked;
}

async function restartForVoice() {
  if (!OC.isActive()) return;
  const generation = ++S.generation;
  S.geminiResumeHandle = '';
  S.attempt++;
  clearConnectionWatchdog();
  clearReconnectTimer();
  clearStableTimer();
  clearReplyWatchdog();
  S.reconnectAttempts = 0;
  const current = S.session;
  const pendingGemini = S.gemini;
  S.session = null;
  S.gemini = null;
  S.wanted = false;
  S.starting = false;
  S.fallbackStarting = false;
  stopMeter();
  setState('thinking');
  if (current) {
    try { await current.endSession(); } catch (_) {}
  } else if (pendingGemini) {
    disposeGeminiState(pendingGemini);
  }
  if (generation !== S.generation || !OC.isActive()) return;
  await start();
}

function createCoalescedTaskRunner(task, shouldContinue) {
  let queued = false;
  let running = null;
  return function request() {
    queued = true;
    if (running) return running;
    const job = (async () => {
      while (queued && shouldContinue()) {
        queued = false;
        try { await task(); }
        catch (error) { console.warn('[ORBIT X] queued voice restart failed:', String(error?.code || error?.name || 'Error')); }
      }
    })();
    let tracked;
    tracked = job.finally(() => {
      if (running === tracked) running = null;
      if (queued && shouldContinue()) void request();
    });
    running = tracked;
    return tracked;
  };
}

let voiceSelectionRevision = 0;
const runQueuedVoiceRestart = createCoalescedTaskRunner(async () => {
  const revision = voiceSelectionRevision;
  const pendingStart = voiceStartTask;
  if (pendingStart) await pendingStart.catch(() => {});
  if (revision !== voiceSelectionRevision || !OC.isActive()) return;
  await restartForVoice();
}, () => OC.isActive());

function queueVoiceRestart() {
  if (!OC.isActive()) return Promise.resolve();
  voiceSelectionRevision++;
  return runQueuedVoiceRestart();
}

document.addEventListener('orbitx:conversation', event => {
  if (S.suppress) return;
  if (event.detail?.active) void start();
  else void stop();
});
document.addEventListener('orbitx:conversation-mute', event => {
  S.muted = !!event.detail?.muted;
  void applyMic();
});
document.addEventListener('orbitx:conversation-speaker', event => {
  S.speaker = !!event.detail?.on;
  void applySpeaker();
  if (!S.speaker) {
    try { OC.setOutputLevel(0); } catch (_) {}
  }
});
document.addEventListener('orbitx:conversation-preview', event => {
  S.previewing = !!event.detail?.playing;
  void applyMic();
});
/* The voice picker is rendered as .ob-vwrap directly under <body>, not inside
   #botPanel. Its actual open-state class is "open". Keep the active session alive
   while the picker is open so users can preview several choices, then reconnect once
   the sheet closes with the last selected voice. */
const voiceSheet = document.querySelector('body .ob-vwrap');
document.addEventListener('orbitx:conversation-voice', event => {
  if (!event.detail?.changed) {
    S.pendingVoice = false;
    return;
  }
  S.pendingVoice = true;
  // Also cover programmatic setVoice() calls made while the picker is already closed.
  if (!voiceSheet || !voiceSheet.classList.contains('open')) {
    S.pendingVoice = false;
    queueVoiceRestart();
  }
});
if (voiceSheet && window.MutationObserver) {
  const observer = new MutationObserver(() => {
    if (!voiceSheet.classList.contains('open') && S.pendingVoice) {
      S.pendingVoice = false;
      queueVoiceRestart();
    }
  });
  observer.observe(voiceSheet, { attributes: true, attributeFilter: ['class'] });
}

window.addEventListener('pagehide', () => { void stop(); }, { once: true });
window.OrbitConversationEngine = {
  version: '1.4.5',
  state: () => !S.wanted ? 'idle' : S.session ? 'connected' : 'connecting',
  isRunning: () => S.wanted || !!S.session,
  stop
};
warmGeminiStatus();
if (OC.isActive()) void start();
})();