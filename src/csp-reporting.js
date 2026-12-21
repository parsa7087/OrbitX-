const SPECIAL_LOCATIONS = new Set(['self', 'inline', 'eval', 'wasm-eval']);

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function safeLocation(value) {
  if (typeof value !== 'string' || !value.trim()) return 'unknown';
  const raw = value.trim().slice(0, 2048);
  const lower = raw.toLowerCase();
  if (SPECIAL_LOCATIONS.has(lower)) return lower;
  if (lower.startsWith('data:')) return 'data:';
  if (lower.startsWith('blob:')) return 'blob:';
  if (raw.startsWith('/')) return 'self';
  try {
    const url = new URL(raw);
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)) {
      return url.protocol.toLowerCase().slice(0, 16);
    }
    return url.origin.slice(0, 180);
  } catch (_) {
    return 'other';
  }
}

function safeDirective(value) {
  const directive = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return /^[a-z][a-z0-9-]{0,63}$/.test(directive) ? directive : 'unknown';
}

function safeInteger(value) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 1000000 ? number : null;
}

/**
 * Converts both Reporting API (application/reports+json) and legacy
 * application/csp-report payloads into a bounded, privacy-safe summary.
 * Never returns original-policy, referrer, sample, full URLs, or user agents.
 */
export function normalizeCspReportBatch(payload, maxReports = 12) {
  const candidates = Array.isArray(payload) ? payload.slice(0, maxReports) : [payload];
  const reports = [];
  for (const candidate of candidates) {
    if (!isRecord(candidate)) continue;
    const body = isRecord(candidate['csp-report'])
      ? candidate['csp-report']
      : isRecord(candidate.body) ? candidate.body : candidate;
    const directive = safeDirective(
      body.effectiveDirective || body['effective-directive'] ||
      body.violatedDirective || body['violated-directive']
    );
    if (directive === 'unknown') continue;
    const dispositionRaw = String(body.disposition || '').toLowerCase();
    const disposition = dispositionRaw === 'report' || dispositionRaw === 'enforce'
      ? dispositionRaw : 'unknown';
    const statusCode = safeInteger(body.statusCode ?? body['status-code']);
    reports.push({
      directive,
      disposition,
      blockedOrigin: safeLocation(
        body.blockedURL || body['blocked-uri'] || body.blockedUri
      ),
      documentOrigin: safeLocation(
        body.documentURL || body['document-uri'] || candidate.url
      ),
      statusCode: statusCode !== null && statusCode <= 599 ? statusCode : null,
      lineNumber: safeInteger(body.lineNumber ?? body['line-number']),
      columnNumber: safeInteger(body.columnNumber ?? body['column-number'])
    });
  }
  return reports;
}
