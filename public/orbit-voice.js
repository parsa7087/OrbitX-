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
  suppress: false, pendingVoice: false, reconnectTimer: 0, reconnectAttempts: 0, stableTimer: 0
};
const RECONNECT_DELAYS = [800, 1700, 3400];
const MAX_RECONNECT_ATTEMPTS = RECONNECT_DELAYS.length;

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

function addMessage(props) {
  if (!log || !props) return;
  const text = String(props.message || props.text || props.content || '').trim();
  if (!text) return;
  const src = String(props.source || props.role || '').toLowerCase();
  const role = src === 'user' ? 'user' : 'assistant';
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
  try { window.dispatchEvent(new CustomEvent('orbitvoice:message', { detail: { role, text } })); } catch (_) {}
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
    for (const url of ['https://esm.sh/@elevenlabs/client@1.44.0', 'https://cdn.jsdelivr.net/npm/@elevenlabs/client@1.44.0/+esm']) {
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

function warmVoiceTransport() {
  try {
    for (const origin of ['https://esm.sh', 'https://cdn.jsdelivr.net', 'https://api.elevenlabs.io']) {
      if (document.head.querySelector('link[rel="preconnect"][href="' + origin + '"]')) continue;
      const link = document.createElement('link');
      link.rel = 'preconnect';
      link.href = origin;
      link.crossOrigin = 'anonymous';
      document.head.appendChild(link);
    }
  } catch (_) {}
  const warm = () => { void loadSdk().catch(() => {}); };
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(warm, { timeout: 1200 });
  else window.setTimeout(warm, 180);
}

async function fetchVoiceToken(voiceKey) {
  const memoryBridge = window.ORBITAI_CHAT_MEMORY;
  if (memoryBridge?.ready?.then) await memoryBridge.ready.catch(() => false);
  const conversationId = typeof memoryBridge?.conversationId === 'function' ? memoryBridge.conversationId() : '';
  const params = new URLSearchParams();
  if (conversationId) params.set('conversationId', conversationId);
  if (voiceKey) params.set('voice', voiceKey);
  const suffix = params.toString() ? '?' + params.toString() : '';
  const response = await fetch('/api/voice/token' + suffix, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.token) {
    const error = new Error(payload.error || 'VOICE_TOKEN_FAILED');
    error.code = payload.code || 'VOICE_TOKEN_FAILED';
    throw error;
  }
  return payload.token;
}

async function loadVoices() {
  OC.setVoicesState('loading');
  try {
    const response = await fetch('/api/voice/voices', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const payload = await response.json();
    const voices = Array.isArray(payload.voices) ? payload.voices : [];
    OC.setVoices(voices.map(voice => ({
      id: voice.id,
      name: voice.name,
      desc: voice.desc,
      descEn: voice.descEn,
      preview: voice.preview
    })));
    OC.setVoicesState('ready');
  } catch (error) {
    console.warn('[ORBIT X] voice list could not be loaded:', String(error?.name || 'Error'));
    OC.setVoicesState('error');
  }
}
window.addEventListener('orbitx:conversation-voices-retry', loadVoices);
void loadVoices();

async function ensureMic() {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error('secure_context_required'), { code: 'secure_context_required' });
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  stream.getTracks().forEach(track => track.stop());
}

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
  }, 90);
}

function clearReconnectTimer() {
  if (S.reconnectTimer) window.clearTimeout(S.reconnectTimer);
  S.reconnectTimer = 0;
}
function clearStableTimer() {
  if (S.stableTimer) window.clearTimeout(S.stableTimer);
  S.stableTimer = 0;
}
function finishVoiceSession(generation, message) {
  if (generation !== S.generation) return;
  clearReconnectTimer();
  clearStableTimer();
  S.generation++;
  S.wanted = false;
  S.starting = false;
  S.session = null;
  S.reconnectAttempts = 0;
  S.previewing = false;
  stopMeter();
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

  S.session = null;
  S.starting = false;
  clearStableTimer();
  stopMeter();
  setState('thinking');
  if (S.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
    finishVoiceSession(generation, T(
      'اتصال صوتی پایدار نماند. اتصال اینترنت را بررسی کن و دوباره شروع کن.',
      'The voice connection could not be restored. Check your connection and try again.'
    ));
    return;
  }

  const attempt = ++S.reconnectAttempts;
  const delay = RECONNECT_DELAYS[attempt - 1];
  if (attempt === 1) {
    toast(T('ارتباط صوتی ناپایدار شد؛ در حال تلاش برای اتصال مجدد…', 'Voice connection dropped briefly. Reconnecting…'));
  }
  S.reconnectTimer = window.setTimeout(() => {
    S.reconnectTimer = 0;
    if (generation !== S.generation || !S.wanted || S.starting || S.session) return;
    void start({ retry: true });
  }, delay);
}

