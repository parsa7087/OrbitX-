import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sameOriginStateChangeAllowed } from '../src/security-boundaries.js';
import { isAllowedGeminiOrigin } from '../src/gemini-live-proxy.js';
import { createMemoryStore } from '../src/memory.js';
import { normalizeCspReportBatch } from '../src/csp-reporting.js';

const [server, files, packageJson, cspReporting] = await Promise.all([
  readFile(new URL('../server.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/files.cjs', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8').then(JSON.parse),
  readFile(new URL('../src/csp-reporting.js', import.meta.url), 'utf8')
]);

const at = marker => {
  const index = server.indexOf(marker);
  assert.notEqual(index, -1, 'Expected source marker: ' + marker);
  return index;
};

// Verify the API and upload limits execute before body parsers.
const apiLimiterAt = at("app.use('/api', apiRequestLimiter);");
const chatStatusLimiterAt = at('const chatStatusLimiter = rateLimit({');
const chatStatusAt = at("app.get('/api/chat/status', chatStatusLimiter, (req, res) => {");
const memoryBoundaryAt = at("app.use('/api/memory', memoryReadLimiter, memoryWriteLimiter, protectMemoryMutation);");
const fileLimiterAt = at("app.use('/api/files', fileUploadPreParserLimiter);");
const chatLimiterAt = at("app.use('/api/chat', chatLargeBodyLimiter);");
const mountFilesAt = at('const cloudflareFileTools = mountFiles(app,');
const chatParserAt = at("app.use('/api/chat', chatJsonParser);");
const bootstrapParserAt = at("app.use('/api/memory/bootstrap', memoryBootstrapJsonParser);");
const restoreParserAt = at("app.use('/api/memory/conversation/:conversationId/restore', memoryRestoreJsonParser);");
const smallParserAt = at('return smallJsonParser(req, res, next);');

assert.ok(chatStatusLimiterAt < apiLimiterAt && apiLimiterAt < chatStatusAt,
  'chat status limiter must be defined before the route and the route must sit behind the global API middleware');
assert.ok(server.includes("req.method === 'GET' && req.originalUrl.split('?')[0] === '/api/chat/status'"),
  'chat status polling must be excluded from the lower general API budget');
assert.match(server, /const chatStatusLimiter = rateLimit\(\{[\s\S]*?limit: 1800/,
  'chat status polling must have its own higher but finite request budget');
assert.ok(apiLimiterAt < fileLimiterAt && fileLimiterAt < mountFilesAt,
  'API and file upload limiters must be installed before file routes');
assert.ok(apiLimiterAt < chatLimiterAt && chatLimiterAt < chatParserAt,
  'large chat bodies must be rate-limited before JSON parsing');
assert.ok(memoryBoundaryAt < smallParserAt,
  'memory rate limits and origin checks must run before body parsing');
assert.ok(chatParserAt < smallParserAt && bootstrapParserAt < smallParserAt && restoreParserAt < smallParserAt,
  'specialized route parsers must be installed before the default JSON parser');

assert.ok(server.includes("app.use('/api/memory/bootstrap', memoryBootstrapJsonParser);"));
assert.ok(server.includes("pathname === '/api/memory/bootstrap'"),
  'memory bootstrap must bypass the small default parser');
assert.ok(server.includes("app.use('/api/memory/conversation/:conversationId/restore', memoryRestoreJsonParser);"));
assert.ok(server.includes("app.use('/api/chat', chatJsonParser);"));
assert.ok(!server.includes("app.use(express.json({ limit: '24mb', strict: true }));"),
  'the former global 24 MB parser must not return');

assert.match(server, /limit: '24mb'/, 'attachment-capable chat routes must retain their payload allowance');
assert.match(server, /limit: '2mb'/, 'memory bootstrap must retain a dedicated bounded parser');
assert.match(server, /limit: '8mb'/, 'conversation restore must retain a dedicated bounded parser');
assert.match(server, /limit: '1mb'/, 'ordinary API JSON bodies must use the smaller default limit');
assert.match(server, /limit: 600/, 'a general API request budget must exist');
assert.match(server, /limit: 180/, 'memory reads must have a separate budget');
assert.match(server, /limit: 45/, 'memory writes must have a separate budget');
assert.match(server, /limit: 6/, 'file endpoints must have a pre-parser request budget');
assert.match(server, /limit: 8,[\s\S]*?CHAT_PAYLOAD_RATE_LIMITED/,
  'large chat payloads must have a pre-parser request budget');
assert.ok(server.includes("req.get('x-orbit-voice-internal') === voiceInternalRequestSecret"),
  'internal voice turns must not be blocked by the large-payload limiter');
assert.ok(server.includes('sameOriginStateChangeAllowed(req)'),
  'state-changing routes must use the shared same-origin guard');
const transcriptRoute = server.slice(
  server.indexOf("app.post('/api/voice/gemini-live/transcript'"),
  server.indexOf('const voiceSetupLimiter')
);
const voiceSetupRoute = server.slice(
  server.indexOf("app.post('/api/voice/setup'"),
  server.indexOf("const cillaTtsLimiter")
);
const exportRoute = server.slice(
  server.indexOf("app.get('/api/memory/export'"),
  server.indexOf("app.delete('/api/memory'")
);
assert.match(transcriptRoute, /sameOriginStateChangeAllowed\(req\)/,
  'Gemini transcript persistence must fail closed on missing or foreign origin metadata');
assert.match(voiceSetupRoute, /sameOriginStateChangeAllowed\(req\)/,
  'voice setup must use the shared same-origin guard');
assert.match(exportRoute, /Cache-Control', 'no-store'/,
  'private memory exports must not be cached');
assert.match(
  server.slice(chatStatusAt, memoryBoundaryAt),
  /res\.set\('Cache-Control', 'no-store'\)/,
  'chat status responses must be no-store, including invalid and pending responses'
);

const site = 'https://orbit-x-ai.onrender.com';

// CSP is managed by Helmet in report-only mode and scoped to HTML navigations.
const cspPolicyAt = at('const CSP_REPORT_ONLY_DIRECTIVES = Object.freeze({');
const cspHeaderAt = at('app.use(helmet({');
const cspApiRouteAt = at("app.post(CSP_REPORT_PATH, cspReportLimiter, cspReportJsonParser, (req, res) => {");
const defaultParserAt = at('return smallJsonParser(req, res, next);');
assert.ok(cspPolicyAt < cspHeaderAt && cspHeaderAt < apiLimiterAt,
  'Helmet Report-Only CSP must be registered before API routes');
assert.ok(apiLimiterAt < cspApiRouteAt && cspApiRouteAt < defaultParserAt,
  'CSP report receiver must be rate-limited and parsed before generic API JSON middleware');
assert.match(server, /Content-Security-Policy-Report-Only/);
assert.match(server, /Reporting-Endpoints/);
assert.ok(server.includes("['GET', 'HEAD'].includes(req.method)"),
  'Report-Only headers must be consistent across GET and HEAD document requests');
assert.ok(server.includes("text\\/html") && server.includes("req.get('accept')"),
  'only explicit HTML Accept requests should receive Report-Only headers');
assert.ok(server.includes("req.originalUrl.split('?')[0] === CSP_REPORT_PATH"),
  'CSP intake must use its dedicated finite limiter, not the general API budget');
assert.ok(server.includes('reportOnly: true') && server.includes('useDefaults: false'),
  'Helmet must enable Report-Only and preserve the explicit directive set');
assert.ok(server.includes("'report-to': ['csp']"));
assert.ok(server.includes("'report-uri': [CSP_REPORT_PATH]"));
assert.ok(server.includes("res.removeHeader('Content-Security-Policy-Report-Only')"),
  'non-document responses must not inherit the document-only Report-Only header');
assert.ok(server.includes("res.set('Reporting-Endpoints'"),
  'HTML navigation responses must keep the Reporting API endpoint');
const cspLimiterStart = at('const cspReportLimiter = rateLimit({');
const cspParserStart = at('const cspReportJsonParser = express.json({');
const cspLimiterSource = server.slice(cspLimiterStart, cspParserStart);
assert.ok(cspLimiterSource.includes('limit: 600') && cspLimiterSource.includes('CSP_REPORT_RATE_LIMITED'),
  'CSP reporting must have enough bounded capacity for inline script reports');
assert.match(server, /limit: '256kb'/, 'CSP reports need a bounded body limit large enough for an initial Reporting API batch');
assert.ok(cspLimiterSource.includes('windowMs: 15 * 60 * 1000'),
  'CSP intake must use a bounded time window');
assert.ok(server.includes("type: ['application/csp-report', 'application/reports+json']"),
  'both legacy and Reporting API content types must be accepted');
const scriptDirectiveAt = server.indexOf("'script-src':");
const styleDirectiveAt = server.indexOf("'style-src':", scriptDirectiveAt);
const scriptDirective = server.slice(scriptDirectiveAt, styleDirectiveAt);
assert.ok(scriptDirectiveAt >= 0 && styleDirectiveAt > scriptDirectiveAt && !scriptDirective.includes("'unsafe-inline'"),
  'the monitored script policy must not allow inline script execution');
assert.ok(!cspReporting.includes("body['original-policy']") && !cspReporting.includes("body['referrer']"),
  'the sanitizer must not read raw policy or referrer fields');
assert.ok(cspReporting.includes('blockedOrigin') && cspReporting.includes('documentOrigin'),
  'the CSP report sanitizer must not retain original policies or referrers');
assert.ok(packageJson.scripts.check.includes('node scripts/check-csp-reporting.mjs'));

// The sanitizer must drop full paths and query strings from untrusted report payloads.
const sanitizedCsp = normalizeCspReportBatch([{
  type: 'csp-violation',
  url: site + '/private/document?session=secret',
  body: {
    effectiveDirective: 'script-src-elem',
    blockedURL: 'https://tracker.invalid/script.js?token=secret',
    documentURL: site + '/private/document?session=secret',
    disposition: 'report',
    statusCode: 200
  }
}]);
assert.equal(sanitizedCsp[0].blockedOrigin, 'https://tracker.invalid');
assert.equal(sanitizedCsp[0].documentOrigin, site);
assert.doesNotMatch(JSON.stringify(sanitizedCsp), /secret|private|script\.js/);

// Exercise the actual same-origin guard, including the missing-header fallback.
const request = headers => ({
  protocol: 'https',
  get(name) { return headers[String(name).toLowerCase()] || ''; }
});

assert.equal(sameOriginStateChangeAllowed(request({
  host: 'orbit-x-ai.onrender.com',
  origin: site,
  'sec-fetch-site': 'same-origin'
})), true, 'the production same-origin browser request must pass');
assert.equal(sameOriginStateChangeAllowed(request({
  host: 'orbit-x-ai.onrender.com',
  origin: 'https://attacker.invalid',
  'sec-fetch-site': 'same-site'
})), false, 'a sibling or untrusted origin must fail');
assert.equal(sameOriginStateChangeAllowed(request({
  host: 'orbit-x-ai.onrender.com',
  origin: 'null',
  'sec-fetch-site': 'same-origin'
})), false, 'opaque/null origins must fail');
assert.equal(sameOriginStateChangeAllowed(request({
  host: 'orbit-x-ai.onrender.com',
  origin: site,
  'sec-fetch-site': 'cross-site'
})), false, 'cross-site Fetch Metadata must fail');
assert.equal(sameOriginStateChangeAllowed(request({
  host: 'orbit-x-ai.onrender.com',
  referer: site + '/ORBIT_X_v1495.html',
  'sec-fetch-site': 'same-origin'
})), true, 'a same-origin Referer is a valid fallback');
assert.equal(sameOriginStateChangeAllowed(request({
  host: 'orbit-x-ai.onrender.com',
  'sec-fetch-site': 'same-origin'
})), true, 'same-origin Fetch Metadata may be used when Origin is omitted');
assert.equal(sameOriginStateChangeAllowed(request({
  host: 'orbit-x-ai.onrender.com',
  'sec-fetch-site': 'same-site'
})), false, 'same-site alone must not authorize state changes');
assert.equal(sameOriginStateChangeAllowed(request({
  host: 'orbit-x-ai.onrender.com, attacker.invalid',
  origin: site,
  'sec-fetch-site': 'same-origin'
})), false, 'ambiguous forwarded Host values must fail closed');
assert.equal(sameOriginStateChangeAllowed(request({
  host: 'orbit-x-ai.onrender.com'
})), false, 'state-changing requests with no origin, referrer, or Fetch Metadata must fail closed');

// A malformed percent-encoded cookie must be treated as an invalid session,
// not allowed to throw a URIError and turn memory APIs into a 500 response.
const memoryStore = createMemoryStore({ databaseUrl: '', secret: 'security-hardening-test-secret' });
const malformedCookieResponse = {
  setHeader(name, value) { if (name === 'Set-Cookie') this.cookie = value; }
};
assert.doesNotThrow(() => memoryStore.identity({
  headers: { cookie: 'orbitx_memory=%ZZ' }
}, malformedCookieResponse), 'malformed memory cookies must not throw');
assert.match(malformedCookieResponse.cookie || '',
  /^orbitx_memory=[0-9a-f-]{36}\.[a-f0-9]{64};/,
  'invalid memory cookies must receive a fresh signed browser identity');
const validCookie = malformedCookieResponse.cookie.split(';', 1)[0];
const validCookieResponse = {
  setHeader(name, value) { if (name === 'Set-Cookie') this.cookie = value; }
};
const validIdentity = memoryStore.identity({ headers: { cookie: validCookie } }, validCookieResponse);
assert.match(validIdentity, /^[0-9a-f-]{36}$/i, 'a valid signed cookie must preserve its identity');
assert.equal(validCookieResponse.cookie, undefined, 'a valid cookie must not be rotated unnecessarily');

// Gemini WebSocket Origins must come only from the explicit allowlist, not the Host header.
const previousVoiceAllowedOrigins = process.env.VOICE_ALLOWED_ORIGINS;
process.env.VOICE_ALLOWED_ORIGINS = site;
try {
  assert.equal(isAllowedGeminiOrigin({
    headers: { origin: site, host: 'orbit-x-ai.onrender.com', 'x-forwarded-proto': 'https' }
  }), true, 'the production origin must remain allowed');
  assert.equal(isAllowedGeminiOrigin({
    headers: { origin: 'https://attacker.invalid', host: 'attacker.invalid', 'x-forwarded-proto': 'https' }
  }), false, 'a forged Host must not authorize its matching untrusted Origin');
  assert.equal(isAllowedGeminiOrigin({
    headers: { origin: 'https://attacker.invalid', host: 'orbit-x-ai.onrender.com', 'x-forwarded-proto': 'https' }
  }), false, 'an attacker Origin must not pass when the target Host is trusted');
} finally {
  if (previousVoiceAllowedOrigins === undefined) delete process.env.VOICE_ALLOWED_ORIGINS;
  else process.env.VOICE_ALLOWED_ORIGINS = previousVoiceAllowedOrigins;
}

// Uploaded office files must have bounded decompression and no implicit remote asset fetches.
assert.match(files, /allowRemoteAssets: false/);
assert.match(files, /abortSignal: parseController\.signal/);
assert.match(files, /maxUncompressedBytes: 64 \* 1024 \* 1024/);
assert.match(files, /maxZipEntries: 1500/);
assert.match(files, /maxTableCells: 100000/);
assert.match(files, /maxXmlElements: 200000/);
assert.match(files, /maxRepeatedContent: 4 \* 1024 \* 1024/);
assert.match(files, /maxRawContentLength: 8 \* 1024 \* 1024/);
assert.match(files, /CLOUDFLARE_LOCAL_PARSER_TIMEOUT/);

assert.ok(packageJson.scripts.check.includes('node --check src/security-boundaries.js'));
assert.ok(packageJson.scripts.check.includes('node scripts/check-security-hardening.mjs'),
  'the security regression checks must be part of the production build gate');

console.log('Security hardening checks passed: pre-parser throttling, route-specific JSON bounds, memory origin/rate controls, and OfficeParser resource limits.');
