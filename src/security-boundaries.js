export function sameOriginStateChangeAllowed(req) {
  const fetchSite = String(req.get('sec-fetch-site') || '').toLowerCase();
  if (fetchSite === 'cross-site') return false;

  const protocol = String(req.protocol || '').toLowerCase();
  const host = String(req.get('host') || '').trim();
  if (!['http', 'https'].includes(protocol) || !host || host.includes(',')) return false;

  let targetOrigin;
  try {
    const target = new URL(protocol + '://' + host);
    if (target.username || target.password) return false;
    targetOrigin = target.origin;
  } catch (_) {
    return false;
  }

  const origin = String(req.get('origin') || '').trim();
  if (origin) {
    try {
      const parsed = new URL(origin);
      return ['http:', 'https:'].includes(parsed.protocol) &&
        !parsed.username && !parsed.password &&
        parsed.pathname === '/' && !parsed.search && !parsed.hash &&
        parsed.origin === origin && parsed.origin === targetOrigin;
    } catch (_) {
      return false;
    }
  }

  const referer = String(req.get('referer') || '').trim();
  if (referer) {
    try {
      const parsed = new URL(referer);
      return ['http:', 'https:'].includes(parsed.protocol) &&
        !parsed.username && !parsed.password &&
        parsed.origin === targetOrigin;
    } catch (_) {
      return false;
    }
  }

  // Modern same-origin fetches carry Fetch Metadata even when Origin is omitted.
  return fetchSite === 'same-origin';
}
