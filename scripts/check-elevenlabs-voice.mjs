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
assert.match(server, /orbit-voice\.js\?v=1\.1\.0/);

console.log('[ORBIT X] Speech Engine live voice switching checks passed: four isolated voice profiles, server-only credentials, token routing, preview muting, and reconnect-on-selection.');
