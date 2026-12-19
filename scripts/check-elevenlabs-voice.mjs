import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [server, router, client, setup, packageJson, memory] = await Promise.all([
  readFile(new URL('../server.js', import.meta.url), 'utf8'),
  readFile(new URL('../voice-router.cjs', import.meta.url), 'utf8'),
  readFile(new URL('../public/orbit-voice.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/voice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8'),
  readFile(new URL('../public/orbitx-memory-bridge-v1428.js', import.meta.url), 'utf8')
]);

assert.ok(JSON.parse(packageJson).dependencies['@elevenlabs/elevenlabs-js']);
assert.match(server, /baseEngine\.attach\(httpServer, '\/ws'/);
assert.match(server, /handleOrbitVoiceTranscript/);
assert.match(server, /\/api\/chat/);
assert.match(server, /X-ORBIT-VOICE-INTERNAL/);
assert.match(server, /auth:\{enable_auth:true\}/);
assert.match(server, /privacy:\{record_voice:false\}/);
assert.match(server, /ELEVENLABS_CONVAI_WRITE_REQUIRED/);
assert.match(server, /convai_write/);
assert.match(server, /orbitx_voice_engine_profiles/);
assert.match(server, /\/ws\/voices\//);
assert.match(server, /voiceRouter\.setVoiceProfileResolver/);
assert.match(router, /\/v1\/convai\/conversation\/token/);
assert.match(router, /waitForRuntimeReady\(12000\)/);
assert.match(router, /setRuntimeUnavailable/);
assert.match(router, /setVoiceProfileResolver/);
assert.match(router, /router\.get\('\/voices'/);
assert.match(router, /VOICE_ENGINE_NOT_READY/);
assert.match(client, /sdkPromise/);
assert.match(client, /@elevenlabs\/client@1\.44\.0/);
assert.match(client, /RECONNECT_DELAYS = \[800, 1700, 3400\]/);
assert.match(client, /MAX_RECONNECT_ATTEMPTS/);
assert.match(client, /onDisconnect: details =>/);
assert.match(client, /details\?\.reason/);
assert.match(client, /reason === 'agent'/);
assert.match(client, /reason === 'user'/);
assert.match(client, /scheduleReconnect/);
assert.match(client, /start\(\{ retry: true \}\)/);
assert.match(client, /disconnectHandled/);
assert.match(client, /attemptId !== S\.attempt/);
assert.match(client, /onStatusChange: statusEvent =>/);
assert.match(client, /clearReconnectTimer/);
assert.match(client, /requestIdleCallback/);
assert.match(client, /warmVoiceTransport\(\)/);
assert.match(client, /fetch\('\/api\/voice\/voices'/);
assert.match(client, /fetchVoiceToken\(voiceKey\)/);
assert.match(client, /const modulePromise = loadSdk\(\)/);
assert.match(client, /orbitx:conversation-voice/);
assert.match(client, /restartForVoice/);
assert.doesNotMatch(client, /ELEVENLABS_API_KEY|xi-api-key/);
assert.match(client, /\/api\/voice\/token/);
assert.match(client, /orbitx:conversation-mute/);
assert.match(client, /orbitx:conversation-speaker/);
assert.match(client, /orbitx:conversation-preview/);
assert.match(setup, /X-ORBIT-VOICE-SETUP/);
assert.match(memory, /ready:identityReady,conversationId:\(\)=>conversationId/);
assert.match(server, /orbit-voice\.js\?v=1\.2\.0/);

console.log('[ORBIT X] Speech Engine checks passed: isolated voice profiles, server-only credentials, token routing, preview muting, SDK disconnect reasons, bounded reconnect with backoff, manual-stop cancellation, and reconnect-on-selection.');
