import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const voiceRouter = require('../src/voice-router.cjs');
const {
  classifyElevenLabsError,
  classifyElevenLabsQuota,
  verifyElevenLabsVoice
} = require('../src/elevenlabs-diagnostics.cjs');

const {
  ORBIT_VOICE_ASR_KEYWORDS,
  ORBIT_VOICE_REQUIRED_CLIENT_EVENTS,
  buildOrbitVoiceSpeechEngineConfig,
  buildOrbitVoiceSpeechEnginePatch,
  orbitVoiceSpeechEngineConfigMatches
} = require('../src/orbit-voice-engine-config.cjs');


const signedUrlOnly = voiceRouter.extractConversationCredential('websocket', {
  signed_url: 'wss://api.elevenlabs.io/v1/convai/conversation?signature=test'
});
assert.deepEqual(signedUrlOnly, {
  credential: 'wss://api.elevenlabs.io/v1/convai/conversation?signature=test',
  conversationId: ''
}, 'A documented successful signed_url response must be accepted without conversation_id.');
assert.deepEqual(voiceRouter.extractConversationCredential('websocket', {
  signed_url: 'wss://api.elevenlabs.io/v1/convai/conversation?signature=test',
  conversation_id: 'conv_optional_123'
}), {
  credential: 'wss://api.elevenlabs.io/v1/convai/conversation?signature=test',
  conversationId: 'conv_optional_123'
}, 'An optional conversation_id must remain available for server-side transcript mapping.');
assert.deepEqual(voiceRouter.extractConversationCredential('webrtc', { token: '  token-value  ' }), {
  credential: 'token-value',
  conversationId: ''
});
assert.equal(voiceRouter.extractConversationCredential('websocket', { signed_url: '' }), null);
assert.equal(voiceRouter.extractConversationCredential('websocket', { signed_url: 12 }), null);

const baseSpeechConfig = {
  asr: {
    quality: 'standard',
    provider: 'elevenlabs',
    user_input_audio_format: 'pcm_16000',
    keywords: ['BaseKeyword']
  },
  turn: { turn_timeout: 7, turn_eagerness: 'normal' },
  vad: { background_voice_detection: false, base_vad_option: true },
  conversation: { client_events: ['audio', 'base_custom_event'] }
};
const existingVoiceConfig = {
  asr: { quality: 'standard', keywords: ['ProfileKeyword'] },
  turn: { turn_timeout: 11, profile_turn_option: true },
  vad: { background_voice_detection: false, profile_vad_option: true },
  conversation: { client_events: ['profile_custom_event'] }
};
const expectedVoiceConfig = buildOrbitVoiceSpeechEngineConfig(baseSpeechConfig, existingVoiceConfig);
assert.equal(expectedVoiceConfig.asr.quality, 'high');
assert.equal(expectedVoiceConfig.asr.provider, 'elevenlabs');
assert.equal(expectedVoiceConfig.asr.user_input_audio_format, 'pcm_16000');
assert.ok(expectedVoiceConfig.asr.keywords.includes('BaseKeyword'));
assert.ok(expectedVoiceConfig.asr.keywords.includes('ProfileKeyword'));
assert.ok(expectedVoiceConfig.asr.keywords.includes('اوربیت ایکس'));
assert.ok(ORBIT_VOICE_ASR_KEYWORDS.length > 10);
assert.equal(expectedVoiceConfig.turn.turn_timeout, 7);
assert.equal(expectedVoiceConfig.turn.turn_eagerness, 'eager');
assert.equal(expectedVoiceConfig.turn.profile_turn_option, true);
assert.equal(expectedVoiceConfig.vad.background_voice_detection, true);
assert.equal(expectedVoiceConfig.vad.profile_vad_option, true);
assert.ok(ORBIT_VOICE_REQUIRED_CLIENT_EVENTS.includes('interruption'));
assert.ok(ORBIT_VOICE_REQUIRED_CLIENT_EVENTS.includes('tentative_user_transcript'));
assert.ok(expectedVoiceConfig.conversation.client_events.includes('base_custom_event'));
assert.ok(expectedVoiceConfig.conversation.client_events.includes('profile_custom_event'));
assert.ok(expectedVoiceConfig.conversation.client_events.includes('interruption'));
assert.equal(expectedVoiceConfig.conversation.max_duration_seconds, 7200,
  'Speech Engine sessions must use the documented 7,200-second maximum.');
