import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  geminiTtsCooldownDurationMs,
  parseTtsRetryAfterMs,
  sanitizeCillaProviderError,
  parseCillaModelIds,
  rankCillaTtsModelIds,
  normalizeTtsProviderOrder
} from '../src/tts-fallback.js';

assert.deepEqual(
  normalizeTtsProviderOrder('gemini,cilla,farsihoosh,elevenlabs'),
  ['gemini', 'cilla', 'farsihoosh', 'elevenlabs']
);
assert.deepEqual(
  normalizeTtsProviderOrder('Cilla > Gemini > ElevenLabs'),
  ['cilla', 'gemini', 'elevenlabs', 'farsihoosh']
);
assert.deepEqual(
  normalizeTtsProviderOrder('oncilla, cilla, unknown, google'),
  ['cilla', 'gemini', 'farsihoosh', 'elevenlabs']
);
assert.deepEqual(
  normalizeTtsProviderOrder(''),
  ['gemini', 'cilla', 'farsihoosh', 'elevenlabs']
);

const minuteLimit = 'Rate limit exceeded (limit: 3 requests per minute on Free Tier). Please retry in 30s.';
const dailyLimit = 'Rate limit exceeded (limit: 10 requests per day on Free Tier). Please retry in 1h15m3s.';
assert.equal(geminiTtsCooldownDurationMs(429, minuteLimit, null, 0), 30_000);
assert.equal(geminiTtsCooldownDurationMs(429, dailyLimit, null, 0), 4_503_000);
assert.equal(geminiTtsCooldownDurationMs(429, '10 requests per day', null, 0), 86_400_000);
assert.equal(geminiTtsCooldownDurationMs(429, 'rate limit exceeded', null, 0), 60_000);
assert.equal(geminiTtsCooldownDurationMs(503, dailyLimit, null, 0), 0);
assert.equal(parseTtsRetryAfterMs('2', '', 0), 2_000);
assert.equal(parseTtsRetryAfterMs(null, 'Please retry in 45s.', 0), 45_000);

const requestText = 'متن محرمانهٔ آزمایشی';
const diagnostic = sanitizeCillaProviderError(JSON.stringify({
  error: {
    code: 'invalid_request',
    type: 'invalid_request_error',
    message: 'Unknown voice for input: ' + requestText
  }
}));
assert.equal(diagnostic.code, 'invalid_request');
assert.equal(diagnostic.type, 'invalid_request_error');
assert.equal(diagnostic.messageClass, 'voice', 'provider message should become a safe diagnostic category');
assert.ok(!JSON.stringify(diagnostic).includes(requestText), 'provider diagnostics must not log user text');
assert.ok(!Object.hasOwn(diagnostic, 'message'), 'raw provider messages must never be logged');
const credentialDiagnostic = sanitizeCillaProviderError(JSON.stringify({
  error: {
    code: 'invalid_api_key',
    message: 'Authentication failed; api_key=sk_live_super_secret_credential_123456'
  }
}));
assert.equal(credentialDiagnostic.messageClass, 'authentication');
assert.ok(!JSON.stringify(credentialDiagnostic).includes('sk_live_super_secret_credential_123456'), 'provider credentials must never be logged');

assert.deepEqual(
  parseCillaModelIds({ data: [{ id: 'cilla-mini-v2' }, { id: 'cilla-lite-v2' }, { id: 'unrelated-model' }] }),
  ['cilla-mini-v2', 'cilla-lite-v2']
);
assert.deepEqual(
  parseCillaModelIds({ models: { mini: { id: 'cilla-mini' }, lite: { name: 'cilla-lite-v2' } } }),
  ['cilla-mini', 'cilla-lite-v2']
);
assert.deepEqual(
  rankCillaTtsModelIds(['cilla-mini-v2', 'cilla-lite-v2'], 'cilla-lite-v2'),
  ['cilla-lite-v2', 'cilla-mini-v2']
);
assert.deepEqual(
  rankCillaTtsModelIds([], 'cilla-lite-v2').slice(0, 2),
  ['cilla-lite-v2', 'cilla-lite']
);

