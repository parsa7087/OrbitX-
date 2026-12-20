// FarsiHoosh (farsihoosh.ir) Persian text-to-speech provider for ORBIT X.
//
// Position in the /api/tts/persian chain: Gemini -> Cilla -> FarsiHoosh -> ElevenLabs.
//
// Official API facts (https://farsihoosh.ir/api-docs):
//   POST https://farsihoosh.ir/api/tts, header "Authorization: Bearer <key>"
//   body: { text (3-1500 chars), model: omnivoice|pocket|pocket-v2, instruct: female|male }
//   success: the response body is the MP3 file itself
//   limits: 200,000 characters/day per key (resets at UTC midnight), 10 requests/minute
//   licence: omnivoice and pocket-v2 are CC-BY-NC (non-commercial use only)
//
// Nothing in this file ever logs the API key or the user's text.

export const FARSIHOOSH_ENDPOINT = 'https://farsihoosh.ir/api/tts';
export const FARSIHOOSH_MAX_CHUNK_CHARS = 1400; // API hard limit is 1500
export const FARSIHOOSH_MIN_CHUNK_CHARS = 10;   // pocket needs >= 10 chars, omnivoice >= 3
export const FARSIHOOSH_MAX_CHUNKS = 5;
export const FARSIHOOSH_MAX_AUDIO_BYTES = 8 * 1024 * 1024;

const MODELS = new Set(['omnivoice', 'pocket', 'pocket-v2']);
const VOICES = new Set(['female', 'male']);