const speechConfigPatch = buildOrbitVoiceSpeechEnginePatch(baseSpeechConfig, existingVoiceConfig);
assert.equal(speechConfigPatch.conversation.max_duration_seconds, 7200,
  'Remote Speech Engine reconciliation must patch the maximum duration.');
const staleDurationConfig = {
  ...expectedVoiceConfig,
  conversation: { ...expectedVoiceConfig.conversation, max_duration_seconds: 600 }
};
assert.equal(orbitVoiceSpeechEngineConfigMatches(staleDurationConfig, expectedVoiceConfig), false,
  'A remote config that remains at the default 600 seconds must fail verification.');
assert.deepEqual(Object.keys(speechConfigPatch).sort(), ['asr', 'conversation', 'turn', 'vad']);
assert.equal(orbitVoiceSpeechEngineConfigMatches({ ...existingVoiceConfig, ...expectedVoiceConfig }, expectedVoiceConfig), true);


const validSpeechEngineRoute = /^\/ws(?:\/voices\/[a-z0-9_-]+)?$/i;
for (const route of ['/ws', '/ws/voices/sara', '/ws/voices/myriam', '/ws/voices/javid', '/ws/voices/kasra']) {
  assert.equal(validSpeechEngineRoute.test(route), true, 'Expected valid Speech Engine route: ' + route);
}
assert.equal(validSpeechEngineRoute.test('/ws/voices/sara/extra'), false);

