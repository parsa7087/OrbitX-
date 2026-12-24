import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [part, server, files, packageJson] = await Promise.all([
  readFile(path.join(root, 'client', 'parts', 'v1495', 'part-060.txt'), 'utf8'),
  readFile(path.join(root, 'server.js'), 'utf8'),
  readFile(path.join(root, 'src', 'files.cjs'), 'utf8'),
  readFile(path.join(root, 'package.json'), 'utf8').then(JSON.parse)
]);

// Active v1495 browser request: every provider, normal chat, tools and attachments
// must share the same five-minute client-side deadline.
assert.equal(part.split('const ORBIT_CHAT_TIMEOUT_MS=5*60*1000;').length - 1, 1,
  'The active chat script must define one five-minute request timeout.');
const remoteStart = part.indexOf('async function orbitRemoteReply(message,extra){');
const remoteEnd = part.indexOf('\n}\n\nasync function orbitGenerateImage(prompt)', remoteStart);
assert.ok(remoteStart >= 0 && remoteEnd > remoteStart, 'The active remote chat function must be present.');
const remote = part.slice(remoteStart, remoteEnd);
assert.ok(remote.includes('const timer=setTimeout(()=>controller.abort(),requestTimeoutMs);'),
  'Every remote chat request must use a bounded client deadline, including the extended file-job deadline.');
assert.ok(!remote.includes('needsLong?90000:45000') && !remote.includes('45000') && !remote.includes('90000'),
  'No legacy 45-second or 90-second client timeout may remain in chat.');
assert.ok(remote.includes("if(endpoint==='/api/chat/gapgpt'&&!attachments.length)payload.stream=true;"),
  'GapGPT and attachment requests must retain streaming transport.');
assert.ok(remote.includes('signal:controller.signal'),
  'The five-minute deadline must actually abort the pending network request.');

// Server-side OpenAI-compatible clients all use one shared five-minute timeout.
// This covers the primary Groq/OpenAI slot, Cloudflare and GapGPT.
assert.equal(server.split('const CHAT_UPSTREAM_TIMEOUT_MS = 5 * 60 * 1000;').length - 1, 1,
  'The server must define one shared five-minute upstream timeout.');
assert.equal(server.split('timeout: CHAT_UPSTREAM_TIMEOUT_MS,').length - 1, 3,
  'All three OpenAI-compatible chat clients must use the shared five-minute timeout.');
assert.ok(server.includes('const GEMINI_CHAT_TIMEOUT_MS = CHAT_UPSTREAM_TIMEOUT_MS;'),
  'Gemini must use the same shared timeout rather than a separate deadline.');
const geminiStart = server.indexOf("app.post('/api/chat/gemini'");
const geminiEnd = server.indexOf("\napp.post('/api/chat/gapgpt'", geminiStart);
assert.ok(geminiStart >= 0 && geminiEnd > geminiStart);
assert.ok(server.slice(geminiStart, geminiEnd).includes('signal: AbortSignal.timeout(GEMINI_CHAT_TIMEOUT_MS)'),
  'Gemini upstream generation must use the shared five-minute timeout.');
const searchStart = server.indexOf('async function cloudflareWebSearch(query)');
const searchEnd = server.indexOf('\n}\n\n// Cloudflare Workers AI route', searchStart);
assert.ok(searchStart >= 0 && searchEnd > searchStart);
assert.ok(server.slice(searchStart, searchEnd).includes('setTimeout(() => controller.abort(), CHAT_UPSTREAM_TIMEOUT_MS)'),
  'The web-search phase must not retain its old short timeout.');
assert.equal(server.split('const CHAT_PROGRESS_TTL_MS = CHAT_UPSTREAM_TIMEOUT_MS + 30_000;').length - 1, 1,
  'Chat progress state must outlive the five-minute request deadline.');
assert.equal(server.split('now - state.updatedAt > CHAT_PROGRESS_TTL_MS').length - 1, 1);
assert.equal(server.split('Date.now() - state.updatedAt > CHAT_PROGRESS_TTL_MS').length - 1, 1);

// File-backed chat analysis and file generation use the same five-minute cap.
// Local OfficeParser remains independently bounded to protect the server from
// oversized or malformed uploaded archives.
assert.equal(files.split('const FILE_PROCESSING_TIMEOUT_MS = 5 * 60 * 1000;').length - 1, 1,
  'File processing must define one shared five-minute provider timeout.');
assert.equal(files.split('setTimeout(() => controller.abort(), FILE_PROCESSING_TIMEOUT_MS)').length - 1, 2,
  'Cloudflare document conversion and audio transcription must both use the five-minute timeout.');