async function stop() {
  S.wanted = false;
  S.generation++;
  S.attempt++;
  clearReconnectTimer();
  clearStableTimer();
  S.reconnectAttempts = 0;
  const session = S.session;
  S.session = null;
  S.starting = false;
  S.previewing = false;
  stopMeter();
  setState('');
  if (session) {
    try { await session.endSession(); } catch (_) {}
  }
}

function explain(error) {
  const code = String(error?.code || error?.name || '');
  if (code === 'NotAllowedError' || code === 'SecurityError') return T('اجازه دسترسی به میکروفون داده نشد. مجوز مرورگر را فعال کن.', 'Microphone access was denied. Allow it in browser settings.');
  if (code === 'NotFoundError' || code === 'OverconstrainedError') return T('میکروفونی پیدا نشد.', 'No microphone was found.');
  if (code === 'VOICE_NOT_CONFIGURED') return T('اتصال ElevenLabs هنوز در Render کامل تنظیم نشده است.', 'ElevenLabs has not been fully configured on Render.');
  if (code === 'VOICE_TOKEN_FAILED' || code === 'VOICE_TOKEN_UNREACHABLE') return T('دریافت مجوز مکالمه از ElevenLabs ناموفق بود. کلید و مجوز API را بررسی کن.', 'ElevenLabs could not issue a conversation token. Check API key permissions.');
  if (code === 'VOICE_ENGINE_NOT_READY') return T('موتور این صدا هنوز آماده نیست؛ صدای فعلی حفظ می‌شود.', 'This voice engine is not ready yet; your current voice is kept.');
  if (code === 'VOICE_ORIGIN_FORBIDDEN') return T('آدرس وب‌سایت در فهرست مجاز مکالمه صوتی نیست.', 'This website origin is not allowed.');
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return T('مکالمه زنده فقط روی HTTPS و مرورگر سازگار کار می‌کند.', 'Live voice requires HTTPS and a supported browser.');
  return T('شروع مکالمه زنده ممکن نشد. دوباره تلاش کن.', 'Could not start live conversation. Try again.');
}