const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
const ttsImplementation = server.slice(server.indexOf('async function tryGeminiTts'), server.indexOf("app.post('/api/chat', chatLimiter"));
const ttsRoute = server.slice(server.indexOf("app.post('/api/tts/persian'"), server.indexOf("app.post('/api/chat', chatLimiter"));
assert.ok(ttsImplementation.includes('geminiTtsCooldownUntil > Date.now()'), 'Gemini cooldown gate is missing');
assert.ok(ttsImplementation.includes('if (upstreamStatus === 429)'), 'Gemini 429 must activate cooldown');
assert.ok(ttsImplementation.includes("if (![500, 502, 503, 504].includes(upstreamStatus) || attempt === 2) break;"), 'Gemini retries must be limited to transient 5xx failures');
assert.ok(!ttsImplementation.includes('upstreamStatus === 429 &&'), 'Gemini 429 must never be retried');
assert.ok(ttsImplementation.includes('sanitizeCillaProviderError'), 'Cilla provider diagnostics are missing');
assert.ok(ttsImplementation.includes("protocol: 'openai-compatible'"), 'Active Cilla protocol diagnostic is missing');
assert.ok(ttsImplementation.includes('const apiVoiceCandidates = [...new Set([apiVoiceName, voiceId].filter(Boolean))]'), 'Cilla must try the documented display voice and normalized ID');
assert.ok(ttsImplementation.includes("diagnostic.messageClass === 'voice' && voiceIndex + 1 < apiVoiceCandidates.length"), 'Cilla voice errors must trigger only one normalized-ID retry');
assert.ok(ttsImplementation.includes('voice: selectedVoice'), 'Cilla must use the currently selected voice candidate');
assert.match(ttsImplementation, /fetch\('https:\/\/api\.oncillaai\.com\/v1\/audio\/speech'\s*,/, 'Cilla OpenAI-compatible endpoint must match the exact URL');

assert.match(server, /fetch\('https:\/\/generativelanguage\.googleapis\.com\/v1beta\/interactions'\s*,/, 'Gemini TTS must use the exact official Interactions endpoint');
assert.ok(server.includes("'x-goog-api-key': geminiKey"), 'Gemini Developer API key must be sent in the documented header');
assert.ok(ttsImplementation.includes('generation_config: { speech_config: [{ voice: geminiVoiceName }] }'), 'Gemini TTS voice configuration is missing');
assert.ok(server.includes('upstreamGoogleStatus'), 'Gemini authentication diagnostics must include safe Google status details');
assert.match(server, /fetch\('https:\/\/api\.oncillaai\.com\/v1\/models'\s*,/, 'Cilla model discovery must use the exact provider URL');
assert.ok(ttsImplementation.includes('rankCillaTtsModelIds(discoveredCillaModels, preferredCillaModel)'), 'Cilla model IDs must be selected from discovered provider models');
assert.ok(server.includes("diagnostic.messageClass === 'model' && modelIndex + 1 < cillaModelCandidates.length"), 'Cilla model mismatch must try the next discovered compatible model');


assert.ok(server.includes("process.env.CILLA_TTS_MODEL || 'cilla-lite-v2'"), 'Cilla Lite v2 must be the quality-first TTS default');
const reader = await readFile(new URL('../client/parts/v1495/part-062.txt', import.meta.url), 'utf8');
const richRenderer = await readFile(new URL('../client/parts/v1495/part-060.txt', import.meta.url), 'utf8');
assert.ok(richRenderer.includes('el.dataset.src=raw'), 'test fixture must retain the original Markdown source used by the rich renderer');
assert.ok(reader.includes('function speechText(msg)'), 'reader must extract speech from the rendered message rather than the stored Markdown source');
assert.ok(reader.includes('const t=speechText(msg);'), 'read-aloud action must use the visible rendered-text extractor');
assert.ok(reader.includes('function splitSpeechText(value,limit=4500)'), 'long responses must be split below the server TTS character limit');
assert.ok(reader.includes('for(let i=0;i<chunks.length;i++)'), 'speech chunks must be requested and played sequentially');
assert.ok(reader.includes('body:JSON.stringify({text:chunks[i],stream:false})'), 'each TTS request must contain only one bounded speech chunk');
assert.ok(reader.includes('await playWithBuffer(decoded)'), 'decoded audio chunks must finish playing before the next chunk starts');
assert.ok(reader.includes('await playWithAudioElement(audioData,mimeType)'), 'fallback audio-element playback must also be sequential');
assert.ok(reader.includes('ttsPlaybackResolve'), 'cancelling playback must settle the active chunk promise');
assert.ok(reader.includes('if(t.length>30000)'), 'very large messages must be stopped before excessive provider requests');

assert.ok(reader.includes("node.querySelector('.katex-mathml math')"), 'read-aloud must prefer MathML when converting formulas to speech');
assert.ok(reader.includes('function plainMathSpeech(value)'), 'plain inline equations must be spoken with natural operator words');
assert.ok(reader.includes("clone.querySelectorAll('.ob-m')"), 'plain math spans must be normalized before they are sent to TTS');
const readerSpeak = reader.slice(reader.indexOf('speak(b,bar,msg){'), reader.indexOf('redo(b,bar,msg)'));
assert.ok(!readerSpeak.includes('const t=text(msg);'), 'read-aloud must not send the raw Markdown source to TTS');
assert.ok(server.includes('normalizeTtsProviderOrder(process.env.TTS_PROVIDER_ORDER)'), 'Render TTS_PROVIDER_ORDER must drive the runtime priority');
assert.ok(server.includes('for (const providerName of providerOrder)'), 'TTS providers must be attempted in normalized configured order');
assert.ok(server.includes('TTS_PROVIDER_HANDLERS[providerName]'), 'all configured provider names must resolve to actual provider handlers');
assert.deepEqual(normalizeTtsProviderOrder(''), ['gemini', 'cilla', 'farsihoosh', 'elevenlabs'], 'default provider priority must remain Gemini -> Cilla -> FarsiHoosh -> ElevenLabs');
assert.ok(server.includes(": 'cilla-lite-v2'"), 'invalid Cilla model configuration must still fall back to Lite v2');

console.log('ORBIT X TTS fallback checks passed: minute/day cooldowns, no Gemini 429 retries, Cilla fallback diagnostics, credential and user-text redaction.');
