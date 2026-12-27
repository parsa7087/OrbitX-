import { randomUUID } from 'node:crypto';
import WebSocket, { WebSocketServer } from 'ws';

const GEMINI_LIVE_PATH = '/api/voice/gemini-live';
const GEMINI_LIVE_ENDPOINT = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const GEMINI_SUPPORTED_MODELS = new Set(['gemini-4-live', 'gemini-3.8-live', 'gemini-live-1']);
const GEMINI_DEFAULT_MODEL = 'gemini-4-live';
// Voice presets are model-specific. Never forward a voice name that is not documented
// for the selected model; Gemini Live 1 has a separate preset library.
const GEMINI_VOICE_NAMES_BY_MODEL = new Map([
  ['gemini-4-live', new Set(['Achird', 'Algieba', 'Aoede', 'Sulafat'])],
  ['gemini-3.8-live', new Set(['Achird', 'Algieba', 'Aoede', 'Sulafat'])],
  ['gemini-live-1', new Set(['Fola', 'Puck', 'Charon'])]
]);
export function isAllowedGeminiVoice(model, voiceName = '') {
  const name = String(voiceName || '').trim();
  if (!name) return true;
  return Boolean(GEMINI_VOICE_NAMES_BY_MODEL.get(String(model || '').trim())?.has(name));
}
const MAX_ACTIVE_SESSIONS = 5;
// Application admission control, not a Google project quota. Allow bounded reconnect bursts
// across the single Render instance while MAX_ACTIVE_SESSIONS remains the hard concurrency guard.
const MAX_STARTS_PER_MINUTE = 20;
const SESSION_START_WINDOW_MS = 60000;
const recentStarts = [];
const MAX_MESSAGE_BYTES = 512 * 1024;
// Keep a generous frame allowance for older already-open clients and high-rate
// microphone devices while the adaptive client targets <=48 frames/second.
// Audio bytes remain independently bounded, so this is not an unlimited stream.
const MAX_AUDIO_MESSAGES_PER_WINDOW = 1200;
const MAX_AUDIO_BYTES_PER_WINDOW = 2 * 1024 * 1024;
const MAX_CONTROL_MESSAGES_PER_WINDOW = 60;
const MESSAGE_WINDOW_MS = 10000;
const MAX_CLIENT_HEARTBEATS_PER_MINUTE = 10;
const UPSTREAM_KEEPALIVE_INTERVAL_MS = 25000;
const UPSTREAM_IDLE_TIMEOUT_MS = 55000;

export function createGeminiInboundMessageGuard(options = {}) {
  const windowMs = Math.max(1000, Number(options.windowMs) || MESSAGE_WINDOW_MS);
  const maxAudioMessages = Math.max(1, Number(options.maxAudioMessages) || MAX_AUDIO_MESSAGES_PER_WINDOW);
  const maxAudioBytes = Math.max(1024, Number(options.maxAudioBytes) || MAX_AUDIO_BYTES_PER_WINDOW);
  const maxControlMessages = Math.max(1, Number(options.maxControlMessages) || MAX_CONTROL_MESSAGES_PER_WINDOW);
  let windowStartedAt = null;
  let audioMessages = 0;
  let audioBytes = 0;
  let controlMessages = 0;

  return (rawBytes, payload, now = Date.now()) => {
    const timestamp = Number.isFinite(Number(now)) ? Number(now) : Date.now();
    if (windowStartedAt === null || timestamp < windowStartedAt || timestamp - windowStartedAt >= windowMs) {
      windowStartedAt = timestamp;
      audioMessages = 0;
      audioBytes = 0;
      controlMessages = 0;
    }

    const audioData = payload?.realtimeInput?.audio?.data;
    if (typeof audioData === 'string' && audioData.length > 0) {
      audioMessages++;
      audioBytes += Math.max(0, Number(rawBytes) || 0);
      const allowed = audioMessages <= maxAudioMessages && audioBytes <= maxAudioBytes;
      return {
        allowed,
        reason: allowed ? '' : audioMessages > maxAudioMessages ? 'audio_message_rate' : 'audio_byte_rate',
        audioMessages,
        audioBytes,
        controlMessages
      };
    }

    controlMessages++;
    const allowed = controlMessages <= maxControlMessages;
    return {
      allowed,
      reason: allowed ? '' : 'control_message_rate',
      audioMessages,
      audioBytes,
      controlMessages
    };
  };
}