const [server, router, client, voiceUi, setup, packageJson, memory, diagnostics, engineConfig] = await Promise.all([
  Promise.all([readFile(new URL('../src/pages.js', import.meta.url), 'utf8'), readFile(new URL('../server.js', import.meta.url), 'utf8')]).then(parts => parts.join('\n')),
  readFile(new URL('../src/voice-router.cjs', import.meta.url), 'utf8'),
  readFile(new URL('../public/orbit-voice.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/orbitx-conversation-mode.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/voice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8'),
  readFile(new URL('../public/orbitx-memory-bridge-v1428.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/elevenlabs-diagnostics.cjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/orbit-voice-engine-config.cjs', import.meta.url), 'utf8')
]);

assert.ok(JSON.parse(packageJson).dependencies['@elevenlabs/elevenlabs-js']);
assert.ok(server.includes("import { rateLimit } from 'express-rate-limit'"));
assert.ok(!server.includes("import rateLimit from 'express-rate-limit'"));
assert.ok(server.includes('verifyElevenLabsVoice(apiKey, voiceId)'));
assert.ok(server.includes('voice profile skipped; configured ElevenLabs voice is not verified'));
assert.ok(router.includes('available: !!profile && providerCheck.verified === true'));
assert.match(router, /id: 'sara', name: 'Sara'.*provider: 'gemini', geminiVoiceName: 'Aoede'/);
assert.doesNotMatch(router, /id: 'sara', name: 'Sara'.*provider: 'elevenlabs'/);
assert.match(client, /sara: Object\.freeze\(\{\s*voiceName: 'Aoede'/);
assert.match(router, /provider: 'gemini', geminiVoiceName: 'Sulafat'/);
assert.match(router, /provider: 'gemini', geminiVoiceName: 'Achird'/);
assert.match(router, /provider: 'gemini', geminiVoiceName: 'Algieba'/);
assert.match(router, /geminiConfigured/);
assert.match(client, /GEMINI_VOICE_PROFILES/);
assert.match(client, /S\.provider = S\.geminiVoiceKey \? 'gemini' : 'elevenlabs'/);
assert.match(client, /S\.geminiVoiceKey = ''/);
assert.ok(client.includes('voice.available === true && voice.providerVerified === true'));
assert.ok(client.includes("if (voiceKey) params.set('voice', voiceKey);"), 'Empty voice key must preserve the default Speech Engine route.');
assert.ok(voiceUi.includes('localStorage.removeItem(VKEY)'));

assert.equal(
  classifyElevenLabsError(401, { detail: { message: 'This request exceeds your quota limit of 10,000 characters.' } }),
  'quota_exceeded',
  'ElevenLabs quota exhaustion can be returned as HTTP 401.'
);
assert.equal(
  classifyElevenLabsError(401, { detail: { status: 'invalid_api_key', message: 'Invalid API key' } }),
  'auth_failed'
);
assert.equal(
  classifyElevenLabsError(402, { detail: { type: 'payment_required', code: 'insufficient_credits' } }),
  'quota_exceeded'
);
assert.equal(
  classifyElevenLabsError(403, { detail: { type: 'authorization_error' } }),
  'access_denied'
);
assert.equal(
  classifyElevenLabsError(401, { detail: { status: 'missing_permissions', message: 'This API key is missing required permissions.' } }),
  'access_denied',
  'A restricted API key can report a missing endpoint scope as HTTP 401.'
);
assert.equal(
  classifyElevenLabsError(401, { detail: { code: 'insufficient_scope', message: 'Required scope voices_read is not enabled.' } }),
  'access_denied'
);
assert.equal(
  classifyElevenLabsError(401, { detail: { message: 'This API key is missing the required voices_read scope.' } }),
  'access_denied'
);
assert.equal(
  classifyElevenLabsError(404, { detail: { code: 'voice_not_found' } }),
  'voice_not_found'
);
assert.equal(
  classifyElevenLabsError(429, { detail: { code: 'concurrent_limit_exceeded' } }),
  'rate_limited'
);
assert.equal(classifyElevenLabsError(503, {}), 'provider_unavailable');
assert.equal(classifyElevenLabsError(401, {}), 'auth_failed');

assert.equal(classifyElevenLabsQuota({
  character_count: 500,
  character_limit: 10000,
  max_credit_limit_extension: 0
}), 'available');
assert.equal(classifyElevenLabsQuota({
  character_count: 10000,
  character_limit: 10000,
  max_credit_limit_extension: 0
}), 'exhausted');
assert.equal(classifyElevenLabsQuota({
  character_count: 12000,
  character_limit: 10000,
  max_credit_limit_extension: 'unlimited'
}), 'overage_enabled');
assert.equal(classifyElevenLabsQuota({}), 'unknown');

const testVoiceId = 'voice-id-test-12345';
const verifiedVoice = await verifyElevenLabsVoice('test-api-key', testVoiceId, {
  fetchImpl: async (url, init) => {
    assert.equal(url, 'https://api.elevenlabs.io/v1/voices/' + testVoiceId);
    assert.equal(init.headers['xi-api-key'], 'test-api-key');
    return {
      ok: true,
      status: 200,
      json: async () => ({ voice_id: testVoiceId, preview_url: 'https://example.test/preview.mp3' })
    };
  }
});
assert.equal(verifiedVoice.verified, true);
assert.equal(verifiedVoice.status, 'verified');
assert.equal(verifiedVoice.previewUrl, 'https://example.test/preview.mp3');

const missingVoice = await verifyElevenLabsVoice('test-api-key', testVoiceId, {
  fetchImpl: async () => ({
    ok: false,
    status: 400,
    json: async () => ({ detail: { status: 'voice_not_found' } })
  })
});
assert.equal(missingVoice.verified, false);
assert.equal(missingVoice.status, 'voice_not_found');

const mismatchedVoice = await verifyElevenLabsVoice('test-api-key', testVoiceId, {
  fetchImpl: async () => ({
    ok: true,
    status: 200,
    json: async () => ({ voice_id: 'different-voice-id' })
  })
});
assert.equal(mismatchedVoice.verified, false);
assert.equal(mismatchedVoice.status, 'response_voice_mismatch');

const malformedVoice = await verifyElevenLabsVoice('test-api-key', 'bad', {
  fetchImpl: async () => { throw new Error('fetch must not run for malformed IDs'); }
});
assert.equal(malformedVoice.verified, false);
assert.equal(malformedVoice.status, 'voice_id_invalid');

const unreachableVoice = await verifyElevenLabsVoice('test-api-key', testVoiceId, {
  fetchImpl: async () => { throw new Error('network unavailable'); }
});
assert.equal(unreachableVoice.verified, false);
assert.equal(unreachableVoice.status, 'network_error');

const scopeRestrictedVoice = await verifyElevenLabsVoice('test-api-key', testVoiceId, {
  fetchImpl: async () => ({
    ok: false,
    status: 401,
    json: async () => ({ detail: { status: 'missing_permissions', message: 'Missing required scope voices_read.' } })
  })
});
assert.equal(scopeRestrictedVoice.verified, false);
assert.equal(scopeRestrictedVoice.status, 'access_denied');
assert.equal(scopeRestrictedVoice.httpStatus, 401);
assert.match(server, /baseEngine\.attach\(httpServer, '\/ws'/);
assert.match(server, /handleOrbitVoiceTranscript/);
assert.match(server, /\/api\/chat/);
assert.match(server, /X-ORBIT-VOICE-INTERNAL/);
assert.match(server, /auth:\{enable_auth:true\}/);
assert.match(server, /privacy:\{record_voice:false\}/);
assert.match(server, /ELEVENLABS_CONVAI_WRITE_REQUIRED/);
assert.match(server, /convai_write/);
assert.match(server, /orbitx_voice_engine_profiles/);
assert.match(server, /function orbitVoiceWebSocketUrl/);
assert.ok(server.includes("if (!/^\\/ws(?:\\/voices\\/[a-z0-9_-]+)?$/i.test(route))"));
assert.ok(server.includes("const route = '/ws/voices/' + key;"));
assert.ok(server.includes("return { url: orbitVoiceWebSocketUrl(baseConfig, route), path: route };"));
assert.match(server, /orbitVoiceWebSocketUrl\(baseConfig, '\/ws'\)/);
assert.match(server, /remoteConfig\?\.speech_engine\?\.ws_url/);
assert.match(server, /remoteWsUrl !== target\.url/);
assert.match(server, /voice profile WebSocket URL reconciled/);
assert.match(server, /default Speech Engine WebSocket URL reconciled/);
assert.match(server, /ORBIT_VOICE_STREAMING_CLIENT_EVENTS/);
assert.match(server, /buildOrbitVoiceSpeechEngineConfig/);
assert.match(server, /buildOrbitVoiceSpeechEnginePatch/);
assert.match(server, /orbitVoiceSpeechEngineConfigMatches/);
assert.match(server, /backgroundVoiceDetection: verified\?\.vad\?\.background_voice_detection === true/);
assert.match(server, /ElevenLabs Speech Engine limits verified/);
assert.match(server, /agentConcurrencyLimit/);
assert.match(server, /dailyConversationLimit/);
assert.match(server, /maxConversationDurationSeconds/);
assert.match(router, /subscription character-credit check/);
assert.match(engineConfig, /'agent_chat_response_part'/);
assert.match(engineConfig, /'tentative_user_transcript'/);
assert.match(server, /ensureOrbitVoiceStreamingClientEvents/);
assert.match(server, /orbitVoiceConversationWithStreamingClientEvents/);
assert.match(server, /verifiedDefaultWsUrl !== defaultWsUrl/);
assert.match(server, /\/ws\/voices\//);
assert.match(server, /voiceRouter\.setVoiceProfileResolver/);
assert.match(router, /\/v1\/convai\/conversation\/token/);
assert.match(router, /get-signed-url/);
assert.match(router, /function extractConversationCredential\(transport, payload\)/);
assert.match(router, /query\.set\('include_conversation_id', 'true'\)/, 'Request optional conversation metadata when supported.');
assert.doesNotMatch(router, /validConversationId/, 'Missing conversation_id must never invalidate a successful signed URL.');
assert.match(router, /parsedCredential\?\.credential/);
assert.match(router, /parsedCredential\.conversationId \? \{ conversationId: parsedCredential\.conversationId \}/);
assert.match(router, /transport === 'websocket'/);
assert.match(client, /const transport = 'webrtc'/, 'Browsers must use the official Speech Engine WebRTC token flow on every platform.');
assert.doesNotMatch(client, /const transport = \/Android\/i.test\(navigator.userAgent/);
assert.match(client, /conversationToken: token,\s*connectionType: 'webrtc'/);
assert.match(client, /signedUrl: token, connectionType: 'websocket'/);
assert.match(client, /payload\.signedUrl/);
assert.match(server, /turn_eagerness:'eager'/);
assert.match(router, /waitForRuntimeReady\(3500\)/);
assert.match(router, /VOICE_QUOTA_EXHAUSTED/);
assert.match(router, /VOICE_RATE_LIMITED/);
assert.match(router, /controller.abort\(\), 4500/);
assert.match(client, /VOICE_PREFLIGHT_TIMEOUT/);
assert.match(client, /elevenlabs_connect_timeout/);
assert.match(client, /clearConnectionWatchdog/);
assert.match(client, /S.connectWatchdog/);
assert.doesNotMatch(client, /ElevenLabs did not respond; switching to Gemini Live/);
assert.ok(client.indexOf('S.connectWatchdog = window.setTimeout') < client.indexOf('module.Conversation.startSession('), 'Connection watchdog must start before the ElevenLabs session.');
assert.ok(client.indexOf("fetch('/api/voice/token'") < client.indexOf('module.Conversation.startSession('), 'Live token preflight must complete before the ElevenLabs session starts.');
assert.match(router, /setRuntimeUnavailable/);
assert.match(router, /setVoiceProfileResolver/);
// Provider verification is distinct from Neon profile availability and configured env IDs.
assert.match(router, /api_key_missing/);
assert.match(router, /providerAccountCheck/);
assert.match(router, /const needsElevenLabs = VOICES\.some\(voice => voice\.provider !== 'gemini'\)/);
assert.match(router, /status: 'not_required', quotaStatus: 'not_applicable'/);
assert.ok(router.includes('/v1/user/subscription'));
assert.match(router, /providerAccount, voices/);
assert.match(router, /verified_preview_unavailable/);
assert.match(router, /const previewStatus = suppliedPreview && providerCheck\.verified/);
assert.match(router, /previewStatus,/);
assert.match(router, /providerVerified: providerCheck\.verified/);
assert.match(diagnostics, /classifyElevenLabsError/);
assert.match(diagnostics, /quota_exceeded/);
assert.match(diagnostics, /invalid_api_key/);
assert.match(diagnostics, /max_credit_limit_extension/);
assert.match(router, /router\.get\('\/voices'/);
// The read-only voice catalogue may be opened as a top-level browser page for diagnostics,
 // but cross-origin programmatic calls remain blocked and token issuance stays origin-protected.
const voiceListRoute = router.slice(router.indexOf("router.get('/voices'"), router.indexOf("/* A voice key selects"));
assert.match(voiceListRoute, /sec-fetch-mode/);
assert.match(voiceListRoute, /sec-fetch-dest/);
assert.ok(voiceListRoute.includes("if (!originAllowed(req) && !isTopLevelNavigation)"));
const voiceTokenRoute = router.slice(router.indexOf("router.get('/token'"));
assert.ok(voiceTokenRoute.includes("if (!originAllowed(req))"));
assert.match(router, /VOICE_ENGINE_NOT_READY/);
assert.match(client, /sdkPromise/);
assert.match(client, /@elevenlabs\/client@1\.45\.0/);
assert.doesNotMatch(client, /@elevenlabs\/client@1\.44\.0/);
assert.match(client, /@elevenlabs\/client@1\.45\.0/);
assert.match(client, /RECONNECT_DELAYS = \[900, 1800, 3600, 6500, 11000, 18000\]/);
assert.match(client, /MAX_RECONNECT_ATTEMPTS/);
assert.match(client, /onDisconnect: details =>/);
assert.match(client, /elevenlabs_agent_unavailable/);
assert.match(client, /ai agent.*not available|agent.*not available/i);
assert.match(client, /details\?\.reason/);
assert.match(client, /function isIntentionalAgentEnd\(details\)/);
assert.match(client, /details\?\.context\?\.type/);
assert.match(client, /contextType === 'end_call'/);
assert.match(client, /reason === 'agent' && isIntentionalAgentEnd\(details\)/);
assert.match(client, /reason === 'user'/);
assert.match(client, /scheduleReconnect/);
assert.match(client, /start\(\{ retry: true \}\)/);
assert.match(client, /disconnectHandled/);
assert.match(client, /attemptId !== S\.attempt/);
assert.match(client, /onStatusChange: statusEvent =>/);
assert.match(client, /onAgentChatResponsePart: part =>/);
assert.match(client, /eventType === 'interruption'/);
assert.match(client, /eventType !== 'tentative_user_transcript' && eventType !== 'user_transcript'/);
assert.match(client, /S\.lastUserText = text\.trim\(\)/);
assert.match(client, /onIncomingEvent: event =>/);
assert.match(client, /handleAgentChatResponsePart\(part\)/);
assert.match(client, /tentative_user_transcript/);
assert.match(client, /function updateVoiceStream/);
assert.match(client, /function finalizeVoiceStream/);
assert.match(client, /S\.completedTextStreams/);
assert.match(client, /clearReconnectTimer/);
assert.doesNotMatch(client, /warmVoiceTransport|requestIdleCallback\(warm/);
assert.match(client, /function prewarmOnBotEntry\(\)/);
assert.match(client, /fetch\('\/api\/voice\/voices'/);
assert.match(client, /fetchVoiceToken\(voiceKey, transport\)/);
assert.match(client, /const modulePromise = loadSdk\(\)/);
assert.match(client, /orbitx:conversation-voice/);
assert.match(client, /restartForVoice/);
const voiceTokenClient = client.slice(client.indexOf('async function fetchVoiceToken'), client.indexOf('async function loadVoices'));
assert.doesNotMatch(voiceTokenClient, /await memoryBridge\.ready/,
  'Voice-token issuance must not wait on Neon identity bootstrap; the current conversation ID is already synchronous.');
assert.match(voiceTokenClient, /const conversationId = typeof memoryBridge\?\.conversationId === 'function' \? memoryBridge\.conversationId\(\) : ''/,
  'Voice-token issuance must still bind the token to the current conversation ID.');
assert.match(client, /const \[module, token\] = await Promise\.all\(\[modulePromise, tokenPromise\]\)/,
  'SDK load and token issuance must overlap without a duplicate microphone preflight.');
assert.doesNotMatch(client, /micPromise/,
  'The SDK handles microphone capture directly; no separate preflight stream should be opened.');
assert.match(client, /connectionDelay: \{ android: 3000, ios: 0, default: 0 \}/,
  'Restore the SDK Android audio-route settling delay to avoid dropping the first microphone utterance.');
assert.doesNotMatch(client, /warmVoiceTransport\(\)/,
  'ElevenLabs SDK must not be downloaded during Gemini-first page startup.');
assert.match(client, /const voiceSheet = document\.querySelector\('body \.ob-vwrap'\)/);
assert.match(client, /!voiceSheet\.classList\.contains\('open'\)/);
assert.match(client, /observer\.observe\(voiceSheet, \{ attributes: true, attributeFilter: \['class'\] \}\)/);
assert.doesNotMatch(client, /querySelector\('#botPanel \.ob-vs'\)|classList\.contains\('sheet-open'\)/,
  'Voice changes must observe the actual picker wrapper and its actual open-state class.');
assert.doesNotMatch(client, /ELEVENLABS_API_KEY|xi-api-key/);
assert.match(client, /\/api\/voice\/token/);
assert.match(client, /orbitx:conversation-mute/);
assert.match(client, /orbitx:conversation-speaker/);
assert.match(client, /orbitx:conversation-preview/);
assert.match(setup, /X-ORBIT-VOICE-SETUP/);
assert.match(memory, /ready:identityReady,conversationId:\(\)=>conversationId/);
assert.match(server, /orbit-voice\.js\?v=1\.11\.0-proxy-first-resume/);

assert.ok(client.includes('@elevenlabs/client@1.45.0'), 'Browser voice SDK must be pinned to the current stable release.');
assert.match(engineConfig, /max_duration_seconds: 7200/);
console.log('[ORBIT X] Speech Engine checks passed: live user/assistant transcript streaming, client-event reconciliation, WebSocket verification, reconnect safety, voice isolation, token routing, and server-only credentials.');