const conversionStart = files.indexOf('async function convertOne(file)');
const audioStart = files.indexOf('async function transcribeAudio(file)');
const preparationStart = files.indexOf('async function prepareAttachments(rawFiles)');
assert.ok(conversionStart >= 0 && audioStart > conversionStart && preparationStart > audioStart);
assert.ok(files.slice(conversionStart, audioStart).includes('setTimeout(() => controller.abort(), FILE_PROCESSING_TIMEOUT_MS)'));
assert.ok(files.slice(audioStart, preparationStart).includes('setTimeout(() => controller.abort(), FILE_PROCESSING_TIMEOUT_MS)'));
assert.equal(files.split('{ timeout: FILE_PROCESSING_TIMEOUT_MS, maxRetries: 0 }').length - 1, 2,
  'File analysis and generated-file completion must use the five-minute timeout.');
assert.ok(files.includes('const parseTimeout = setTimeout(() => parseController.abort(), 30000);'),
  'The local OfficeParser resource guard must remain unchanged.');
assert.ok(packageJson.scripts?.check?.includes('node scripts/check-chat-timeout.mjs'),
  'The timeout regression test must run as part of npm run check.');

assert.ok(remote.includes('const attachments=Array.isArray(extra?.attachments)?extra.attachments:[];'),
  'The active client must normalize attachments before selecting its transport.');
assert.ok(remote.includes("if(endpoint==='/api/chat/gapgpt'&&!attachments.length)payload.stream=true;"),
  'File uploads must not use a long-lived SSE response.');
assert.ok(remote.includes("if(data&&typeof data==='object'&&typeof data.jobId==='string')data=await orbitWaitForFileAnalysisJob(data,controller);"),
  'The client must poll the background file-analysis job after the initial 202 response.');
assert.ok(remote.includes('const requestTimeoutMs=attachments.length?11*60*1000:ORBIT_CHAT_TIMEOUT_MS;'),
  'File analysis must have enough client time for transcription plus text analysis.');
assert.ok(part.includes('async function orbitWaitForFileAnalysisJob(job,controller){'),
  'The active client must include the authenticated file-job polling helper.');
assert.ok(part.includes("method:'GET',headers:{'Accept':'application/json','X-Orbit-File-Job-Token':jobToken},"),
  'Polling must authenticate each job-status request with its opaque token.');
assert.ok(part.includes('await new Promise(resolve=>setTimeout(resolve,2000));'),
  'File-job polling must use bounded intervals rather than a tight loop.');

const fileMiddlewareStart = server.indexOf("app.use('/api/chat', chatFileLimiter, chatAudioLimiter, async (req, res, next) => {");
const fileMiddlewareEnd = server.indexOf('\n\nconst instructions = ', fileMiddlewareStart);
assert.ok(fileMiddlewareStart >= 0 && fileMiddlewareEnd > fileMiddlewareStart,
  'The provider-independent file-analysis middleware must remain present.');
const fileMiddleware = server.slice(fileMiddlewareStart, fileMiddlewareEnd);
assert.ok(fileMiddleware.includes('chatFileAnalysisJobs.set(jobId, job);'),
  'The server must register a background file-analysis job.');
assert.ok(fileMiddleware.includes('res.status(202).json({'),
  'The upload request must return quickly with an accepted job ID.');
assert.ok(fileMiddleware.includes('setImmediate(() => {'),
  'The expensive analysis must run after the upload request is returned.');
assert.ok(fileMiddleware.includes('cloudflareFileTools.analyze(rawAttachments, prompt, history)'),
  'The background job must use the existing provider-independent file-analysis pipeline.');
assert.ok(fileMiddleware.includes("job.status = 'completed';") && fileMiddleware.includes("job.status = 'failed';"),
  'The background task must persist both completion and failure states.');
assert.ok(!fileMiddleware.includes("res.write(': keep-alive"),
  'The file-analysis route must not depend on a long-held streaming response.');

const jobRouteStart = server.indexOf("app.get('/api/chat/file-analysis/:jobId'");
const jobRouteEnd = server.indexOf('\n\nfunction protectMemoryMutation', jobRouteStart);
assert.ok(jobRouteStart >= 0 && jobRouteEnd > jobRouteStart,
  'The authenticated file-analysis status route must be registered.');
const jobRoute = server.slice(jobRouteStart, jobRouteEnd);
assert.ok(jobRoute.includes("req.get('x-orbit-file-job-token')"),
  'The job-status route must require the job token.');
assert.ok(jobRoute.includes('timingSafeEqual(supplied, expected)'),
  'The job token must be compared in constant time.');

assert.ok(files.includes('[ORBIT X files] audio transcription started:'),
  'Whisper requests must log a safe start diagnostic.');
assert.ok(files.includes('[ORBIT X files] audio transcription response received:'),
  'Whisper response status and elapsed time must be logged.');
assert.ok(files.includes('[ORBIT X files] text analysis completed:'),
  'Text-model analysis must log its own elapsed time.');

console.info('[ORBIT X] File analysis job regression checks passed: immediate enqueue, authenticated polling, job lifecycle, Whisper and analysis diagnostics.');
