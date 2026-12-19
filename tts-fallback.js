const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function durationMs(value) {
  let total = 0;
  const pattern = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)/gi;
  for (const match of String(value || '').matchAll(pattern)) {
    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();
    if (!Number.isFinite(amount) || amount < 0) continue;
    if (unit.startsWith('h')) total += amount * HOUR;
    else if (unit.startsWith('m')) total += amount * MINUTE;
    else total += amount * SECOND;
  }
  return total;
}

export function parseTtsRetryAfterMs(retryAfterHeader, detail, now = Date.now()) {
  let headerMs = 0;
  const header = String(retryAfterHeader || '').trim();
  if (header) {
    if (/^\d+(?:\.\d+)?$/.test(header)) {
      headerMs = Number(header) * SECOND;
    } else {
      const dateMs = Date.parse(header);
      if (Number.isFinite(dateMs)) headerMs = Math.max(0, dateMs - now);
    }
  }

  const text = String(detail || '');
  const retryText = (text.match(/(?:retry|try again)(?:\s+in)?\s+((?:\d+(?:\.\d+)?\s*(?:hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\s*)+)/i) || [])[1] || '';
  return Math.max(headerMs, durationMs(retryText));
}

export function geminiTtsCooldownDurationMs(status, detail, retryAfterHeader, now = Date.now()) {
  if (Number(status) !== 429) return 0;
  const providerDelay = parseTtsRetryAfterMs(retryAfterHeader, detail, now);
  if (providerDelay > 0) return Math.min(Math.max(providerDelay, SECOND), DAY);

  const text = String(detail || '');
  const dailyQuota = /requests?\s+(?:per|a)\s+day|per\s+day|daily|day\s+limit|quota/i.test(text);
  return dailyQuota ? DAY : MINUTE;
}

function safeField(value) {
  const clean = String(value || '').replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 64);
  return clean || undefined;
}

function classifyCillaErrorMessage(value) {
  const message = String(value || '').toLowerCase();
  const categories = [
    ['authentication', /auth|api.?key|credential|unauthori[sz]ed|forbidden/],
    ['credits', /credit|balance|billing|payment|quota/],
    ['concurrency', /concurr|too many requests|rate.?limit|busy|capacity/],
    ['model', /model|engine/],
    ['voice', /voice|speaker/],
    ['format', /format|mime|content.?type|encoding/],
    ['input_length', /too long|length|character limit|max(?:imum)? characters/],
    ['input', /input|text|prompt|empty/]
  ];
  for (const [category, pattern] of categories) {
    if (pattern.test(message)) return category;
  }
  return 'unclassified';
}

export function sanitizeCillaProviderError(rawBody) {
  let payload = null;
  try { payload = JSON.parse(String(rawBody || '')); } catch (_) {}
  const error = payload?.error && typeof payload.error === 'object' ? payload.error : {};
  const rawMessage = typeof payload?.error === 'string'
    ? payload.error
    : (error.message || payload?.message || payload?.detail || rawBody || '');
  return {
    code: safeField(error.code || payload?.code),
    type: safeField(error.type || payload?.type),
    param: safeField(error.param || payload?.param),
    messageClass: classifyCillaErrorMessage(rawMessage)
  };
}

function modelIdFromEntry(entry) {
  if (typeof entry === 'string') return safeField(entry)?.toLowerCase() || '';
  if (!entry || typeof entry !== 'object') return '';
  return safeField(entry.id || entry.model || entry.name)?.toLowerCase() || '';
}

// Cilla's OpenAI-compatible models response may expose data, models, or items.
// Keep only Cilla TTS identifiers; never surface arbitrary API data.
export function parseCillaModelIds(payload) {
  const groups = [payload?.data, payload?.models, payload?.items];
  const ids = [];
  for (const group of groups) {
    if (Array.isArray(group)) {
      for (const entry of group) {
        const id = modelIdFromEntry(entry);
        if (/^cilla-(?:mini|lite)(?:-v[0-9]+)?$/.test(id)) ids.push(id);
      }
    } else if (group && typeof group === 'object') {
      for (const [key, value] of Object.entries(group)) {
        const id = modelIdFromEntry(value) || modelIdFromEntry(key);
        if (/^cilla-(?:mini|lite)(?:-v[0-9]+)?$/.test(id)) ids.push(id);
      }
    }
  }
  return [...new Set(ids)];
}

export function rankCillaTtsModelIds(discoveredIds, preferredModel) {
  const preferred = safeField(preferredModel)?.toLowerCase() || 'cilla-lite-v2';
  const discovered = [...new Set((Array.isArray(discoveredIds) ? discoveredIds : [])
    .map(value => safeField(value)?.toLowerCase() || '')
    .filter(id => /^cilla-(?:mini|lite)(?:-v[0-9]+)?$/.test(id)))];
  if (discovered.length) {
    return discovered.sort((a, b) => {
      if (a === preferred) return -1;
      if (b === preferred) return 1;
      const rank = id => id.includes('mini') ? 0 : id.includes('lite') ? 1 : 2;
      return rank(a) - rank(b) || a.localeCompare(b);
    }).slice(0, 4);
  }
  const family = preferred.includes('lite') ? 'lite' : 'mini';
  const other = family === 'mini' ? 'lite' : 'mini';
  const candidates = [
    preferred,
    preferred.replace(/-v[0-9]+$/, ''),
    'cilla-' + family + '-v2',
    'cilla-' + family,
    'cilla-' + other + '-v2',
    'cilla-' + other
  ];
  return [...new Set(candidates.filter(id => /^cilla-(?:mini|lite)(?:-v[0-9]+)?$/.test(id)))].slice(0, 4);
}


// Canonical Persian TTS fallback order. Unknown names are ignored and
// omitted providers are appended so a bad setting cannot disable all fallbacks.
const DEFAULT_TTS_PROVIDER_ORDER = Object.freeze([
  'gemini', 'cilla', 'farsihoosh', 'elevenlabs'
]);

export function normalizeTtsProviderOrder(value) {
  const aliases = new Map([
    ['gemini', 'gemini'], ['google', 'gemini'], ['google-gemini', 'gemini'],
    ['cilla', 'cilla'], ['oncilla', 'cilla'],
    ['farsihoosh', 'farsihoosh'], ['farsi-hoosh', 'farsihoosh'], ['farsi_hoosh', 'farsihoosh'],
    ['elevenlabs', 'elevenlabs'], ['eleven-labs', 'elevenlabs'], ['eleven_labs', 'elevenlabs']
  ]);
  const requested = String(value || '')
    .toLowerCase()
    .split(/[\\s,;>→|]+/)
    .map(token => aliases.get(token.trim()))
    .filter(Boolean);
  return [...new Set([...requested, ...DEFAULT_TTS_PROVIDER_ORDER])];
}