// Split text into pieces the API accepts, preferring sentence boundaries.
export function splitFarsiHooshText(text, maxChars = FARSIHOOSH_MAX_CHUNK_CHARS) {
  const clean = String(text || '').replace(/\r\n?/g, '\n').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  const sentences = clean.match(/[^.!?؟۔؛\n]+[.!?؟۔؛]*\s*|\n+/g) || [clean];
  const pieces = [];
  for (const sentence of sentences) {
    let rest = sentence;
    while (rest.length > maxChars) {
      let cut = rest.lastIndexOf(' ', maxChars);
      if (cut < maxChars * 0.5) cut = maxChars;
      pieces.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    if (rest) pieces.push(rest);
  }
  const chunks = [];
  let current = '';
  for (const piece of pieces) {
    if ((current + piece).length > maxChars && current.trim()) {
      chunks.push(current.trim());
      current = piece;
    } else {
      current += piece;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  // Merge a tiny tail into the previous chunk so the API never sees a too-short text.
  while (chunks.length > 1 && chunks[chunks.length - 1].length < FARSIHOOSH_MIN_CHUNK_CHARS) {
    const tail = chunks.pop();
    chunks[chunks.length - 1] += ' ' + tail;
  }
  return chunks.filter(Boolean);
}

export function isLikelyMp3(buffer) {
  if (!buffer || buffer.length < 256) return false;
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) return true; // "ID3"
  return buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0; // MPEG frame sync
}

// Remove a leading ID3v2 tag so MP3 pieces can be concatenated cleanly.
export function stripId3v2(buffer) {
  if (buffer.length > 10 && buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    const size = ((buffer[6] & 0x7f) << 21) | ((buffer[7] & 0x7f) << 14) | ((buffer[8] & 0x7f) << 7) | (buffer[9] & 0x7f);
    const end = 10 + size;
    if (end < buffer.length) return buffer.subarray(end);
  }
  return buffer;
}

// Decide how long to pause FarsiHoosh after an upstream failure.
export function farsiHooshCooldownMs(status, bodyText = '', retryAfterHeader = null, now = Date.now()) {
  const body = String(bodyText || '').toLowerCase();
  if (status === 401 || status === 403) return 10 * 60 * 1000; // bad/revoked key: stop hammering
  if (status === 429) {
    if (/key_daily|daily|almas_empty/.test(body)) {
      const next = new Date(now);
      next.setUTCHours(24, 0, 5, 0); // quota resets at UTC midnight
      return Math.max(60_000, next.getTime() - now);
    }
    const seconds = Number.parseInt(String(retryAfterHeader || ''), 10);
    if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds, 300) * 1000;
    return 60_000; // 10 requests/minute window
  }
  if (status === 503) return 30_000;
  return 0;
}

export function createFarsiHooshProvider({
  env = process.env,
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  logger = console
} = {}) {
  let cooldownUntil = 0;
  let cooldownReason = '';

  function config() {
    const key = String(env.FARSIHOOSH_API_KEY || '').trim();
    if (!/^[A-Za-z0-9_.-]{12,200}$/.test(key)) return null;
    const rawModel = String(env.FARSIHOOSH_MODEL || 'omnivoice').trim().toLowerCase();
    const rawVoice = String(env.FARSIHOOSH_VOICE || 'female').trim().toLowerCase();
    return {
      key,
      model: MODELS.has(rawModel) ? rawModel : 'omnivoice',
      voice: VOICES.has(rawVoice) ? rawVoice : 'female',
      timeoutMs: Math.min(Math.max(Number(env.FARSIHOOSH_TIMEOUT_MS) || 30000, 5000), 60000)
    };
  }

  function startCooldown(status, bodyText, retryAfter) {
    const ms = farsiHooshCooldownMs(status, bodyText, retryAfter, now());
    if (ms > 0) {
      cooldownUntil = now() + ms;
      cooldownReason = 'http_' + status;
    }
    return ms;
  }

  async function readCapped(response, maxBytes) {
    const chunks = [];
    let total = 0;
    if (response.body) {
      for await (const chunk of response.body) {
        total += chunk.length;
        if (total > maxBytes) throw Object.assign(new Error('too_large'), { code: 'too_large' });
        chunks.push(Buffer.from(chunk));
      }
    }
    return Buffer.concat(chunks, total);
  }

  async function requestChunk(cfg, text, outerSignal) {
    const controller = new AbortController();
    const onOuterAbort = () => controller.abort();
    if (outerSignal) {
      if (outerSignal.aborted) controller.abort();
      else outerSignal.addEventListener('abort', onOuterAbort, { once: true });
    }
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
    try {
      const body = { text, model: cfg.model };
      if (cfg.model === 'omnivoice') body.instruct = cfg.voice; // ignored by the pocket models
      const response = await fetchImpl(FARSIHOOSH_ENDPOINT, {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + cfg.key,
          'Content-Type': 'application/json',
          'Accept': 'audio/mpeg'
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      if (!response.ok) {
        let errorText = '';
        try { errorText = (await response.text()).slice(0, 400); } catch (_) { /* ignore */ }
        const cooldownMs = startCooldown(response.status, errorText, response.headers?.get?.('retry-after'));
        const code = (errorText.match(/key_burst|key_daily|burst\|daily|almas_empty|bad_key|revoked_key|bad_auth_scheme|auth_required|key_owner_mismatch|caller_busy|invalid_body/i) || [''])[0].toLowerCase();
        logger.warn('[ORBIT X] FarsiHoosh TTS rejected the request:', { status: response.status, code: code || undefined, cooldownMs });
        return null;
      }
      const type = String(response.headers?.get?.('content-type') || '').toLowerCase();
      if (type.includes('json') || type.includes('text/')) {
        logger.warn('[ORBIT X] FarsiHoosh TTS returned a non-audio content type:', { type: type.slice(0, 60) });
        return null;
      }
      const audio = await readCapped(response, FARSIHOOSH_MAX_AUDIO_BYTES);
      if (!isLikelyMp3(audio)) {
        logger.warn('[ORBIT X] FarsiHoosh TTS returned audio that is not valid MP3 data.', { bytes: audio.length });
        return null;
      }
      return audio;
    } catch (error) {
      if (!outerSignal?.aborted) {
        const timedOut = controller.signal.aborted;
        cooldownUntil = now() + 15_000;
        cooldownReason = timedOut ? 'timeout' : 'network';
        logger.warn('[ORBIT X] FarsiHoosh TTS request failed:', {
          name: String(error?.name || 'Error').slice(0, 40),
          code: error?.code ? String(error.code).slice(0, 40) : undefined,
          timedOut
        });
      }
      return null;
    } finally {
      clearTimeout(timer);
      if (outerSignal) outerSignal.removeEventListener('abort', onOuterAbort);
    }
  }

  return {
    isConfigured: () => Boolean(config()),
    state: () => ({ cooldownUntil, cooldownReason }),
    // Resolves to { audio, mimeType, chunks } or null (caller continues to the next provider).
    async synthesize(text, { signal } = {}) {
      const cfg = config();
      if (!cfg) return null;
      if (cooldownUntil && cooldownUntil <= now()) { cooldownUntil = 0; cooldownReason = ''; }
      if (cooldownUntil > now()) {
        logger.info('[ORBIT X] FarsiHoosh TTS skipped during provider cooldown:', { reason: cooldownReason, remainingMs: cooldownUntil - now() });
        return null;
      }
      const chunks = splitFarsiHooshText(text);
      if (!chunks.length || chunks.length > FARSIHOOSH_MAX_CHUNKS) return null;
      if (chunks[0].length < 3) return null;
      const parts = [];
      let total = 0;
      for (let i = 0; i < chunks.length; i += 1) {
        if (signal?.aborted) return null;
        const audio = await requestChunk(cfg, chunks[i], signal);
        if (!audio) return null; // any failed piece falls through, so audio is never half-spoken
        const piece = i === 0 ? audio : stripId3v2(audio);
        total += piece.length;
        if (total > FARSIHOOSH_MAX_AUDIO_BYTES) return null;
        parts.push(piece);
      }
      return { audio: Buffer.concat(parts, total), mimeType: 'audio/mpeg', chunks: chunks.length };
    }
  };
}