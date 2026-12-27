'use strict';
const express = require('express');
const rateLimitModule = require('express-rate-limit');
const rateLimit = rateLimitModule.rateLimit || rateLimitModule;
const router = express.Router();
const {
  classifyElevenLabsError,
  classifyElevenLabsQuota
} = require('./elevenlabs-diagnostics.cjs');

let runtimeReady = false;
let runtimeFailed = false;
let tokenIssuedHandler = null;
let voiceProfileResolver = null;

function extractConversationCredential(transport, payload) {
  const key = transport === 'websocket' ? 'signed_url' : 'token';
  const credential = typeof payload?.[key] === 'string' ? payload[key].trim() : '';
  if (!credential) return null;
  const rawConversationId = typeof payload?.conversation_id === 'string' ? payload.conversation_id.trim() : '';
  const conversationId = rawConversationId && rawConversationId.length <= 160 ? rawConversationId : '';
  return { credential, conversationId };
}

router.extractConversationCredential = extractConversationCredential;
const runtimeWaiters = new Set();

function resolveRuntimeWaiters(ready) {
  for (const finish of [...runtimeWaiters]) finish(ready);
}

function waitForRuntimeReady(timeoutMs) {
  if (runtimeReady) return Promise.resolve(true);
  if (runtimeFailed) return Promise.resolve(false);
  return new Promise(resolve => {
    let settled = false;
    let timer;
    const finish = ready => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      runtimeWaiters.delete(finish);
      resolve(ready === true);
    };
    runtimeWaiters.add(finish);
    timer = setTimeout(() => finish(runtimeReady), timeoutMs);
  });
}

const limiter = rateLimit({
  windowMs: 60000,
  limit: 12,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'تعداد درخواست‌های اتصال صوتی زیاد است. کمی بعد تلاش کنید.', code: 'VOICE_TOKEN_RATE_LIMITED' }
});
const voicesLimiter = rateLimit({
  windowMs: 60000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'درخواست فهرست صداها زیاد است. کمی بعد تلاش کنید.', code: 'VOICE_LIST_RATE_LIMITED' }
});

const VOICES = [
  { id: 'sara', name: 'Sara', desc: 'صدای زنانه', descEn: 'Female voice', provider: 'gemini', geminiVoiceName: 'Aoede' },
  { id: 'myriam', name: 'Myriam', desc: 'صدای زنانه', descEn: 'Female voice', provider: 'gemini', geminiVoiceName: 'Sulafat' },
  { id: 'javid', name: 'Javid', desc: 'صدای مردانه', descEn: 'Male voice', provider: 'gemini', geminiVoiceName: 'Achird' },
  { id: 'kasra', name: 'Kasra', desc: 'صدای مردانه', descEn: 'Male voice', provider: 'gemini', geminiVoiceName: 'Algieba' }
];

const previewCache = new Map();
const PREVIEW_TTL_MS = 60 * 60 * 1000;
let providerAccountCache = null;
const PROVIDER_ACCOUNT_CACHE_TTL_MS = 60 * 1000;

function originAllowed(req) {
  if (String(req.get('sec-fetch-site') || '').toLowerCase() === 'cross-site') return false;
  const origin = String(req.get('origin') || '').trim();
  if (!origin) return true;
  const allow = new Set(String(process.env.VOICE_ALLOWED_ORIGINS || 'https://orbit-x-ai.onrender.com')
    .split(',').map(x => x.trim()).filter(Boolean));
  return allow.has(origin);
}

async function resolveVoiceProfile(key) {
  if (typeof voiceProfileResolver !== 'function') return null;
  try {
    const profile = await voiceProfileResolver(key);
    if (!profile || !/^seng_[A-Za-z0-9]+$/.test(String(profile.engineId || ''))) return null;
    return profile;
  } catch (_) {
    return null;
  }
}

