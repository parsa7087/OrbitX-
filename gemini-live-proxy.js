import WebSocket, { WebSocketServer } from 'ws';

const GEMINI_LIVE_PATH = '/api/voice/gemini-live';
const GEMINI_LIVE_ENDPOINT = 'wss://live.deepfa.ir/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const MAX_ACTIVE_SESSIONS = 16;
const MAX_MESSAGE_BYTES = 512 * 1024;
const MAX_MESSAGES_PER_WINDOW = 220;
const MESSAGE_WINDOW_MS = 10000;

function configuredModel() {
  const value = String(process.env.GEMINI_LIVE_MODEL || 'gemini-3.8-live').trim();
  return /^gemini-[a-z0-9.-]+-live$/i.test(value) ? value : 'gemini-3.8-live';
}
function allowedOrigins() {
  return new Set(String(process.env.VOICE_ALLOWED_ORIGINS || 'https://orbit-x-ai.onrender.com')
    .split(',').map(value => value.trim()).filter(Boolean));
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

function safeProviderReason(reason) {
  const value = Buffer.isBuffer(reason) ? reason.toString('utf8') : String(reason || '');
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/sk-dfa-[A-Za-z0-9._-]+/gi, '[redacted]')
    .replace(/(api[_ -]?key|token|secret)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
    .replace(/\bhttps?:[^\s]+/gi, '[url]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

function classifyDeepFaClose(code, reason) {
  const detail = String(reason || '').toLowerCase();
  if (code === 1008) {
    if (/credit|balance|insufficient|fund|payment|اعتبار|موجودی|شارژ|خرید/.test(detail)) {
      return 'GEMINI_CREDIT_REQUIRED';
    }
    if (/model|مدل|not allowed|model.?access|model.?restriction/.test(detail)) {
      return 'GEMINI_MODEL_NOT_ALLOWED';
    }
    if (/\bip\b|address|allowed.?ip|آدرس/.test(detail)) {
      return 'GEMINI_IP_REJECTED';
    }
    if (/api.?key|credential|auth|unauthori[sz]ed|کلید|احراز/.test(detail)) {
      return 'GEMINI_AUTH_FAILED';
    }
    return 'GEMINI_POLICY_REJECTED';
  }
  if (code === 1007) return 'GEMINI_SETUP_INVALID';
  if (code === 1013) return 'GEMINI_TEMPORARY_OVERLOAD';
  if (code === 1000) return 'GEMINI_SESSION_CLOSED';
  return 'GEMINI_UPSTREAM_UNAVAILABLE';
}

export function geminiLiveStatus(req, res) {
  res.set('Cache-Control', 'no-store');
  if (String(req.get('sec-fetch-site') || '').toLowerCase() === 'cross-site') {
    return res.status(403).json({ enabled: false, code: 'GEMINI_ORIGIN_FORBIDDEN' });
  }
  const key = String(process.env.DEEPFA_API_KEY || '').trim();
  return res.json({ enabled: Boolean(key), model: configuredModel() });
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

    const apiKey = String(process.env.DEEPFA_API_KEY || '').trim();
    if (!apiKey) return writeUpgradeError(socket, 503, 'GEMINI_NOT_CONFIGURED');
    if (request.method !== 'GET') return writeUpgradeError(socket, 400, 'GEMINI_BAD_UPGRADE');
    if (String(request.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') {
      return writeUpgradeError(socket, 403, 'GEMINI_ORIGIN_FORBIDDEN');
    }
    const origin = String(request.headers.origin || '').trim();
    if (!origin || !allowedOrigins().has(origin)) {
      return writeUpgradeError(socket, 403, 'GEMINI_ORIGIN_FORBIDDEN');
    }
    if (active.size >= MAX_ACTIVE_SESSIONS) {
      return writeUpgradeError(socket, 429, 'GEMINI_CAPACITY_LIMIT');
    }

    wss.handleUpgrade(request, socket, head, client => {
      active.add(client);
      const model = configuredModel();
      const upstream = new WebSocket(GEMINI_LIVE_ENDPOINT, {
        headers: { 'x-goog-api-key': apiKey },
        handshakeTimeout: 12000,
        maxPayload: 2 * 1024 * 1024,
        perMessageDeflate: false
      });
      let setupReceived = false;
      let closed = false;
      let messageWindowStart = Date.now();
      let messageCount = 0;
      let upstreamOpened = false;
      const setupTimer = setTimeout(() => {
        if (!setupReceived && !closed) {
          safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_SETUP_TIMEOUT' } });
          try { client.close(1011, 'Gemini setup timeout'); } catch (_) {}
          try { upstream.terminate(); } catch (_) {}
        }
      }, 20000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearTimeout(setupTimer);
        active.delete(client);
        if (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING) {
          try { upstream.close(1000, 'Peer closed'); } catch (_) {}
        }
        if (client.readyState === WebSocket.OPEN || client.readyState === WebSocket.CONNECTING) {
          try { client.close(1000, 'Peer closed'); } catch (_) {}
        }
      };

      client.on('message', (raw, isBinary) => {
        if (closed || isBinary || raw.length > MAX_MESSAGE_BYTES || upstream.readyState !== WebSocket.OPEN) {
          if (!closed && (isBinary || raw.length > MAX_MESSAGE_BYTES)) {
            safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_MESSAGE_INVALID' } });
            cleanup();
          }
          return;
        }
        const now = Date.now();
        if (now - messageWindowStart >= MESSAGE_WINDOW_MS) {
          messageWindowStart = now;
          messageCount = 0;
        }
        messageCount++;
        if (messageCount > MAX_MESSAGES_PER_WINDOW) {
          safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_RATE_LIMITED' } });
          cleanup();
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
        const keys = Object.keys(payload);
        if (keys.length !== 1 || !['setup', 'realtimeInput', 'clientContent'].includes(keys[0])) {
          safeSend(client, { orbitx: { type: 'proxy_error', code: 'GEMINI_MESSAGE_INVALID' } });
          cleanup();
          return;
        }
        if (keys[0] === 'setup') {
          const requested = String(payload.setup?.model || '').replace(/^models\//, '');
          if (setupReceived || requested !== model) {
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
        try { upstream.send(raw); }
        catch (_) { cleanup(); }
      });

      upstream.on('open', () => {
        upstreamOpened = true;
        safeSend(client, { orbitx: { type: 'proxy_ready' } });
      });
      upstream.on('message', (data, isBinary) => {
        if (closed || client.readyState !== WebSocket.OPEN) return;
        try { client.send(data, { binary: isBinary }); }
        catch (_) { cleanup(); }
      });
      upstream.on('unexpected-response', (_request, response) => {
        const status = Number(response.statusCode) || 0;
        const code = status === 401 ? 'GEMINI_AUTH_FAILED' :
          status === 402 ? 'GEMINI_CREDIT_REQUIRED' :
          status === 403 ? 'GEMINI_POLICY_REJECTED' :
          status === 429 ? 'GEMINI_RATE_LIMITED' :
          status === 400 ? 'GEMINI_SETUP_INVALID' : 'GEMINI_UPSTREAM_UNAVAILABLE';
        console.warn('[ORBIT X] DeepFA Gemini Live handshake rejected:', { status, code });
        safeSend(client, { orbitx: { type: 'proxy_error', code, upstreamStatus: status } });
        cleanup();
      });
      upstream.on('error', error => {
        console.warn('[ORBIT X] DeepFA Gemini Live transport error:', {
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
        const providerReason = safeProviderReason(reason);
        const publicCode = classifyDeepFaClose(Number(code) || 0, providerReason);
        console.warn('[ORBIT X] DeepFA Gemini Live upstream closed:', {
          closeCode: Number(code) || 0,
          publicCode,
          reason: providerReason || undefined,
          opened: upstreamOpened,
          setupReceived
        });
        if (!closed && client.readyState === WebSocket.OPEN) {
          safeSend(client, { orbitx: { type: 'proxy_error', code: publicCode, closeCode: Number(code) || 0 } });
        }
        cleanup();
      });
      client.on('close', cleanup);
      client.on('error', cleanup);
    });
  });

  httpServer.on('close', () => {
    for (const client of active) {
      try { client.close(1001, 'Server shutting down'); } catch (_) {}
    }
    try { wss.close(); } catch (_) {}
  });
  console.info('[ORBIT X] Gemini Live DeepFA proxy attached at ' + GEMINI_LIVE_PATH + '.');
  return wss;
}
