/* Deepgram Flux (conversational speech-to-text) bridge for ORBIT X conversation mode.
 *
 * The browser streams microphone audio straight to Deepgram's Flux endpoint (wss://api.deepgram.com/v2/listen),
 * but it never sees the real API key: this module mints a short-lived Deepgram access token on the server
 * (POST https://api.deepgram.com/v1/auth/grant) and hands the browser the ready-made socket URL.
 *
 *   GET  /api/conversation/status  ->  { enabled, model, languages }       (no secrets)
 *   POST /api/conversation/token   ->  { token, expiresIn, url, protocol, encoding, sampleRate, chunkMs, model }
 *
 * Environment (all optional except the key):
 *   DEEPGRAM_API_KEY              key with at least "Member" scope (needed to create temporary tokens)
 *   DEEPGRAM_FLUX_MODEL           default flux-general-multi-v1.5 (Persian needs a multi model; flux-general-en is English only)
 *   DEEPGRAM_LANGUAGE_HINTS       default "fa,en" (comma separated; only for multi models)
 *   DEEPGRAM_EOT_THRESHOLD        0.5-1.0, default 0.7  (higher = waits for more certainty before ending a turn)
 *   DEEPGRAM_EOT_TIMEOUT_MS       500-60000, default 4000 (turn is closed after this much silence regardless of confidence)
 *   DEEPGRAM_EAGER_EOT_THRESHOLD  0.3-0.9, unset by default (enables speculative EagerEndOfTurn events)
 *   DEEPGRAM_KEYTERMS             comma separated words Flux should favour (max 20)
 *   DEEPGRAM_HOST                 api.deepgram.com (default) | api.us.deepgram.com | api.eu.deepgram.com
 *   DEEPGRAM_TOKEN_TTL_SECONDS    1-3600, default 60 (the socket stays open after the token expires) */

const HOSTS = new Set(['api.deepgram.com', 'api.us.deepgram.com', 'api.eu.deepgram.com']);
const MODEL_RE = /^flux-general-(en|multi)(-v\d+(\.\d+)?)?$/;
const LANG_RE = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/;
const SAMPLE_RATE = 16000;
const CHUNK_MS = 80;

const num = (raw, lo, hi, fallback) => {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const v = Number(raw);
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
};

export function readFluxConfig(env = process.env) {
  let model = String(env.DEEPGRAM_FLUX_MODEL || '').trim();
  if (!MODEL_RE.test(model)) model = 'flux-general-multi-v1.5';
  const multi = model.includes('-multi');
  const hosts = String(env.DEEPGRAM_HOST || '').trim();
  const host = HOSTS.has(hosts) ? hosts : 'api.deepgram.com';
  const languages = multi
    ? String(env.DEEPGRAM_LANGUAGE_HINTS === undefined ? 'fa,en' : env.DEEPGRAM_LANGUAGE_HINTS)
        .split(',').map(x => x.trim()).filter(x => LANG_RE.test(x)).slice(0, 5)
    : [];
  const eot = num(env.DEEPGRAM_EOT_THRESHOLD, 0.5, 1, 0.7);
  let eager = num(env.DEEPGRAM_EAGER_EOT_THRESHOLD, 0.3, 0.9, null);
  if (eager !== null && eager > eot) eager = eot; // Flux rejects eager > eot
  const keyterms = String(env.DEEPGRAM_KEYTERMS || '')
    .split(',').map(x => x.trim()).filter(x => x && x.length <= 40 && !/[;\r\n]/.test(x)).slice(0, 20);
  return {
    key: String(env.DEEPGRAM_API_KEY || '').trim(),
    host, model, multi, languages, eot, eager, keyterms,
    eotTimeoutMs: Math.round(num(env.DEEPGRAM_EOT_TIMEOUT_MS, 500, 60000, 4000)),
    ttl: Math.round(num(env.DEEPGRAM_TOKEN_TTL_SECONDS, 1, 3600, 60))
  };
}

export function buildFluxUrl(cfg) {
  const q = new URLSearchParams();
  q.set('model', cfg.model);
  q.set('encoding', 'linear16');
  q.set('sample_rate', String(SAMPLE_RATE));
  q.set('eot_threshold', String(cfg.eot));
  q.set('eot_timeout_ms', String(cfg.eotTimeoutMs));
  if (cfg.eager !== null) q.set('eager_eot_threshold', String(cfg.eager));
  for (const l of cfg.languages) q.append('language_hint', l);
  for (const k of cfg.keyterms) q.append('keyterm', k);
  return 'wss://' + cfg.host + '/v2/listen?' + q.toString();
}

export function createFluxConversation({ env = process.env, fetchImpl = globalThis.fetch, log = console } = {}) {
  const cfg = () => readFluxConfig(env);

  function status(_req, res) {
    const c = cfg();
    res.set('Cache-Control', 'no-store');
    res.json({ enabled: !!c.key, model: c.model, languages: c.languages });
  }

  async function token(_req, res) {
    const c = cfg();
    res.set('Cache-Control', 'no-store');
    if (!c.key) {
      return res.status(503).json({ error: 'Deepgram is not configured on the server (DEEPGRAM_API_KEY).', code: 'DEEPGRAM_NOT_CONFIGURED' });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const up = await fetchImpl('https://' + c.host + '/v1/auth/grant', {
        method: 'POST',
        headers: { Authorization: 'Token ' + c.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl_seconds: c.ttl }),
        signal: controller.signal
      });
      let data = null;
      try { data = await up.json(); } catch (_) { /* non-JSON error body */ }
      if (!up.ok || !data || typeof data.access_token !== 'string' || !data.access_token) {
        const code = up.status === 401 || up.status === 403 ? 'DEEPGRAM_AUTH' : 'DEEPGRAM_UPSTREAM';
        // Only the status and Deepgram's short error code are logged: never the key, never the response body.
        log.warn('[ORBIT X] Deepgram token request failed:', { status: up.status, code: String(data?.err_code || '').slice(0, 40) });
        return res.status(502).json({
          error: code === 'DEEPGRAM_AUTH'
            ? 'Deepgram rejected the server API key (it needs at least Member scope).'
            : 'Deepgram could not issue a conversation token right now.',
          code
        });
      }
      return res.json({
        token: data.access_token,
        expiresIn: Number(data.expires_in) || c.ttl,
        url: buildFluxUrl(c),
        protocol: 'bearer',
        encoding: 'linear16',
        sampleRate: SAMPLE_RATE,
        chunkMs: CHUNK_MS,
        model: c.model
      });
    } catch (error) {
      log.warn('[ORBIT X] Deepgram token request error:', error && error.name === 'AbortError' ? 'timeout' : String(error && error.message || error).slice(0, 120));
      return res.status(502).json({ error: 'Deepgram could not be reached.', code: 'DEEPGRAM_UNREACHABLE' });
    } finally {
      clearTimeout(timer);
    }
  }

  function mount(app, limiter) {
    const guard = limiter || ((_req, _res, next) => next());
    app.get('/api/conversation/status', status);
    app.post('/api/conversation/token', guard, token);
  }

  return { status, token, mount, config: cfg };
}