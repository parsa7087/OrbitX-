import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sameOriginStateChangeAllowed } from '../src/security-boundaries.js';

const [server, files, packageJson] = await Promise.all([
  readFile(new URL('../server.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/files.cjs', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8').then(JSON.parse)
]);

const at = marker => {
  const index = server.indexOf(marker);
  assert.notEqual(index, -1, 'Expected source marker: ' + marker);
  return index;
};

// The request limiter must run before either file routes or any JSON body parser.
const apiLimiterAt = at("app.use('/api', apiRequestLimiter);");
const fileLimiterAt = at("app.use('/api/files', fileUploadPreParserLimiter);");
const chatLimiterAt = at("app.use('/api/chat', chatLargeBodyLimiter);");
const mountFilesAt = at('const cloudflareFileTools = mountFiles(app,');
const chatParserAt = at("app.use('/api/chat', chatJsonParser);");
const bootstrapParserAt = at("app.use('/api/memory/bootstrap', memoryBootstrapJsonParser);");
const restoreParserAt = at("app.use('/api/memory/conversation/:conversationId/restore', memoryRestoreJsonParser);");
const smallParserAt = at('return smallJsonParser(req, res, next);');
const memoryBoundaryAt = at("app.use('/api/memory', memoryReadLimiter, memoryWriteLimiter, protectMemoryMutation);");

assert.ok(apiLimiterAt < fileLimiterAt && fileLimiterAt < mountFilesAt,
  'API and file upload limiters must be installed before the file routes');
assert.ok(apiLimiterAt < chatLimiterAt && chatLimiterAt < chatParserAt,
  'large chat bodies must be rate-limited before JSON parsing');
assert.ok(chatParserAt < smallParserAt && restoreParserAt < smallParserAt,
  'specialized route parsers must be installed before the default JSON parser');
assert.ok(bootstrapParserAt < smallParserAt, 'bootstrap parser must be installed before the default JSON parser');
assert.ok(memoryBoundaryAt < smallParserAt,
  'memory rate limits and origin checks must run before the body is parsed');
assert.match(server, /limit: '24mb'/, 'attachment-capable chat routes must retain their existing payload allowance');
assert.match(server, /limit: '2mb'/, 'memory bootstrap history must retain a dedicated bounded parser');
assert.match(server, /limit: '8mb'/, 'large conversation restore requests must retain a dedicated bounded parser');
assert.match(server, /limit: '1mb'/, 'ordinary API JSON bodies must use the smaller default limit');
assert.match(server, /app.use\('\/api\/chat', chatJsonParser\)/);
assert.match(server, /app.use\('\/api\/memory\/conversation\/:conversationId\/restore', memoryRestoreJsonParser\)/);
assert.ok(!server.includes("app.use(express.json({ limit: '24mb', strict: true }));"),
  'the former global 24 MB parser must not return');
assert.match(server, /limit: 600/, 'a general API request budget must exist');
assert.match(server, /limit: 180/, 'memory reads must have a separate budget');
assert.match(server, /limit: 45/, 'memory writes must have a separate budget');
assert.match(server, /limit: 6/, 'file endpoints must have a pre-parser request budget');
assert.match(server, /limit: 8,[\s\S]*?CHAT_PAYLOAD_RATE_LIMITED/,
  'large chat payloads must have a pre-parser request budget');
assert.match(server, /req.get\('x-orbit-voice-internal'\) === voiceInternalRequestSecret/,
  'internal voice turns must not be blocked by the large-payload limiter');
assert.ok(server.includes('sameOriginStateChangeAllowed(req)'),assert.ok(server.includes("pathname === '/api/memory/bootstrap'"), 'bootstrap must bypass the small default parser');

  'state-changing memory routes must use the shared same-origin guard');

// Exercise the actual origin helper instead of only checking for source strings.
const request = headers => ({
  protocol: 'https',
  get(name) { return headers[String(name).toLowerCase()] || ''; }
});
const site = 'https://orbit-x-ai.onrender.com';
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
})), false, 'cross-site fetch metadata must fail even if Origin is spoof-like');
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

// Uploaded office files must have bounded decompression and no implicit remote asset fetches.
assert.match(files, /allowRemoteAssets: false/);
assert.match(files, /abortSignal: parseController.signal/);
assert.match(files, /maxUncompressedBytes: 64 * 1024 * 1024/);
assert.match(files, /maxZipEntries: 1500/);
assert.match(files, /maxTableCells: 100000/);
assert.match(files, /maxXmlElements: 200000/);
assert.match(files, /maxRepeatedContent: 4 * 1024 * 1024/);
assert.match(files, /maxRawContentLength: 8 * 1024 * 1024/);
assert.match(files, /CLOUDFLARE_LOCAL_PARSER_TIMEOUT/);

assert.ok(packageJson.scripts.check.includes('node scripts/check-security-hardening.mjs'),
  'the new security test must be part of the production build gate');
assert.ok(packageJson.scripts.check.includes('node --check src/security-boundaries.js'),
  'the shared security boundary helper must receive a syntax check');

console.log('Security hardening checks passed: pre-parser throttling, route-specific JSON bounds, memory origin/rate controls, and OfficeParser resource limits.');