export function parseGeminiClientHeartbeat(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Object.keys(payload).length !== 1) return null;
  const marker = payload.orbitx;
  if (!marker || typeof marker !== 'object' || Array.isArray(marker)) return null;
  const keys = Object.keys(marker);
  if (keys.length !== 2 || !keys.includes('type') || !keys.includes('seq') || marker.type !== 'ping') return null;
  return Number.isSafeInteger(marker.seq) && marker.seq >= 0 ? marker.seq : null;
}

function configuredModel() {
  const value = String(process.env.GEMINI_LIVE_MODEL || '').trim();
  return GEMINI_SUPPORTED_MODELS.has(value) ? value : GEMINI_DEFAULT_MODEL;
}
function configuredApiKey() {
  const primary = String(process.env.GEMINI_API_KEY || '').trim();
  if (primary) return primary;
  return String(process.env.GEMINI_TTS_API_KEY || '').trim();
}
function configuredApiKeySource() {
  if (String(process.env.GEMINI_API_KEY || '').trim()) return 'GEMINI_API_KEY';
  if (String(process.env.GEMINI_TTS_API_KEY || '').trim()) return 'GEMINI_TTS_API_KEY';
  return null;
}
function normalizeOrigin(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password ||
        parsed.pathname !== '/' || parsed.search || parsed.hash) return '';
    return parsed.origin;
  } catch (_) { return ''; }
}
function allowedOrigins() {
  // Trust only an explicit allowlist. Never add a request-derived Host or
  // forwarded-protocol value to the WebSocket Origin allowlist.
  return new Set(
    String(process.env.VOICE_ALLOWED_ORIGINS || 'https://orbit-x-ai.onrender.com')
      .split(',').map(normalizeOrigin).filter(Boolean)
  );
}
export function isAllowedGeminiOrigin(request) {
  const origin = normalizeOrigin(request?.headers?.origin);
  return Boolean(origin && allowedOrigins().has(origin));
}
function writeUpgradeError(socket, status, code) {
  if (socket.destroyed) return;
  const phrases = { 400: 'Bad Request', 403: 'Forbidden', 429: 'Too Many Requests', 503: 'Service Unavailable' };
  const body = JSON.stringify({ error: code });
  try {
    socket.end('HTTP/1.1 ' + status + ' ' + (phrases[status] || 'Error') + '\r\n' +
      'Content-Type: application/json; charset=utf-8\r\n' +
      'Cache-Control: no-store\r\n' +
      'Connection: close\r\n' +
      'Content-Length: ' + Buffer.byteLength(body) + '\r\n\r\n' + body);
  } catch (_) { socket.destroy(); }
}
function safeSend(socket, payload) {
  if (socket.readyState !== WebSocket.OPEN) return;
  try { socket.send(JSON.stringify(payload)); } catch (_) {}
}