async function previewFor(voiceId) {
  const hit = previewCache.get(voiceId);
  const apiKey = String(process.env.ELEVENLABS_API_KEY || '').trim();
  if (!apiKey) return { url: '', status: 'api_key_missing', verified: false };

  const now = Date.now();
  if (hit && now - hit.at < (hit.verified ? PREVIEW_TTL_MS : 60 * 1000)) return hit;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 7000);
  const save = result => {
    const value = { ...result, at: Date.now() };
    previewCache.set(voiceId, value);
    return value;
  };

  try {
    const response = await fetch('https://api.elevenlabs.io/v1/voices/' + encodeURIComponent(voiceId), {
      headers: { 'xi-api-key': apiKey },
      signal: controller.signal
    });
    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({}));
      return save({
        url: '',
        status: classifyElevenLabsError(response.status, errorBody),
        verified: false
      });
    }

    const body = await response.json();
    if (String(body?.voice_id || '') !== voiceId) {
      return save({ url: '', status: 'response_voice_mismatch', verified: false });
    }

    const url = typeof body?.preview_url === 'string' ? body.preview_url : '';
    return save({ url, status: url ? 'verified' : 'verified_preview_unavailable', verified: true });
  } catch (error) {
    return save({
      url: '',
      status: timedOut || error?.name === 'AbortError' ? 'timeout' : 'network_error',
      verified: false
    });
  } finally {
    clearTimeout(timer);
  }
}

async function providerAccountCheck() {
  const apiKey = String(process.env.ELEVENLABS_API_KEY || '').trim();
  if (!apiKey) return { status: 'api_key_missing', quotaStatus: 'unknown' };

  const now = Date.now();
  if (
    providerAccountCache &&
    now - providerAccountCache.at < PROVIDER_ACCOUNT_CACHE_TTL_MS
  ) return providerAccountCache.value;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 7000);
  const save = value => {
    providerAccountCache = { at: Date.now(), value };
    return value;
  };

  try {
    const response = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
      headers: { 'xi-api-key': apiKey },
      signal: controller.signal
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const status = classifyElevenLabsError(response.status, body);
      return save({
        status,
        quotaStatus: status === 'quota_exceeded' ? 'exhausted' : 'unknown'
      });
    }
    const quotaStatus = classifyElevenLabsQuota(body);
    const characterCount = Number(body?.character_count);
    const characterLimit = Number(body?.character_limit);
    console.info('[ORBIT X] ElevenLabs subscription character-credit check (separate from Speech Engine call limits):', {
      quotaStatus,
      characterCount: Number.isFinite(characterCount) ? characterCount : null,
      characterLimit: Number.isFinite(characterLimit) ? characterLimit : null,
      remainingCharacters: Number.isFinite(characterCount) && Number.isFinite(characterLimit)
        ? Math.max(0, characterLimit - characterCount) : null
    });
    return save({ status: 'authenticated', quotaStatus });
  } catch (error) {
    return save({
      status: timedOut || error?.name === 'AbortError' ? 'timeout' : 'network_error',
      quotaStatus: 'unknown'
    });
  } finally {
    clearTimeout(timer);
  }
}

router.setRuntimeReady = value => {
  runtimeReady = value === true;
  if (runtimeReady) {
    runtimeFailed = false;
    resolveRuntimeWaiters(true);
  }
};
router.setRuntimeUnavailable = () => {
  runtimeReady = false;
  runtimeFailed = true;
  resolveRuntimeWaiters(false);
};
router.setTokenIssuedHandler = fn => {
  tokenIssuedHandler = typeof fn === 'function' ? fn : null;
};
router.setVoiceProfileResolver = fn => {
  voiceProfileResolver = typeof fn === 'function' ? fn : null;
};

router.get('/status', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ enabled: runtimeReady, mode: 'speech_engine' });
});

/* The browser gets only stable voice keys, availability and public preview URLs.
   Engine IDs and the ElevenLabs API key remain on the server. */
