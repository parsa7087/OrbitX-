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

  if (
    httpStatus === 401 ||
    /authentication_error|invalid_api_key|unauthorized/i.test(reason)
  ) return 'auth_failed';

  if (httpStatus === 403 || /authorization_error|permission_denied|access_denied|model_access_denied/i.test(reason)) {
    return 'access_denied';
  }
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

module.exports = {
  classifyElevenLabsError,
  classifyElevenLabsQuota
};
