'use strict';

function detailFrom(body) {
  if (!body || typeof body !== 'object') return {};
  if (body.detail && typeof body.detail === 'object') return body.detail;
  if (body.error && typeof body.error === 'object') return body.error;
  return body;
}

function classifyElevenLabsError(httpStatus, body = {}) {
  const detail = detailFrom(body);
  const fields = [
    detail.type, detail.code, detail.status, detail.message,
    body?.type, body?.code, body?.status, body?.message
  ];
  const reason = fields
    .filter(value => typeof value === 'string')
    .join(' ')
    .toLowerCase();

  // ElevenLabs can return quota exhaustion as HTTP 401 with a human-readable
  // "exceeds your quota limit" message, not only as 402/quota_exceeded.
  if (
    httpStatus === 402 ||
    /quota|insufficient[\s_-]*credits?|payment[_\s-]*(required|issue)|character.{0,32}limit|credit.{0,32}limit|exceed.{0,48}(quota|limit|credit)/i.test(reason)
  ) return 'quota_exceeded';

  // Some restricted ElevenLabs keys report missing endpoint scopes as HTTP 401.
  // Check explicit permission/scope signals before treating every 401 as a bad key.
  if (
    /missing[ _-]*(?:permissions?|scope)|missing[^.]{0,100}scope|insufficient[ _-]*(?:permissions?|scope)|permission[^.]{0,100}required|scope[ _-]*(?:missing|required|denied)|authorization_error|permission_denied|access_denied|model_access_denied/i.test(reason)
  ) return 'access_denied';

  if (
    httpStatus === 401 ||
    /authentication_error|invalid_api_key|unauthorized/i.test(reason)
  ) return 'auth_failed';

  if (httpStatus === 403) return 'access_denied';
  if (httpStatus === 404 || /voice_not_found|not_found/i.test(reason)) return 'voice_not_found';
  if (httpStatus === 429 || /rate_limit|concurrent_limit|too_many_concurrent|system_busy/i.test(reason)) {
    return 'rate_limited';
  }
  if (httpStatus >= 500 || /internal_error|service_unavailable/i.test(reason)) return 'provider_unavailable';
  return 'http_error';
}

function classifyElevenLabsQuota(subscription) {
  if (!subscription || typeof subscription !== 'object') return 'unknown';
  const used = Number(subscription.character_count);
  const limit = Number(subscription.character_limit);
  if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0) return 'unknown';
  if (used < limit) return 'available';

  const extension = subscription.max_credit_limit_extension;
  if (
    extension === 'unlimited' ||
    (typeof extension === 'number' && extension > 0) ||
    subscription.can_extend_character_limit === true ||
    subscription.allowed_to_extend_character_limit === true
  ) return 'overage_enabled';

  if (
    extension === 0 ||
    subscription.can_extend_character_limit === false ||
    subscription.allowed_to_extend_character_limit === false
  ) return 'exhausted';

  return 'unknown';
}

async function verifyElevenLabsVoice(apiKey, voiceId, options = {}) {
  const key = String(apiKey || '').trim();
  const id = String(voiceId || '').trim();
  const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : globalThis.fetch;
  const requestedTimeout = Number(options.timeoutMs);
  const timeoutMs = Number.isFinite(requestedTimeout)
    ? Math.max(500, Math.min(15000, requestedTimeout))
    : 7000;

  if (!key) return { verified: false, status: 'api_key_missing' };
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(id)) {
    return { verified: false, status: 'voice_id_invalid' };
  }
  if (typeof fetchImpl !== 'function') {
    return { verified: false, status: 'fetch_unavailable' };
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchImpl(
      'https://api.elevenlabs.io/v1/voices/' + encodeURIComponent(id),
      {
        headers: { 'xi-api-key': key },
        signal: controller.signal
      }
    );
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        verified: false,
        status: classifyElevenLabsError(Number(response.status) || 0, body),
        httpStatus: Number(response.status) || undefined
      };
    }
    if (String(body?.voice_id || '') !== id) {
      return { verified: false, status: 'response_voice_mismatch' };
    }
    return {
      verified: true,
      status: body?.preview_url ? 'verified' : 'verified_preview_unavailable',
      previewUrl: typeof body?.preview_url === 'string' ? body.preview_url : ''
    };
  } catch (error) {
    return {
      verified: false,
      status: timedOut || error?.name === 'AbortError' ? 'timeout' : 'network_error'
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  classifyElevenLabsError,
  classifyElevenLabsQuota,
  verifyElevenLabsVoice
};