router.get('/voices', voicesLimiter, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  // This read-only catalogue exposes only stable voice keys, availability flags and public preview URLs.
  // Permit opening it as a top-level browser document (for diagnostics shared from another app),
  // while keeping cross-origin programmatic requests and the live-token route restricted.
  const isTopLevelNavigation =
    String(req.get('sec-fetch-mode') || '').toLowerCase() === 'navigate' &&
    String(req.get('sec-fetch-dest') || '').toLowerCase() === 'document';
  if (!originAllowed(req) && !isTopLevelNavigation) {
    return res.status(403).json({ error: 'Origin not allowed', code: 'VOICE_ORIGIN_FORBIDDEN' });
  }
  try {
    const needsElevenLabs = VOICES.some(voice => voice.provider !== 'gemini');
    const providerAccount = needsElevenLabs
      ? await providerAccountCheck()
      : { status: 'not_required', quotaStatus: 'not_applicable' };
    const voices = await Promise.all(VOICES.map(async voice => {
      if (voice.provider === 'gemini') {
        const geminiConfigured = !!String(process.env.GEMINI_API_KEY || process.env.GEMINI_TTS_API_KEY || '').trim();
        return {
          id: voice.id,
          name: voice.name,
          desc: voice.desc,
          descEn: voice.descEn,
          provider: 'gemini',
          preview: '',
          previewStatus: geminiConfigured ? 'gemini_live_ready' : 'gemini_live_not_configured',
          providerVerified: true,
          available: geminiConfigured,
          configured: geminiConfigured
        };
      }
      const suffix = voice.id.toUpperCase();
      const voiceId = String(process.env['ELEVENLABS_VOICE_' + suffix] || '').trim();
      const suppliedPreview = String(process.env['ELEVENLABS_PREVIEW_' + suffix] || '').trim();
      const profile = voiceId ? await resolveVoiceProfile(voice.id) : null;
      const providerCheck = voiceId
        ? await previewFor(voiceId)
        : { url: '', status: 'voice_id_missing', verified: false };
      const preview = providerCheck.verified
        ? (suppliedPreview || providerCheck.url)
        : '';
      const previewStatus = suppliedPreview && providerCheck.verified
        ? 'preview_env_configured'
        : providerCheck.status;
      return {
        id: voice.id,
        name: voice.name,
        desc: voice.desc,
        descEn: voice.descEn,
        provider: voice.provider || 'elevenlabs',
        preview,
        previewStatus,
        providerVerified: providerCheck.verified,
        available: !!profile && providerCheck.verified === true,
        configured: !!voiceId
      };
    }));
    return res.json({ providerAccount, voices });
  } catch (_) {
    return res.status(502).json({ error: 'Could not load voices.', code: 'VOICE_LIST_FAILED' });
  }
});

/* A voice key selects a dedicated Speech Engine resource. No client-supplied
   engine IDs or raw Voice IDs are accepted. Omitting voice preserves the
   original, already-working default Speech Engine. */
