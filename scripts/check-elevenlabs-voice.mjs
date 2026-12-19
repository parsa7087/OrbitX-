import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const [s,r,c,u,p,m]=await Promise.all([
 readFile(new URL('../server.js',import.meta.url),'utf8'),
 readFile(new URL('../voice-router.cjs',import.meta.url),'utf8'),
 readFile(new URL('../public/orbit-voice.js',import.meta.url),'utf8'),
 readFile(new URL('../public/voice-setup.html',import.meta.url),'utf8'),
 readFile(new URL('../package.json',import.meta.url),'utf8'),
 readFile(new URL('../public/orbitx-memory-bridge-v1428.js',import.meta.url),'utf8')
]);
assert.ok(JSON.parse(p).dependencies['@elevenlabs/elevenlabs-js']);
assert.match(s,/engine\.attach\(httpServer,'\/ws'/);
assert.match(s,/\/api\/chat/);
assert.match(s,/X-ORBIT-VOICE-INTERNAL/);
assert.match(s,/auth:\{enable_auth:true\}/);
assert.match(s,/privacy:\{record_voice:false\}/);
assert.match(s,/ELEVENLABS_CONVAI_WRITE_REQUIRED/);
assert.match(s,/convai_write/);
assert.match(s,/detail\.code\|\|detail\.status/);
assert.match(r,/\/v1\/convai\/conversation\/token/);
assert.match(r,/waitForRuntimeReady\(12000\)/);
assert.match(r,/setRuntimeUnavailable/);
assert.match(c,/sdkPromise/);
assert.match(c,/requestIdleCallback/);
assert.match(c,/warmVoiceTransport\(\)/);
assert.match(c,/Promise\.all\(\[loadSdk\(\),token\(\)\]\)/);
assert.doesNotMatch(c,/\/api\/voice\/status/);
assert.match(s,/const isLiveVoiceRequest = req\.get\('x-orbit-voice-internal'\) === voiceInternalRequestSecret/);
assert.match(s,/const memoryContextWaitMs = isLiveVoiceRequest \? 160 : 650/);
assert.match(s,/voiceRouter\.setRuntimeUnavailable\(\)/);
assert.match(c,/\/api\/voice\/token/);
assert.match(c,/orbitx:conversation-mute/);
assert.match(c,/orbitx:conversation-speaker/);
assert.doesNotMatch(c,/ELEVENLABS_API_KEY|xi-api-key/);
assert.match(u,/X-ORBIT-VOICE-SETUP/);
assert.match(m,/ready:identityReady,conversationId:\(\)=>conversationId/);
assert.match(s,/orbit-voice\.js\?v=1\.0\.1/);
console.log('[ORBIT X] ElevenLabs Speech Engine integration checks passed.');