function safeGoogleReason(reason) {
  const value = Buffer.isBuffer(reason) ? reason.toString('utf8') : String(reason || '');
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[redacted]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]')
    .replace(/(api[_ -]?key|token|secret)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
    .replace(/\bhttps?:[^\s]+/gi, '[url]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}
function quotaCode(detail) {
  const value = String(detail || '').toLowerCase();
  if (/per day|daily|requests.?day|day limit|daily quota|per.?day/.test(value)) return 'GEMINI_DAILY_LIMIT';
  return 'GEMINI_RATE_LIMITED';
}
function classifyGoogleClose(code, reason) {
  const detail = String(reason || '').toLowerCase();
  if (/resource_exhausted|quota|rate.?limit|requests per day|daily limit/.test(detail)) return quotaCode(detail);
  // A resumable session may remain attached to its previous socket briefly after a mobile disconnect.
  if (/already connected to an existing client|session is already connected/.test(detail)) return 'GEMINI_SESSION_ALREADY_CONNECTED';
  if (/api.?key|credential|unauthori[sz]ed|invalid key/.test(detail)) return 'GEMINI_AUTH_FAILED';
  if (/model.*(not found|unsupported|unavailable)|unknown model/.test(detail)) return 'GEMINI_MODEL_UNAVAILABLE';
  if (/permission|access denied|not enabled|forbidden/.test(detail)) return 'GEMINI_PERMISSION_DENIED';
  if (code === 1008) return 'GEMINI_PERMISSION_DENIED';
  if (code === 1007) return 'GEMINI_SETUP_INVALID';
  if (code === 1013) return 'GEMINI_RATE_LIMITED';
  if (code === 1000) return 'GEMINI_SESSION_CLOSED';
  return 'GEMINI_UPSTREAM_UNAVAILABLE';
}
function classifyGoogleHttpError(status, reason) {
  const detail = String(reason || '').toLowerCase();
  if (status === 401) return 'GEMINI_AUTH_FAILED';
  if (status === 403) return 'GEMINI_PERMISSION_DENIED';
  if (status === 404) return 'GEMINI_MODEL_UNAVAILABLE';
  if (status === 429) return quotaCode(detail);
  if (status === 400) return 'GEMINI_SETUP_INVALID';
  return 'GEMINI_UPSTREAM_UNAVAILABLE';
}
function classifyGoogleMessage(payload) {
  const error = payload && typeof payload === 'object' ? payload.error : null;
  if (!error) return '';
  const status = Number(error.code) || 0;
  const detail = [error.status, error.message, error.details?.[0]?.reason].filter(Boolean).join(' ');
  return classifyGoogleHttpError(status, detail);
}

export function geminiLiveStatus(_req, res) {
  // This read-only endpoint exposes availability metadata only (never the API key).
  // Do not reject it from Fetch Metadata: direct navigation and some WebViews mark
  // a harmless status GET as cross-site even when the voice client is same-origin.
  res.set('Cache-Control', 'no-store');
  const model = configuredModel();
  return res.json({
    enabled: Boolean(configuredApiKey()),
    credentialSource: configuredApiKeySource(),
    provider: 'google',
    model,
    modelRequiresPaidTier: model === 'gemini-live-1',
    maxConcurrentSessions: MAX_ACTIVE_SESSIONS,
    maxSessionStartsPerMinute: MAX_STARTS_PER_MINUTE
  });
}

export async function geminiLiveToken(req, res) {
  res.set('Cache-Control', 'no-store');
  if (!isAllowedGeminiOrigin(req)) {
    return res.status(403).json({ error: 'The browser origin is not allowed for Gemini Live.', code: 'GEMINI_ORIGIN_FORBIDDEN' });
  }
  const apiKey = configuredApiKey();
  if (!apiKey) {
    return res.status(503).json({ error: 'Gemini Live is not configured.', code: 'GEMINI_NOT_CONFIGURED' });
  }
  const startedAt = Date.now();
  const now = Date.now();
  const expireTime = new Date(now + 30 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(now + 60 * 1000).toISOString();
  let upstream;
  try {
    upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ uses: 1, expireTime, newSessionExpireTime }),
      signal: AbortSignal.timeout(9000)
    });
  } catch (error) {
    console.warn('[ORBIT X] Gemini ephemeral token request failed:', {
      errorName: String(error?.name || 'Error').slice(0, 40),
      elapsedMs: Date.now() - startedAt
    });
    return res.status(502).json({ error: 'Gemini Live could not issue a temporary session token.', code: 'GEMINI_TOKEN_UNAVAILABLE' });
  }
  let payload = {};
  try { payload = await upstream.json(); } catch (_) {}
  if (!upstream.ok) {
    const googleMessage = String(payload?.error?.message || payload?.error?.status || '');
    const classified = classifyGoogleHttpError(Number(upstream.status) || 0, googleMessage);
    const code = Number(upstream.status) === 400 ? 'GEMINI_TOKEN_UNAVAILABLE' : classified;
    console.warn('[ORBIT X] Gemini ephemeral token service rejected the request:', {
      status: Number(upstream.status) || 0, code, elapsedMs: Date.now() - startedAt
    });
    const httpStatus = [401, 403, 429].includes(Number(upstream.status)) ? Number(upstream.status) : 502;
    return res.status(httpStatus).json({ error: 'Gemini Live temporary authentication is unavailable.', code });
  }
  const token = String(payload?.name || '');
  if (!/^auth_tokens\/[A-Za-z0-9_-]{20,}$/.test(token)) {
    console.warn('[ORBIT X] Gemini ephemeral token response had no valid token name:', {
      elapsedMs: Date.now() - startedAt
    });
    return res.status(502).json({ error: 'Gemini Live returned an invalid temporary token.', code: 'GEMINI_TOKEN_UNAVAILABLE' });
  }
  console.info('[ORBIT X] Gemini ephemeral session token issued:', {
    expiresInMs: 30 * 60 * 1000, elapsedMs: Date.now() - startedAt
  });
  return res.json({ token, expiresAt: expireTime });
}