async function start(options = {}) {
  const retry = options?.retry === true;
  if (S.starting || S.session || (!retry && S.wanted)) return;
  if (!retry) {
    clearReconnectTimer();
    clearStableTimer();
    S.reconnectAttempts = 0;
    S.wanted = true;
    S.generation++;
  }
  if (!S.wanted) return;
  S.starting = true;
  const generation = S.generation;
  const attemptId = ++S.attempt;
  let disconnectHandled = false;
  S.muted = !!OC.isMuted?.();
  S.speaker = OC.isSpeakerOn ? !!OC.isSpeakerOn() : true;
  setState('thinking');

  try {
    await ensureMic();
    const voiceKey = String(OC.getVoice?.() || '').trim().toLowerCase();
    const modulePromise = loadSdk();
    let token;
    try {
      token = await fetchVoiceToken(voiceKey);
    } catch (error) {
      if (voiceKey && error?.code === 'VOICE_ENGINE_NOT_READY') {
        toast(T('این صدا هنوز روی سرور آماده نیست؛ صدای پیش‌فرض استفاده می‌شود.', 'This voice is not ready yet; using the default voice.'));
        token = await fetchVoiceToken('');
      } else throw error;
    }
    const module = await modulePromise;
    if (generation !== S.generation || attemptId !== S.attempt || !S.wanted) return;

    const session = await module.Conversation.startSession({
      conversationToken: token,
      connectionType: 'webrtc',
      onConnect: () => {
        if (generation !== S.generation || attemptId !== S.attempt) return;
        S.starting = false;
        setState('listening');
      },
      onDisconnect: details => {
        if (generation !== S.generation || attemptId !== S.attempt || disconnectHandled) return;
        disconnectHandled = true;
        const reason = String(details?.reason || 'unknown').slice(0, 24);
        const contextType = String(details?.context?.type || '').slice(0, 48);
        const contextReason = String(details?.context?.reason || '').slice(0, 100);
        const closeReason = String(details?.closeReason || '').slice(0, 100);
        const closeCode = Number(details?.closeCode) || undefined;
        console.warn('[ORBIT X] voice session disconnected:', { reason, contextType, contextReason, closeReason, closeCode });
        scheduleReconnect(generation, details);
      },
      onError: (message, context) => {
        if (generation !== S.generation || attemptId !== S.attempt) return;
        const detail = String(message || context?.message || 'Unknown voice error').slice(0, 120);
        console.warn('[ORBIT X] voice browser error:', detail);
      },
      onMessage: addMessage,
      onModeChange: modeEvent => {
        if (generation !== S.generation || attemptId !== S.attempt) return;
        const mode = String(modeEvent?.mode || modeEvent || '').toLowerCase();
        setState(mode === 'speaking' ? 'speaking' : mode === 'thinking' ? 'thinking' : 'listening');
      },
      onStatusChange: statusEvent => {
        if (generation !== S.generation || attemptId !== S.attempt) return;
        const status = String(statusEvent?.status || '').toLowerCase();
        if (status === 'connecting' || status === 'disconnecting') setState('thinking');
        else if (status === 'connected') setState('listening');
      }
    });

    if (generation !== S.generation || attemptId !== S.attempt || !S.wanted || disconnectHandled) {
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
    setState('listening');
    clearStableTimer();
    if (S.reconnectAttempts > 0) {
      S.stableTimer = window.setTimeout(() => {
        if (generation === S.generation && attemptId === S.attempt && S.session === session) {
          S.reconnectAttempts = 0;
        }
      }, 30000);
    }
  } catch (error) {
    if (generation !== S.generation || attemptId !== S.attempt || !S.wanted) return;
    S.starting = false;
    stopMeter();
    console.warn('[ORBIT X] voice start failed:', String(error?.code || error?.name || 'Error').slice(0, 60));
    if (canRetryStart(error)) {
      scheduleReconnect(generation, { reason: 'error' });
    } else {
      finishVoiceSession(generation, explain(error));
    }
  }
}
async function restartForVoice() {
  if (!OC.isActive()) return;
  const generation = ++S.generation;
  S.attempt++;
  clearReconnectTimer();
  clearStableTimer();
  S.reconnectAttempts = 0;
  const current = S.session;
  S.session = null;
  S.wanted = false;
  S.starting = false;
  stopMeter();
  setState('thinking');
  if (current) {
    try { await current.endSession(); } catch (_) {}
  }
  if (generation !== S.generation || !OC.isActive()) return;
  await start();
}

let restartPromise = null;
function queueVoiceRestart() {
  if (!OC.isActive() || restartPromise) return;
  restartPromise = restartForVoice().finally(() => { restartPromise = null; });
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
document.addEventListener('orbitx:conversation-voice', event => {
  S.pendingVoice = !!event.detail?.changed;
});

/* Defer reconnect until the voice sheet closes so previewing multiple options never
   tears down the live call repeatedly. The new token maps to the same ORBIT X chat ID,
   preserving the transcript and long-term memory when the new session starts. */
const voiceSheet = document.querySelector('#botPanel .ob-vs');
if (voiceSheet && window.MutationObserver) {
  const observer = new MutationObserver(() => {
    if (!voiceSheet.classList.contains('sheet-open') && S.pendingVoice) {
      S.pendingVoice = false;
      queueVoiceRestart();
    }
  });
  observer.observe(voiceSheet, { attributes: true, attributeFilter: ['class'] });
}

window.addEventListener('pagehide', () => { void stop(); }, { once: true });
window.OrbitConversationEngine = {
  version: '1.3.0',
  state: () => !S.wanted ? 'idle' : S.session ? 'connected' : 'connecting',
  isRunning: () => S.wanted || !!S.session,
  stop
};
warmVoiceTransport();
if (OC.isActive()) void start();
})();