router.get('/token', limiter, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.set('Vary', 'Origin');
  if (!originAllowed(req)) {
    return res.status(403).json({ error: 'درخواست اتصال صوتی از مبدأ مجاز ارسال نشده است.', code: 'VOICE_ORIGIN_FORBIDDEN' });
  }
  if (!runtimeReady) {
    const ready = await waitForRuntimeReady(3500);
    if (!ready) return res.status(503).json({ error: 'سرویس مکالمه زنده هنوز روی سرور آماده نیست.', code: 'VOICE_NOT_CONFIGURED' });
  }

  const apiKey = String(process.env.ELEVENLABS_API_KEY || '').trim();
  const defaultEngineId = String(process.env.ELEVENLABS_SPEECH_ENGINE_ID || '').trim();
  if (!apiKey || !/^seng_[A-Za-z0-9]+$/.test(defaultEngineId)) {
    return res.status(503).json({ error: 'تنظیمات ElevenLabs در سرور کامل نیست.', code: 'VOICE_NOT_CONFIGURED' });
  }

  const transport = String(req.query?.transport || 'webrtc').trim().toLowerCase();
  if (!['webrtc', 'websocket'].includes(transport)) {
    return res.status(400).json({ error: 'نوع اتصال صوتی معتبر نیست.', code: 'VOICE_TRANSPORT_INVALID' });
  }

  const requestedVoice = String(req.query?.voice || '').trim().toLowerCase();
  let engineId = defaultEngineId;
  if (requestedVoice) {
    if (!VOICES.some(voice => voice.id === requestedVoice)) {
      return res.status(400).json({ error: 'شناسه صدای درخواستی معتبر نیست.', code: 'VOICE_KEY_INVALID' });
    }
    const profile = await resolveVoiceProfile(requestedVoice);
    if (!profile) {
      return res.status(503).json({ error: 'موتور این صدا هنوز آماده نشده است.', code: 'VOICE_ENGINE_NOT_READY' });
    }
    engineId = profile.engineId;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const query = new URLSearchParams({ agent_id: engineId });
    const endpoint = transport === 'websocket'
      ? '/v1/convai/conversation/get-signed-url'
      : '/v1/convai/conversation/token';
    if (transport === 'websocket') query.set('include_conversation_id', 'true');
    const upstream = await fetch('https://api.elevenlabs.io' + endpoint + '?' + query, {
      headers: { 'xi-api-key': apiKey },
      signal: controller.signal
    });
    let data = null;
    try { data = await upstream.json(); } catch (_) {}
    const parsedCredential = extractConversationCredential(transport, data);
    const credential = parsedCredential?.credential || '';
    if (!upstream.ok || !credential) {
      const providerFailure = classifyElevenLabsError(upstream.status, data);
      let code = 'VOICE_TOKEN_FAILED';
      let error = 'ElevenLabs نتوانست اتصال مکالمه را آماده کند.';
      if (providerFailure === 'quota_exceeded') {
        code = 'VOICE_QUOTA_EXHAUSTED';
        error = 'اعتبار یا سهمیه مکالمه ElevenLabs در دسترس نیست.';
      } else if (providerFailure === 'rate_limited') {
        code = 'VOICE_RATE_LIMITED';
        error = 'ElevenLabs موقتاً به محدودیت درخواست یا ظرفیت رسیده است.';
      } else if (providerFailure === 'auth_failed') {
        code = 'VOICE_AUTH_FAILED';
        error = 'احراز هویت ElevenLabs ناموفق بود.';
      } else if (providerFailure === 'access_denied') {
        code = 'VOICE_PERMISSION_DENIED';
        error = 'کلید ElevenLabs مجوز لازم را ندارد.';
      } else if (providerFailure === 'voice_not_found') {
        code = 'VOICE_NOT_FOUND';
        error = 'شناسهٔ صدای تنظیم‌شده در حساب ElevenLabs پیدا نشد.';
      } else if (providerFailure === 'provider_unavailable') {
        code = 'VOICE_TOKEN_UNREACHABLE';
        error = 'سرویس ElevenLabs موقتاً پاسخ‌گو نیست.';
      }
      console.warn('[ORBIT X] ElevenLabs conversation credential preflight failed:', {
        transport, status: upstream.status, code, hasConversationId: !!data?.conversation_id
      });
      return res.status(502).json({ error, code, upstreamStatus: upstream.status });
    }
    if (tokenIssuedHandler) {
      try { await tokenIssuedHandler(req, res, data); }
      catch (_) { console.warn('[ORBIT X] voice context setup failed.'); }
    }
    return transport === 'websocket'
      ? res.json({ signedUrl: credential, ...(parsedCredential.conversationId ? { conversationId: parsedCredential.conversationId } : {}), transport })
      : res.json({ token: credential, transport });
  } catch (error) {
    console.warn('[ORBIT X] ElevenLabs conversation credential request failed:', {
      transport, reason: error?.name === 'AbortError' ? 'timeout' : 'network_error'
    });
    return res.status(502).json({
      error: error?.name === 'AbortError' ? 'دریافت اطلاعات اتصال صوتی بیش از حد طول کشید.' : 'ارتباط با ElevenLabs برقرار نشد.',
      code: 'VOICE_TOKEN_UNREACHABLE'
    });
  } finally {
    clearTimeout(timer);
  }
});

const diagnosticsLimiter = rateLimit({ windowMs: 60000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false });
const DIAGNOSTIC_TEXT_FIELDS = ['event', 'provider', 'connectionId', 'audioContext', 'transport', 'code', 'reason'];
const DIAGNOSTIC_NUMBER_FIELDS = ['at', 'socket', 'reconnects', 'connectMs', 'startsInMs', 'chunks', 'queued', 'micLevel', 'closeCode', 'delayMs', 'attempt'];

/* Only short identifier-like values and finite numbers survive, so speech or text cannot be logged. */
function sanitizeDiagnostic(body) {
  const clean = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return clean;
  for (const key of DIAGNOSTIC_TEXT_FIELDS) {
    if (typeof body[key] === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(body[key])) clean[key] = body[key];
  }
  for (const key of DIAGNOSTIC_NUMBER_FIELDS) {
    if (Number.isFinite(body[key])) clean[key] = Math.round(body[key]);
  }
  return clean;
}
router.sanitizeDiagnostic = sanitizeDiagnostic;

router.post('/diagnostics', diagnosticsLimiter, (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!originAllowed(req)) return res.status(403).end();
  const record = sanitizeDiagnostic(req.body);
  if (record.event) console.info('[ORBIT X][voice-diag] ' + JSON.stringify(record));
  return res.status(204).end();
});

module.exports = router;