export function attachGeminiLiveProxy(httpServer) {



  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
    perMessageDeflate: false,
    clientTracking: true
  });
  const active = new Set();

  httpServer.on('upgrade', (request, socket, head) => {
    let pathname = '';
    try { pathname = new URL(request.url || '/', 'http://localhost').pathname; } catch (_) {}
    if (pathname !== GEMINI_LIVE_PATH) return;

    const apiKey = configuredApiKey();
    if (!apiKey) return writeUpgradeError(socket, 503, 'GEMINI_NOT_CONFIGURED');
    if (request.method !== 'GET') return writeUpgradeError(socket, 400, 'GEMINI_BAD_UPGRADE');
    // Origin is the authoritative browser boundary for WebSocket handshakes.
    // Sec-Fetch-Site is advisory and can be "cross-site" in embedded WebViews;
    // allowing it only when the exact Origin is approved avoids false blocks.
    if (!isAllowedGeminiOrigin(request)) {
      return writeUpgradeError(socket, 403, 'GEMINI_ORIGIN_FORBIDDEN');
    }
    if (active.size >= MAX_ACTIVE_SESSIONS) {
      console.warn('[ORBIT X] Gemini Live local concurrency guard rejected a new session:', {
        activeSessions: active.size, localLimit: MAX_ACTIVE_SESSIONS
      });
      return writeUpgradeError(socket, 429, 'GEMINI_CAPACITY_LIMIT');
    }
    const now = Date.now();
    while (recentStarts.length && now - recentStarts[0] >= SESSION_START_WINDOW_MS) recentStarts.shift();
    if (recentStarts.length >= MAX_STARTS_PER_MINUTE) {
      console.warn('[ORBIT X] Gemini Live local start-rate guard rejected a new session:', {
        startsInWindow: recentStarts.length, windowMs: SESSION_START_WINDOW_MS,
        localLimit: MAX_STARTS_PER_MINUTE
      });
      return writeUpgradeError(socket, 429, 'GEMINI_RATE_LIMITED');
    }
    recentStarts.push(now);

    wss.handleUpgrade(request, socket, head, client => {
      active.add(client);
      const model = configuredModel();
      const upstreamUrl = new URL(GEMINI_LIVE_ENDPOINT);
      upstreamUrl.searchParams.set('key', apiKey);
      const upstream = new WebSocket(upstreamUrl.toString(), {
        handshakeTimeout: 12000,
        maxPayload: 2 * 1024 * 1024,
        perMessageDeflate: false
      });
      const connectionId = randomUUID();
      let setupReceived = false;
      let pendingSetupMessage = null;
      let closed = false;
      let cleanupReason = '';
      let clientCloseCode = 0;
      let clientCloseReason = '';
      let upstreamTransportError = false;
      const inboundMessageGuard = createGeminiInboundMessageGuard();
      let upstreamOpened = false;
      let upstreamKeepaliveTimer = 0;
      let lastUpstreamActivityAt = 0;
      let heartbeatWindowStartedAt = Date.now();
      let heartbeatCount = 0;
      const setupTimer = setTimeout(() => {
        if (!setupReceived && !closed) {
          safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_SETUP_TIMEOUT' } });
          try { client.close(1011, 'Gemini setup timeout'); } catch (_) {}
          try { upstream.terminate(); } catch (_) {}
        }
      }, 20000);

      const cleanup = (reason = 'proxy_cleanup') => {
        if (closed) return;
        closed = true;
        cleanupReason = String(reason || 'proxy_cleanup').slice(0, 48);
        clearTimeout(setupTimer);
        if (upstreamKeepaliveTimer) clearInterval(upstreamKeepaliveTimer);
        upstreamKeepaliveTimer = 0;
        active.delete(client);
        if (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING) {
          try { upstream.close(1000, 'Peer closed'); } catch (_) {}
        }
        if (client.readyState === WebSocket.OPEN || client.readyState === WebSocket.CONNECTING) {
          try { client.close(1000, 'Peer closed'); } catch (_) {}
        }
      };

      client.on('message', (raw, isBinary) => {
        if (closed || isBinary || raw.length > MAX_MESSAGE_BYTES) {
          if (!closed && (isBinary || raw.length > MAX_MESSAGE_BYTES)) {
            safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_MESSAGE_INVALID' } });
            cleanup();
          }
          return;
        }
        let payload;
        try { payload = JSON.parse(raw.toString()); } catch (_) {
          safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_MESSAGE_INVALID' } });
          cleanup();
          return;
        }
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_MESSAGE_INVALID' } });
          cleanup();
          return;
        }
        const heartbeatSeq = parseGeminiClientHeartbeat(payload);
        if (heartbeatSeq !== null) {
          if (!setupReceived || upstream.readyState !== WebSocket.OPEN) {
            safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_HEARTBEAT_UPSTREAM_UNAVAILABLE' } });
            cleanup('heartbeat_upstream_unavailable');
            return;
          }
          const heartbeatNow = Date.now();
          if (heartbeatNow < heartbeatWindowStartedAt || heartbeatNow - heartbeatWindowStartedAt >= 60000) {
            heartbeatWindowStartedAt = heartbeatNow;
            heartbeatCount = 0;
          }
          heartbeatCount++;
          if (heartbeatCount > MAX_CLIENT_HEARTBEATS_PER_MINUTE) {
            safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_HEARTBEAT_RATE_LIMIT' } });
            cleanup('heartbeat_rate_limit');
            return;
          }
          safeSend(client, { orbitx: { type: 'pong', seq: heartbeatSeq } });
          return;
        }
        const keys = Object.keys(payload);
        if (keys.length !== 1 || !['setup', 'realtimeInput', 'clientContent'].includes(keys[0])) {
          safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_MESSAGE_INVALID' } });
          cleanup();
          return;
        }
        if (keys[0] === 'setup') {
          const requested = String(payload.setup?.model || '').replace(/^models\//, '');
          const requestedVoiceName = String(
            payload.setup?.generationConfig?.speechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName || ''
          ).trim();
          const isAllowedVoice = isAllowedGeminiVoice(requested, requestedVoiceName);
          const isDedicatedPersianVoiceSession =
            Boolean(requestedVoiceName) && isAllowedVoice && GEMINI_SUPPORTED_MODELS.has(requested);
          if (setupReceived || !isAllowedVoice || (requested !== model && !isDedicatedPersianVoiceSession)) {
            safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_MODEL_INVALID' } });
            cleanup();
            return;
          }
          setupReceived = true;
          clearTimeout(setupTimer);
        } else if (!setupReceived) {
          safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_SETUP_REQUIRED' } });
          cleanup();
          return;
        }
        const traffic = inboundMessageGuard(raw.length, payload);
        if (!traffic.allowed) {
          console.warn('[ORBIT X] Gemini Live proxy traffic guard rejected client input:', {
            reason: traffic.reason,
            audioMessages: traffic.audioMessages,
            audioBytes: traffic.audioBytes,
            controlMessages: traffic.controlMessages
          });
          safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_PROXY_TRAFFIC_LIMIT' } });
          cleanup();
          return;
        }
        if (upstream.readyState !== WebSocket.OPEN) {
          // The browser can send its setup as soon as its Render WebSocket opens.
          // Queue only that first frame while the upstream Google handshake completes;
          // no audio or other client traffic is accepted before the setup reaches Google.
          if (keys[0] !== 'setup' || pendingSetupMessage) {
            safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_SETUP_REQUIRED' } });
            cleanup();
            return;
          }
          pendingSetupMessage = raw;
          return;
        }
        try { upstream.send(raw); }
        catch (_) { cleanup(); }
      });

      upstream.on('open', () => {
        upstreamOpened = true;
        lastUpstreamActivityAt = Date.now();
        upstreamKeepaliveTimer = setInterval(() => {
          if (closed || upstream.readyState !== WebSocket.OPEN) return;
          const now = Date.now();
          if (lastUpstreamActivityAt && now - lastUpstreamActivityAt > UPSTREAM_IDLE_TIMEOUT_MS) {
            console.warn('[ORBIT X] Gemini Live upstream keepalive expired:', { connectionId, idleMs: now - lastUpstreamActivityAt });
            safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_UPSTREAM_HEARTBEAT_TIMEOUT', connectionId } });
            try { upstream.terminate(); } catch (_) { cleanup('upstream_keepalive_timeout'); }
            return;
          }
          try { upstream.ping(); }
          catch (_) {
            safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_UPSTREAM_HEARTBEAT_FAILED', connectionId } });
            try { upstream.terminate(); } catch (_) { cleanup('upstream_keepalive_failed'); }
          }
        }, UPSTREAM_KEEPALIVE_INTERVAL_MS);
        if (pendingSetupMessage) {
          const firstFrame = pendingSetupMessage;
          pendingSetupMessage = null;
          try { upstream.send(firstFrame); }
          catch (_) { cleanup(); return; }
        }
        safeSend(client, { orbitx: { type: 'proxy_ready', connectionId } });
      });
      upstream.on('pong', () => { lastUpstreamActivityAt = Date.now(); });
      upstream.on('message', (data, isBinary) => {
        if (closed || client.readyState !== WebSocket.OPEN) return;
        lastUpstreamActivityAt = Date.now();
        if (!isBinary) {
          try {
            const payload = JSON.parse(data.toString('utf8'));
            const publicCode = classifyGoogleMessage(payload);
            if (publicCode) {
              console.warn('[ORBIT X] Google Gemini Live returned an API error:', {
                publicCode,
                googleStatus: String(payload?.error?.status || '').slice(0, 48)
              });
              safeSend(client, { orbitx: { type: 'proxy_error', code: publicCode } });
              cleanup();
              return;
            }
          } catch (_) {}
        }
        try { client.send(data, { binary: isBinary }); }
        catch (_) { cleanup(); }
      });
      upstream.on('unexpected-response', (_request, response) => {
        const status = Number(response.statusCode) || 0;
        const code = classifyGoogleHttpError(status, '');
        console.warn('[ORBIT X] Google Gemini Live handshake rejected:', { status, code });
        safeSend(client, { orbitx: { type: 'proxy_error', code, upstreamStatus: status } });
        cleanup();
      });
      upstream.on('error', error => {
        upstreamTransportError = true;
        console.warn('[ORBIT X] Google Gemini Live transport error:', {
          connectionId,
          name: String(error?.name || 'Error').slice(0, 40),
          opened: upstreamOpened,
          readyState: upstream.readyState
        });
        // ws emits close after a transport error. Let the close handler retain the
        // provider's close code/reason before ending the browser-side socket.
        if (!closed && upstream.readyState !== WebSocket.CLOSED) {
          try { upstream.terminate(); } catch (_) {}
        }
      });
      upstream.on('close', (code, reason) => {
        const providerReason = safeGoogleReason(reason);
        const publicCode = classifyGoogleClose(Number(code) || 0, providerReason);
        console.warn('[ORBIT X] Google Gemini Live upstream closed:', {
          connectionId,
          closeCode: Number(code) || 0,
          publicCode,
          reason: providerReason || undefined,
          initiatedBy: closed ? cleanupReason : upstreamTransportError ? 'upstream_transport_error' : 'upstream',
          localCleanup: closed,
          clientCloseCode: clientCloseCode || undefined,
          clientCloseReason: clientCloseReason || undefined,
          opened: upstreamOpened,
          setupReceived
        });
        if (!closed && client.readyState === WebSocket.OPEN) {
          safeSend(client, { orbitx: { type: 'proxy_error', code: publicCode, closeCode: Number(code) || 0, connectionId } });
        }
        cleanup('upstream_close');
      });
      client.on('close', (code, reason) => {
        clientCloseCode = Number(code) || 0;
        clientCloseReason = safeGoogleReason(reason);
        cleanup('client_close');
      });
      client.on('error', () => cleanup('client_error'));
    });
  });

  httpServer.on('close', () => {
    for (const client of active) {
      try { client.close(1001, 'Server shutting down'); } catch (_) {}
    }
    try { wss.close(); } catch (_) {}
  });
  console.info('[ORBIT X] Google Gemini Live proxy attached at ' + GEMINI_LIVE_PATH + '; model: ' + configuredModel() + '.');
  return wss;
}
