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

export function alternateCillaModel(currentModel, messageClass) {
  if (messageClass !== 'model') return null;
  if (currentModel === 'cilla-mini-v2') return 'cilla-lite-v2';
  if (currentModel === 'cilla-lite-v2') return 'cilla-mini-v2';
  return null;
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
