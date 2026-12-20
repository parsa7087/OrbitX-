import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [server, client, proxy, packageJson, envExample, memory, ui] = await Promise.all([
  readFile(new URL('../server.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/orbit-voice.js', import.meta.url), 'utf8'),
  readFile(new URL('../gemini-live-proxy.js', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8'),
  readFile(new URL('../.env.example', import.meta.url), 'utf8'),
  readFile(new URL('../public/orbitx-memory-bridge-v1428.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/orbitx-conversation-mode.js', import.meta.url), 'utf8')
]);

const pkg = JSON.parse(packageJson);
assert.ok(pkg.dependencies.ws, 'The server WebSocket implementation must be an explicit dependency.');
assert.match(pkg.scripts.check, /check-gemini-live-fallback\.mjs/);
assert.match(server, /attachGeminiLiveProxy\(httpServer\)/);
assert.match(server, /geminiLiveStatus/);
assert.match(server, /api\/voice\/gemini-live\/transcript/);
assert.match(server, /memory\.saveMessage\(userId, conversationId, item\.role, item\.content\)/);
assert.match(server, /memory\.isConversationDeleted\(userId, conversationId\)/);
assert.match(server, /user_id<>\$2 LIMIT 1/);
assert.match(server, /const lastSaved = recent\[recent\.length - 1\]/);
assert.doesNotMatch(server, /recent\.slice\(-8\)\.some/);
assert.match(server, /orbit-voice\.js\?v=1\.4\.1/);
assert.match(proxy, /wss:\/\/live\.deepfa\.ir\/ws\/google\.ai\.generativelanguage\.v1beta\.GenerativeService\.BidiGenerateContent/);
assert.match(proxy, /x-goog-api-key/);
assert.match(proxy, /DEEPFA_API_KEY/);
assert.match(proxy, /GEMINI_NOT_CONFIGURED/);
assert.match(proxy, /classifyDeepFaClose/);
assert.match(proxy, /GEMINI_CREDIT_REQUIRED/);
assert.match(proxy, /GEMINI_MODEL_NOT_ALLOWED/);
assert.match(proxy, /GEMINI_IP_REJECTED/);
assert.ok(proxy.includes("upstream.on('close', (code, reason)"));
assert.match(proxy, /VOICE_ALLOWED_ORIGINS/);
assert.match(proxy, /MAX_ACTIVE_SESSIONS/);
assert.match(proxy, /MAX_MESSAGE_BYTES/);
assert.match(client, /11000\)/);
assert.match(client, /activateGeminiFallback\('elevenlabs_reply_timeout'/);
assert.match(client, /activateGeminiFallback\('elevenlabs_start_failed'/);
assert.match(client, /activateGeminiFallback\('elevenlabs_runtime_error'/);
assert.match(client, /provider === 'gemini'/);
assert.match(client, /models\/' \+ String\(status\.model/);
assert.match(client, /responseModalities: \['AUDIO'\]/);
assert.doesNotMatch(client, /speechConfig: \{ languageCode:/);
assert.match(client, /inputAudioTranscription: \{ languageCodes: \['fa', 'en-US'\] \}/);
assert.match(client, /outputAudioTranscription: \{ languageCodes: \['fa'\] \}/);
assert.match(client, /realtimeInput: \{[\s\S]{0,80}audio: \{ mimeType: 'audio\/pcm;rate=16000'/);
assert.doesNotMatch(client, /mediaChunks:/);
assert.match(client, /createBuffer\(1, sampleCount, 24000\)/);
assert.match(client, /realtimeInput: \{ text: String\(pendingText\)/);
assert.match(client, /recentConversationContext/);
assert.match(client, /persistGeminiVoiceMessages/);
assert.match(client, /api\/voice\/gemini-live\/transcript/);
assert.match(client, /ORBITAI_CHAT_MEMORY/);
assert.match(client, /orbitvoice:message/);
assert.match(client, /recoverGeminiSession/);
assert.match(client, /GEMINI_CREDIT_REQUIRED/);
assert.match(client, /GEMINI_MODEL_NOT_ALLOWED/);
assert.match(client, /GEMINI_IP_REJECTED/);
assert.match(client, /GEMINI_POLICY_REJECTED/);
assert.doesNotMatch(client, /DEEPFA_API_KEY|x-goog-api-key/);
assert.match(memory, /recordMessage/);
assert.match(ui, /window\.OrbitConversation/);
assert.doesNotMatch(ui, /gemini-live|Gemini Live|DEEPFA/);
assert.match(envExample, /DEEPFA_API_KEY=add-deepfa-api-key-in-render/);
assert.match(envExample, /GEMINI_LIVE_MODEL=gemini-3\.8-live/);

console.log('[ORBIT X] Gemini Live fallback checks passed: secure DeepFA proxy, ElevenLabs timeout/error failover, Persian PCM audio, transcript continuity, and no UI modification.');
