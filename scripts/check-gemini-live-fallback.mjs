import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createGeminiInboundMessageGuard, geminiLiveStatus, geminiLiveToken, isAllowedGeminiOrigin, isAllowedGeminiVoice, parseGeminiClientHeartbeat } from '../src/gemini-live-proxy.js';

const [server, client, proxy, packageJson, envExample, memory, ui] = await Promise.all([
  Promise.all([readFile(new URL('../src/pages.js', import.meta.url), 'utf8'), readFile(new URL('../server.js', import.meta.url), 'utf8')]).then(parts => parts.join('\n')),
  readFile(new URL('../public/orbit-voice.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/gemini-live-proxy.js', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8'),
  readFile(new URL('../.env.example', import.meta.url), 'utf8'),
  readFile(new URL('../public/orbitx-memory-bridge-v1428.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/orbitx-conversation-mode.js', import.meta.url), 'utf8')
]);


assert.equal(parseGeminiClientHeartbeat({ orbitx: { type: 'ping', seq: 1 } }), 1);
assert.equal(parseGeminiClientHeartbeat({ orbitx: { type: 'ping', seq: 9007199254740991 } }), 9007199254740991);
assert.equal(parseGeminiClientHeartbeat({ orbitx: { type: 'pong', seq: 1 } }), null);
assert.equal(parseGeminiClientHeartbeat({ orbitx: { type: 'ping', seq: '1' } }), null);
assert.equal(parseGeminiClientHeartbeat({ orbitx: { type: 'ping', seq: -1 } }), null);
assert.equal(parseGeminiClientHeartbeat({ orbitx: { type: 'ping', seq: 1, extra: true } }), null);
assert.equal(isAllowedGeminiVoice('gemini-4-live', 'Sulafat'), true);
assert.equal(isAllowedGeminiVoice('gemini-4-live', 'Aoede'), true);
assert.equal(isAllowedGeminiVoice('gemini-3.8-live', 'Aoede'), true);
assert.equal(isAllowedGeminiVoice('gemini-live-1', 'Aoede'), false);
assert.equal(isAllowedGeminiVoice('gemini-4-live', 'Fola'), false);
assert.equal(isAllowedGeminiVoice('gemini-live-1', 'Fola'), true);
assert.equal(isAllowedGeminiVoice('gemini-live-1', 'Puck'), true);
assert.equal(isAllowedGeminiVoice('gemini-live-1', 'Charon'), true);
assert.equal(isAllowedGeminiVoice('gemini-live-1', 'Achird'), false);
assert.equal(isAllowedGeminiVoice('unknown-model', 'Fola'), false);
assert.equal(isAllowedGeminiVoice('gemini-live-1', ''), true);
assert.equal(parseGeminiClientHeartbeat({ orbitx: { type: 'ping', seq: 1 }, extra: true }), null);

const pkg = JSON.parse(packageJson);
const removedProvider = new RegExp(['DEEP', 'FA'].join(''), 'i');
assert.ok(pkg.dependencies.ws, 'The server WebSocket implementation must be an explicit dependency.');
assert.match(pkg.scripts.check, /check-gemini-live-fallback\.mjs/);
assert.match(server, /attachGeminiLiveProxy\(httpServer\)/);
assert.match(server, /geminiLiveStatus/);
assert.match(server, /api\/voice\/gemini-live\/token/);
assert.match(server, /geminiLiveTokenLimiter/);
assert.match(server, /api\/voice\/gemini-live\/transcript/);
assert.match(server, /memory\.saveMessage\(userId, conversationId, item\.role, item\.content\)/);
assert.match(server, /memory\.isConversationDeleted\(userId, conversationId\)/);
assert.match(server, /orbit-voice\.js\?v=1\.11\.0-proxy-first-resume/);

assert.match(proxy, /wss:\/\/generativelanguage\.googleapis\.com\/ws\/google\.ai\.generativelanguage\.v1beta\.GenerativeService\.BidiGenerateContent/);
assert.match(proxy, /searchParams\.set\('key', apiKey\)/);
assert.match(proxy, /GEMINI_API_KEY/);
assert.match(proxy, /GEMINI_TTS_API_KEY/);
assert.match(proxy, /credentialSource: configuredApiKeySource\(\)/);
assert.match(proxy, /const GEMINI_SUPPORTED_MODELS = new Set\(\['gemini-4-live', 'gemini-3\.8-live', 'gemini-live-1'\]\)/);
assert.match(proxy, /const GEMINI_DEFAULT_MODEL = 'gemini-4-live'/);
assert.match(proxy, /model: ' \+ configuredModel\(\)/);
assert.match(proxy, /GEMINI_VOICE_NAMES_BY_MODEL/);
assert.match(proxy, /MAX_ACTIVE_SESSIONS = 5/);
assert.match(proxy, /MAX_STARTS_PER_MINUTE = 20/);
assert.match(proxy, /MAX_AUDIO_MESSAGES_PER_WINDOW = 1200/);
assert.match(proxy, /MAX_AUDIO_BYTES_PER_WINDOW = 2 \* 1024 \* 1024/);
assert.match(proxy, /MAX_CONTROL_MESSAGES_PER_WINDOW = 60/);
assert.doesNotMatch(proxy, /MAX_MESSAGES_PER_WINDOW = 220/);
assert.match(proxy, /classifyGoogleClose/);
assert.match(proxy, /GEMINI_SESSION_ALREADY_CONNECTED/);
assert.match(proxy, /already connected to an existing client/);
assert.match(proxy, /connectionId/);

assert.ok(proxy.includes('parseGeminiClientHeartbeat(payload)'));
assert.ok(proxy.includes('GEMINI_HEARTBEAT_UPSTREAM_UNAVAILABLE'));
assert.ok(proxy.includes('MAX_CLIENT_HEARTBEATS_PER_MINUTE = 10'));
assert.ok(proxy.includes('UPSTREAM_KEEPALIVE_INTERVAL_MS = 25000'));
assert.ok(proxy.includes('UPSTREAM_IDLE_TIMEOUT_MS = 55000'));
assert.ok(proxy.includes("upstream.on('pong'"));
assert.ok(proxy.includes('upstream.ping()'));
assert.ok(proxy.includes('clearInterval(upstreamKeepaliveTimer)'));
assert.ok(client.includes('GEMINI_HEARTBEAT_TIMEOUT_MS'));
assert.ok(client.includes('startGeminiHealthMonitor(state)'));
assert.ok(client.includes('GEMINI_AUDIO_CAPTURE_STALLED'));
assert.ok(proxy.includes('GEMINI_UPSTREAM_HEARTBEAT_TIMEOUT'));
assert.ok(client.includes('visibilitychange'));
assert.ok(client.includes('state.lastAudioFrameAt = performance.now()'));
assert.ok(client.includes('GEMINI_AUDIO_SEND_FAILED'));
const geminiAudioSendAt = client.indexOf("state.socket.send(JSON.stringify({\n        realtimeInput:");
const geminiAudioSentStampAt = client.indexOf('state.lastAudioFrameAt = performance.now();', geminiAudioSendAt);
assert.ok(geminiAudioSendAt >= 0 && geminiAudioSentStampAt > geminiAudioSendAt,
  'Only a successfully queued audio frame may refresh the sender-health timestamp.');

assert.match(proxy, /initiatedBy: closed \? cleanupReason/);
assert.match(proxy, /clientCloseCode/);
assert.match(proxy, /cleanup\('client_close'\)/);
assert.match(client, /state\.connectionId = String\(payload\.orbitx\.connectionId \|\| ''\)/);
assert.match(client, /Gemini Live proxy reported an upstream error/);
assert.match(client, /Gemini Live browser socket closed/);
assert.match(proxy, /GEMINI_DAILY_LIMIT/);
assert.match(proxy, /GEMINI_PERMISSION_DENIED/);
assert.match(proxy, /VOICE_ALLOWED_ORIGINS/);
assert.match(proxy, /MAX_MESSAGE_BYTES/);
assert.doesNotMatch(proxy, removedProvider);
assert.match(proxy, /'x-goog-api-key': apiKey/);
assert.doesNotMatch(client, /x-goog-api-key/);

assert.match(client, /activateGeminiFallback\('elevenlabs_reply_timeout'/);
assert.match(client, /activateGeminiFallback\('elevenlabs_start_failed'/);
assert.match(client, /activateGeminiFallback\('elevenlabs_runtime_error'/);
assert.match(client, /const geminiVoiceSelection = getGeminiVoiceSelection\(selectedGeminiProfile, status\.model\)/);
assert.match(client, /const requestedGeminiModel = geminiVoiceSelection\.model/);
assert.match(client, /const requestedGeminiVoiceName = geminiVoiceSelection\.voiceName/);
assert.match(client, /responseModalities: \['AUDIO'\]/);
assert.match(client, /speechConfig: \{/);
assert.match(client, /prebuiltVoiceConfig: \{ voiceName: requestedGeminiVoiceName \}/);
assert.match(client, /requestedGeminiModel/);
assert.match(client, /getGeminiStatus\(\)/);
assert.match(proxy, /v1beta\/auth_tokens/);
assert.match(proxy, /newSessionExpireTime/);
assert.match(proxy, /uses: 1/);
assert.match(client, /BidiGenerateContentConstrained/);
assert.match(client, /fetchGeminiEphemeralToken/);
assert.match(client, /access_token=/);
assert.match(client, /geminiTransportPreference: 'proxy'/);
assert.match(client, /S\.geminiTransportPreference = 'proxy'/);
assert.match(client, /state\.transport === 'direct'/);
assert.match(client, /state\.transport === 'proxy'/);
assert.match(client, /RECONNECT_DELAYS = \[900, 1800, 3600, 6500, 11000, 18000\]/);
assert.match(client, /diagVoice\('socket_closed'/);
assert.match(client, /diagVoice\('reconnect_scheduled'/);
assert.match(client, /GEMINI_AUDIO_CAPTURE_TIMEOUT_MS = 20000/);
assert.match(client, /GEMINI_AUDIO_OUTPUT_STALL_TIMEOUT_MS = 18000/);
assert.match(client, /warmGeminiStatus\(\)/);
assert.match(client, /prepareGeminiAudioResources\(generation, timing\)/);
assert.match(client, /const audioResourcesPromise = prepareGeminiAudioResources\(generation, timing\)/);
assert.match(client, /state\.audioReadyPromise = audioResourcesPromise/);
assert.match(client, /await state\.audioReadyPromise/);
assert.match(client, /sharedAudioResources: true/);
assert.match(client, /function releaseGeminiAudioResources\(\)/);
assert.match(client, /socket\.onopen = \(\) => \{/);
assert.match(client, /sendSetup\(\);/);
assert.match(client, /audio-resources-ready/);
assert.match(client, /if \(!S\.wanted \|\| S\.provider !== 'gemini'\)/,
  'An in-flight microphone permission request must remain reusable across rapid voice restarts.');
assert.match(client, /if \(shouldRetryGeminiStart\(error\)\)/,
  'Permanent setup and microphone permission failures must not trigger repeated reconnect attempts.');
assert.match(client, /finishVoiceSession\(generation, explain\(error\)\)/);
const geminiRetryHelper = client.slice(client.indexOf('function shouldRetryGeminiStart'), client.indexOf('async function activateGeminiFallback'));
assert.match(geminiRetryHelper, /OverconstrainedError/);
assert.match(geminiRetryHelper, /NotAllowedError/);
assert.match(geminiRetryHelper, /GEMINI_AUDIO_UNAVAILABLE/);
assert.doesNotMatch(client, /state\.inputStream = await navigator\.mediaDevices\.getUserMedia/,
  'Microphone acquisition must not begin only after Gemini setupComplete.');
assert.match(proxy, /let pendingSetupMessage = null/);
assert.match(proxy, /if \(upstream\.readyState !== WebSocket\.OPEN\)/);
assert.match(proxy, /pendingSetupMessage = raw/);
assert.match(proxy, /upstream\.send\(firstFrame\)/);
assert.match(proxy, /GEMINI_VOICE_NAMES_BY_MODEL/);
assert.match(proxy, /modelRequiresPaidTier: model === 'gemini-live-1'/);
assert.match(proxy, /isDedicatedPersianVoiceSession/);
assert.match(proxy, /requestedVoiceName/);
assert.match(client, /inputAudioTranscription: \{\s*languageCodes: \['fa-IR', 'en-US'\],\s*mode: 'VERBATIM',\s*customVocabulary:/);
assert.match(client, /payload\.serverContent \|\| \(/, 'standalone transcription frames are normalized with serverContent');
assert.match(client, /registerGeminiResumeConflict/);
assert.match(client, /discardedResumeHandle/);
assert.match(client, /retryDelayMs: 3200/);
assert.match(client, /silenceDurationMs: 450/);
assert.match(client, /function updateGeminiInputTranscript\(state, content\)/);
assert.match(client, /state\.inputInterimText = interimText/);
assert.match(client, /realtimeInputConfig: \{\s*automaticActivityDetection: \{\s*disabled: false,\s*startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH',\s*endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH',\s*prefixPaddingMs: 200,\s*silenceDurationMs: 450\s*\},\s*activityHandling: 'START_OF_ACTIVITY_INTERRUPTS'/);
assert.match(client, /model: 'gemini-4-live'/);
assert.match(client, /'gemini-live-1': 'Fola'/);
assert.match(client, /'gemini-live-1': 'Puck'/);
assert.match(client, /'gemini-live-1': 'Charon'/);
const selectionStart = client.indexOf('function getGeminiVoiceSelection(');
const selectionEnd = client.indexOf('\nconst RECONNECT_DELAYS', selectionStart);
assert.ok(selectionStart >= 0 && selectionEnd > selectionStart);
const getGeminiVoiceSelection = new Function(
  client.slice(selectionStart, selectionEnd) + '; return getGeminiVoiceSelection;'
)();
const testVoiceProfile = {
  model: 'gemini-4-live',
  voiceName: 'Sulafat',
  voiceNamesByModel: {
    'gemini-4-live': 'Sulafat',
    'gemini-3.8-live': 'Sulafat',
    'gemini-live-1': 'Fola'
  }
};
assert.deepEqual(getGeminiVoiceSelection(testVoiceProfile, 'gemini-4-live'), {
  model: 'gemini-4-live', voiceName: 'Sulafat'
});
assert.deepEqual(getGeminiVoiceSelection(testVoiceProfile, 'gemini-3.8-live'), {
  model: 'gemini-3.8-live', voiceName: 'Sulafat'
});
assert.deepEqual(getGeminiVoiceSelection(testVoiceProfile, 'gemini-live-1'), {
  model: 'gemini-live-1', voiceName: 'Fola'
});
assert.deepEqual(getGeminiVoiceSelection(null, 'gemini-live-1'), {
  model: 'gemini-live-1', voiceName: ''
});
assert.deepEqual(getGeminiVoiceSelection(testVoiceProfile, 'unsupported-model'), {
  model: 'gemini-4-live', voiceName: 'Sulafat'
});
assert.match(client, /languageCode: 'fa-IR'/);
assert.match(client, /createScriptProcessor\(processorBufferSize, 1, 1\)/);
assert.match(client, /'اوربیت ایکس'/);
assert.match(client, /'چت‌جی‌پی‌تی'/);
assert.match(client, /outputAudioTranscription: \{\}/);
assert.match(client, /audio\/pcm;rate=16000/);
assert.match(client, /createBuffer\(1, sampleCount, 24000\)/);
assert.match(client, /recentConversationContext/);
assert.match(client, /persistGeminiVoiceMessages/);
assert.match(client, /api\/voice\/gemini-live\/transcript/);
assert.match(client, /updateVoiceStream\('user'/);
assert.match(client, /updateVoiceStream\('assistant'/);
assert.match(client, /finalizeVoiceStream\('assistant'/);
assert.match(client, /ORBITAI_CHAT_MEMORY/);
assert.match(client, /recoverGeminiSession/);
assert.match(client, /GEMINI_HEARTBEAT_TIMEOUT_MS/);
assert.match(client, /GEMINI_HEARTBEAT_INTERVAL_MS/);
assert.match(client, /startGeminiHealthMonitor\(state\)/);
assert.match(client, /state\.socket\.send\(JSON\.stringify\(\{ orbitx: \{ type: 'ping', seq \} \}\)\)/);
assert.match(client, /payload\?\.orbitx\?\.type === 'pong'/);
assert.match(client, /GEMINI_AUDIO_CAPTURE_STALLED/);
assert.match(client, /GEMINI_AUDIO_TRACK_ENDED/);
assert.match(client, /GEMINI_AUDIO_CONTEXT_SUSPENDED/);
assert.match(client, /GEMINI_AUDIO_CONTEXT_CLOSED/);
assert.match(client, /GEMINI_BROWSER_SOCKET_STALLED/);
assert.match(client, /clearGeminiHealthMonitor\(state\)/);
assert.match(client, /visibilitychange/);
assert.match(client, /GEMINI_DAILY_LIMIT/);
assert.match(client, /GEMINI_PERMISSION_DENIED/);
assert.match(client, /GEMINI_PROXY_TRAFFIC_LIMIT/);
assert.doesNotMatch(client, removedProvider);
assert.doesNotMatch(client, /x-goog-api-key/);
assert.match(memory, /recordMessage/);
assert.match(ui, /window\.OrbitConversation/);
assert.doesNotMatch(ui, /gemini-live|Gemini Live/i);

assert.match(envExample, /GEMINI_API_KEY=add-google-gemini-api-key-in-render/);
assert.match(envExample, /GEMINI_LIVE_MODEL=gemini-4-live/);
assert.doesNotMatch(envExample, removedProvider);
assert.doesNotMatch(proxy + client + envExample, removedProvider);

// A 1,024-sample ScriptProcessor at 48 kHz emits about 46.9 audio frames/s.
// The independent 600-message/10-second guard must allow the healthy frame rate.
const audioPayload = { realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: 'A'.repeat(912) } } };
const sampleFrameIntervalMs = 1024 / 48000 * 1000;
const rawAudioBytes = Buffer.byteLength(JSON.stringify(audioPayload));
const realtimeAudioGuard = createGeminiInboundMessageGuard();
for (let frame = 0; frame < 469; frame++) {
  const result = realtimeAudioGuard(rawAudioBytes, audioPayload, frame * sampleFrameIntervalMs);
  assert.equal(result.allowed, true, 'Healthy 48 kHz Gemini audio frames must not be rate-limited.');
}

// The independent per-session audio message guard remains bounded.
const boundedAudioGuard = createGeminiInboundMessageGuard();
for (let frame = 0; frame < 1200; frame++) {
  assert.equal(boundedAudioGuard(rawAudioBytes, audioPayload, 0).allowed, true);
}
assert.equal(boundedAudioGuard(rawAudioBytes, audioPayload, 0).reason, 'audio_message_rate', 'The 1,201st frame in a 10-second window must still be rejected.');

// Audio bytes have their own bounded budget.
const boundedBytesGuard = createGeminiInboundMessageGuard({ maxAudioBytes: 2 * 1024 * 1024 });
for (let frame = 0; frame < 4; frame++) {
  assert.equal(boundedBytesGuard(512 * 1024, audioPayload, 0).allowed, true);
}
assert.equal(boundedBytesGuard(512 * 1024, audioPayload, 0).reason, 'audio_byte_rate');

// Control messages are limited separately from microphone frames.
const controlGuard = createGeminiInboundMessageGuard({ maxControlMessages: 60 });
for (let message = 0; message < 60; message++) {
  assert.equal(controlGuard(100, { clientContent: { turns: [] } }, 0).allowed, true);
}
assert.equal(controlGuard(100, { clientContent: { turns: [] } }, 0).reason, 'control_message_rate');

// A new 10-second window gets a fresh budget.
assert.equal(controlGuard(100, { clientContent: { turns: [] } }, 10000).allowed, true);

const originalPrimaryKey = process.env.GEMINI_API_KEY;
const originalTtsKey = process.env.GEMINI_TTS_API_KEY;
const originalLiveModel = process.env.GEMINI_LIVE_MODEL;
const originalAllowedOrigins = process.env.VOICE_ALLOWED_ORIGINS;
function readStatus(fetchSite = '') {
  let body = null;
  const response = {
    set() { return this; },
    status(code) { this.statusCode = code; return this; },
    json(value) { body = value; return this; }
  };
  geminiLiveStatus({ get: name => name === 'sec-fetch-site' ? fetchSite : '' }, response);
  return { statusCode: response.statusCode || 200, body };
}
try {
  process.env.GEMINI_API_KEY = '   ';
  process.env.GEMINI_TTS_API_KEY = 'test-google-tts-key';
  process.env.GEMINI_LIVE_MODEL = 'gemini-live-1';
  const liveOneStatus = readStatus();
  assert.equal(liveOneStatus.statusCode, 200);
  assert.equal(liveOneStatus.body.enabled, true);
  assert.equal(liveOneStatus.body.credentialSource, 'GEMINI_TTS_API_KEY');
  assert.equal(liveOneStatus.body.model, 'gemini-live-1', 'the paid-tier model must be selectable explicitly');
  assert.equal(liveOneStatus.body.modelRequiresPaidTier, true);

  process.env.GEMINI_LIVE_MODEL = 'gemini-3.8-live';
  const alternateModelStatus = readStatus();
  assert.equal(alternateModelStatus.body.model, 'gemini-3.8-live', 'the stable alternate model must be selectable');

  process.env.GEMINI_LIVE_MODEL = 'unknown-model';
  const invalidModelStatus = readStatus();
  assert.equal(invalidModelStatus.body.model, 'gemini-4-live', 'unknown model identifiers must never be passed upstream');
  assert.equal(invalidModelStatus.body.modelRequiresPaidTier, false);

  process.env.GEMINI_API_KEY = 'test-primary-google-key';
  const primaryStatus = readStatus();
  assert.equal(primaryStatus.body.enabled, true);
  assert.equal(primaryStatus.body.credentialSource, 'GEMINI_API_KEY');

  process.env.GEMINI_API_KEY = ' ';
  process.env.GEMINI_TTS_API_KEY = ' ';
  const missingStatus = readStatus();
  assert.equal(missingStatus.body.enabled, false);
  assert.equal(missingStatus.body.credentialSource, null);
} finally {
  if (originalPrimaryKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = originalPrimaryKey;
  if (originalTtsKey === undefined) delete process.env.GEMINI_TTS_API_KEY;
  else process.env.GEMINI_TTS_API_KEY = originalTtsKey;
  if (originalLiveModel === undefined) delete process.env.GEMINI_LIVE_MODEL;
  else process.env.GEMINI_LIVE_MODEL = originalLiveModel;
  if (originalAllowedOrigins === undefined) delete process.env.VOICE_ALLOWED_ORIGINS;
  else process.env.VOICE_ALLOWED_ORIGINS = originalAllowedOrigins;
}

// Availability metadata remains readable when browser Fetch Metadata reports cross-site.
const tokenEnv = { key: process.env.GEMINI_API_KEY, tts: process.env.GEMINI_TTS_API_KEY, origins: process.env.VOICE_ALLOWED_ORIGINS };
const nativeFetch = globalThis.fetch;
try {
  process.env.GEMINI_API_KEY = 'test-google-key';
  process.env.GEMINI_TTS_API_KEY = ' ';
  process.env.VOICE_ALLOWED_ORIGINS = 'https://orbit-x-ai.onrender.com';
  let fetchCalls = 0, capturedUrl = '', capturedOptions = null;
  globalThis.fetch = async (url, options) => {
    fetchCalls++; capturedUrl = String(url); capturedOptions = options;
    return { ok: true, status: 200, json: async () => ({ name: 'auth_tokens/abcdefghijklmnopqrstuvwxyz123456' }) };
  };
  const makeResponse = () => ({
    statusCode: 200, body: null, headers: {},
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  });
  const tokenResponse = makeResponse();
  await geminiLiveToken({ method: 'POST', headers: { origin: 'https://orbit-x-ai.onrender.com' } }, tokenResponse);
  assert.equal(tokenResponse.statusCode, 200);
  assert.equal(tokenResponse.body.token, 'auth_tokens/abcdefghijklmnopqrstuvwxyz123456');
  assert.equal(tokenResponse.headers['Cache-Control'], 'no-store');
  assert.equal(fetchCalls, 1);
  assert.equal(capturedUrl, 'https://generativelanguage.googleapis.com/v1beta/auth_tokens');
  assert.equal(capturedOptions.method, 'POST');
  assert.equal(capturedOptions.headers['x-goog-api-key'], 'test-google-key');
  const body = JSON.parse(capturedOptions.body);
  assert.equal(body.uses, 1);
  assert.ok(Date.parse(body.expireTime) > Date.now());
  assert.ok(Date.parse(body.newSessionExpireTime) > Date.now());
  assert.ok(Date.parse(body.newSessionExpireTime) < Date.parse(body.expireTime));
  const blocked = makeResponse();
  await geminiLiveToken({ method: 'POST', headers: { origin: 'https://attacker.example' } }, blocked);
  assert.equal(blocked.statusCode, 403);
  assert.equal(fetchCalls, 1);
} finally {
  globalThis.fetch = nativeFetch;
  if (tokenEnv.key === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = tokenEnv.key;
  if (tokenEnv.tts === undefined) delete process.env.GEMINI_TTS_API_KEY; else process.env.GEMINI_TTS_API_KEY = tokenEnv.tts;
  if (tokenEnv.origins === undefined) delete process.env.VOICE_ALLOWED_ORIGINS; else process.env.VOICE_ALLOWED_ORIGINS = tokenEnv.origins;
}


process.env.GEMINI_API_KEY = 'test-google-key';
process.env.GEMINI_TTS_API_KEY = ' ';
const crossSiteStatus = readStatus('cross-site');
assert.equal(crossSiteStatus.statusCode, 200);
assert.equal(crossSiteStatus.body.enabled, true);
assert.equal(crossSiteStatus.body.credentialSource, 'GEMINI_API_KEY');

// WebSocket access is still gated by a normalized, exact Origin allowlist.
process.env.VOICE_ALLOWED_ORIGINS = 'https://orbit-x-ai.onrender.com/';
assert.equal(isAllowedGeminiOrigin({
  headers: { origin: 'https://orbit-x-ai.onrender.com', host: 'orbit-x-ai.onrender.com', 'x-forwarded-proto': 'https', 'sec-fetch-site': 'cross-site' },
  socket: {}
}), true);
assert.equal(isAllowedGeminiOrigin({
  headers: { origin: 'https://evil.example', host: 'orbit-x-ai.onrender.com', 'x-forwarded-proto': 'https' },
  socket: {}
}), false);
assert.equal(isAllowedGeminiOrigin({
  headers: { host: 'orbit-x-ai.onrender.com', 'x-forwarded-proto': 'https' },
  socket: {}
}), false);
process.env.VOICE_ALLOWED_ORIGINS = 'https://voice.example.com, https://alt.example.com/';
assert.equal(isAllowedGeminiOrigin({
  headers: { origin: 'https://alt.example.com', host: 'orbit-x-ai.onrender.com', 'x-forwarded-proto': 'https' },
  socket: {}
}), true);

assert.ok(client.includes('sessionResumption: S.geminiResumeHandle'));
assert.ok(client.includes('contextWindowCompression: {'));
assert.ok(client.includes('triggerTokens: 96000'));
assert.ok(client.includes('slidingWindow: { targetTokens: 72000 }'));
assert.ok(client.includes('payload?.sessionResumptionUpdate'));
assert.ok(client.includes('payload?.goAway'));
assert.ok(client.includes('audioStreamEnd: true'));
assert.ok(client.includes('GEMINI_RESPONSE_STALL_TIMEOUT_MS = 25000'));
assert.ok(client.includes('GEMINI_RESPONSE_STALLED'));
assert.ok(client.includes('GEMINI_AUDIO_OUTPUT_STALLED'));
assert.ok(client.includes('GEMINI_AUDIO_OUTPUT_STALL_TIMEOUT_MS = 12000'));
assert.ok(client.includes('pendingOutputAudio'));
assert.ok(client.includes('Gemini resume target is still attached to an older socket'));

console.log('[ORBIT X] Google Gemini Live checks passed: normalized Origin validation, proxy-first WebSocket transport, server-only API key, bounded mobile reconnection, resumable sessions, PCM audio, Neon transcript continuity, and no retired provider path.');
