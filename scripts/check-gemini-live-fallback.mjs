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
const removedProvider = new RegExp(['DEEP', 'FA'].join(''), 'i');
assert.ok(pkg.dependencies.ws, 'The server WebSocket implementation must be an explicit dependency.');
assert.match(pkg.scripts.check, /check-gemini-live-fallback\.mjs/);
assert.match(server, /attachGeminiLiveProxy\(httpServer\)/);
assert.match(server, /geminiLiveStatus/);
assert.match(server, /api\/voice\/gemini-live\/transcript/);
assert.match(server, /memory\.saveMessage\(userId, conversationId, item\.role, item\.content\)/);
assert.match(server, /memory\.isConversationDeleted\(userId, conversationId\)/);
assert.match(server, /orbit-voice\.js\?v=1\.5\.0/);

assert.match(proxy, /wss:\/\/generativelanguage\.googleapis\.com\/ws\/google\.ai\.generativelanguage\.v1beta\.GenerativeService\.BidiGenerateContent/);
assert.match(proxy, /searchParams\.set\('key', apiKey\)/);
assert.match(proxy, /GEMINI_API_KEY/);
assert.match(proxy, /gemini-live-1/);
assert.match(proxy, /MAX_ACTIVE_SESSIONS = 5/);
assert.match(proxy, /MAX_STARTS_PER_MINUTE = 5/);
assert.match(proxy, /classifyGoogleClose/);
assert.match(proxy, /GEMINI_DAILY_LIMIT/);
assert.match(proxy, /GEMINI_PERMISSION_DENIED/);
assert.match(proxy, /VOICE_ALLOWED_ORIGINS/);
assert.match(proxy, /MAX_MESSAGE_BYTES/);
assert.doesNotMatch(proxy, removedProvider);
assert.doesNotMatch(proxy, /x-goog-api-key/);

assert.match(client, /activateGeminiFallback\('elevenlabs_reply_timeout'/);
assert.match(client, /activateGeminiFallback\('elevenlabs_start_failed'/);
assert.match(client, /activateGeminiFallback\('elevenlabs_runtime_error'/);
assert.match(client, /model: 'models\/' \+ String\(status\.model \|\| 'gemini-live-1'\)/);
assert.match(client, /responseModalities: \['AUDIO'\]/);
assert.match(client, /inputAudioTranscription: \{\}/);
assert.match(client, /outputAudioTranscription: \{\}/);
assert.match(client, /audio\/pcm;rate=16000/);
assert.match(client, /createBuffer\(1, sampleCount, 24000\)/);
assert.match(client, /recentConversationContext/);
assert.match(client, /persistGeminiVoiceMessages/);
assert.match(client, /api\/voice\/gemini-live\/transcript/);
assert.match(client, /ORBITAI_CHAT_MEMORY/);
assert.match(client, /recoverGeminiSession/);
assert.match(client, /GEMINI_DAILY_LIMIT/);
assert.match(client, /GEMINI_PERMISSION_DENIED/);
assert.doesNotMatch(client, removedProvider);
assert.doesNotMatch(client, /x-goog-api-key/);
assert.match(memory, /recordMessage/);
assert.match(ui, /window\.OrbitConversation/);
assert.doesNotMatch(ui, /gemini-live|Gemini Live/i);

assert.match(envExample, /GEMINI_API_KEY=add-google-gemini-api-key-in-render/);
assert.match(envExample, /GEMINI_LIVE_MODEL=gemini-live-1/);
assert.doesNotMatch(envExample, removedProvider);
assert.doesNotMatch(proxy + client + envExample, removedProvider);

console.log('[ORBIT X] Google Gemini Live checks passed: direct Google WebSocket, server-only API key, free-tier session guards, ElevenLabs failover, PCM audio, Neon transcript continuity, and no retired provider path.');
