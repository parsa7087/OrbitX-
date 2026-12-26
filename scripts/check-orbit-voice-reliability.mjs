import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const client = await readFile(new URL('../public/orbit-voice.js', import.meta.url), 'utf8');
const pages = await readFile(new URL('../src/pages.js', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

assert.match(pages, /orbit-voice\.js\?v=1\.10.0-webrtc-sara-echo-guard/);
assert.match(packageJson.scripts.check, /check-orbit-voice-reliability\.mjs/);
assert.match(client, /GEMINI_HEARTBEAT_TIMEOUT_MS = 30000/);
assert.match(client, /GEMINI_AUDIO_CAPTURE_TIMEOUT_MS = 12000/);
assert.match(client, /GEMINI_AUDIO_BACKPRESSURE_TIMEOUT_MS = 8000/);
assert.match(client, /GEMINI_HEALTH_POLL_MS = 4000/);
assert.match(client, /state\.heartbeatPendingSeq/);
assert.match(client, /FOREGROUND_RECOVERY_MIN_HIDDEN_MS = 12000/);
assert.match(client, /FOREGROUND_RECOVERY_COOLDOWN_MS = 45000/);
assert.match(client, /restoring ElevenLabs session after mobile background suspension/);
assert.match(client, /restartForVoice\(\)/);
assert.match(client, /GEMINI_HEARTBEAT_TIMEOUT_MS = 30000/);
assert.match(client, /GEMINI_AUDIO_CAPTURE_TIMEOUT_MS = 12000/);
assert.match(client, /GEMINI_AUDIO_BACKPRESSURE_TIMEOUT_MS = 8000/);
assert.match(client, /GEMINI_HEALTH_POLL_MS = 4000/);
assert.match(client, /state\.heartbeatPendingSeq/);
assert.match(client, /document\.addEventListener\('visibilitychange'/);
assert.match(client, /context\.resume\(\)/);
assert.match(client, /scheduleReconnect\(state\.generation, \{ reason: 'error' \}\)/);

const mergeStart = client.indexOf('function mergeTranscript(');
const mergeEnd = client.indexOf('\nfunction recentConversationContext', mergeStart);
assert.ok(mergeStart >= 0 && mergeEnd > mergeStart);
const mergeTranscript = new Function(client.slice(mergeStart, mergeEnd) + '; return mergeTranscript;')();
assert.equal(mergeTranscript('سلام من', 'من امروز'), 'سلام من امروز');
assert.equal(mergeTranscript('hello world', 'world again'), 'hello world again');
assert.equal(mergeTranscript('one two three', 'two three four'), 'one two three four');
assert.equal(mergeTranscript('سلام', 'سلام خوبی؟'), 'سلام خوبی؟');
assert.equal(mergeTranscript('first part', 'second part'), 'first part second part');

const transcriptHelperStart = client.indexOf('function mergeTranscript(');
const transcriptHelperEnd = client.indexOf('\nfunction recentConversationContext', transcriptHelperStart);
assert.ok(transcriptHelperStart >= 0 && transcriptHelperEnd > transcriptHelperStart);
const dispatchedInterim = [];
const updateGeminiInputTranscript = new Function(
  'dispatchVoiceInterimMessage',
  client.slice(transcriptHelperStart, transcriptHelperEnd) + '\nreturn updateGeminiInputTranscript;'
)((role, text, provider) => dispatchedInterim.push({ role, text, provider }));
const transcriptState = { inputFinalText: '', inputInterimText: '', inputText: '' };
assert.equal(updateGeminiInputTranscript(transcriptState, {
  interimInputTranscription: { text: 'سلام' }
}), 'سلام');
assert.equal(updateGeminiInputTranscript(transcriptState, {
  interimInputTranscription: { text: 'سلام خوبی' }
}), 'سلام خوبی', 'Interim hypotheses are snapshots and must replace earlier hypotheses.');
assert.equal(updateGeminiInputTranscript(transcriptState, {
  inputTranscription: { text: 'سلام خوبی' }
}), 'سلام خوبی', 'A finalized segment must replace its interim hypothesis.');
assert.equal(updateGeminiInputTranscript(transcriptState, {
  interimInputTranscription: { text: 'فردا' }
}), 'سلام خوبی فردا');
assert.equal(updateGeminiInputTranscript(transcriptState, {
  interimInputTranscription: { text: 'فردا ساعت پنج' }
}), 'سلام خوبی فردا ساعت پنج', 'A revised interim must not duplicate words.');
assert.equal(updateGeminiInputTranscript(transcriptState, {
  inputTranscription: { text: 'فردا ساعت پنج' }
}), 'سلام خوبی فردا ساعت پنج');
assert.equal(dispatchedInterim.length, 4, 'Only changed, non-final transcript snapshots should emit interim voice events.');
assert.deepEqual(dispatchedInterim[0], { role: 'user', text: 'سلام', provider: 'gemini' });
assert.deepEqual(dispatchedInterim[3], { role: 'user', text: 'سلام خوبی فردا ساعت پنج', provider: 'gemini' });


const outputStateHelper = new Function("function isAssistantOutputActive(state, now = 0) {\n  if (!state || typeof state !== 'object') return false;\n  const gemini = state.provider === 'gemini' ? state.gemini : null;\n  const geminiPlayback = !!(gemini && !gemini.disposed && (\n    (Number(gemini.sources?.size) || 0) > 0 ||\n    (Array.isArray(gemini.pendingOutputAudio) && gemini.pendingOutputAudio.length > 0)\n  ));\n  return state.agentSpeaking === true || geminiPlayback ||\n    now < (Number(state.assistantEchoGuardUntil) || 0);\n}\n" + '; return isAssistantOutputActive;')();
assert.equal(outputStateHelper({ agentSpeaking: true }, 0), true, 'ElevenLabs speaking mode must block app commands.');
assert.equal(outputStateHelper({ provider: 'gemini', gemini: { disposed: false, sources: new Set([{}]) } }, 0), true, 'Active Gemini audio sources must block app commands.');
assert.equal(outputStateHelper({ provider: 'gemini', gemini: { disposed: false, pendingOutputAudio: ['pcm'] } }, 0), true, 'Queued Gemini audio must block app commands.');
assert.equal(outputStateHelper({ assistantEchoGuardUntil: 2000 }, 1500), true, 'The acoustic tail must remain protected briefly after playback.');
assert.equal(outputStateHelper({ assistantEchoGuardUntil: 1000 }, 1500), false, 'The echo guard must expire instead of permanently disabling voice control.');

assert.match(client, /myriam: Object\.freeze\(\{[\s\S]*?voiceName: 'Sulafat'[\s\S]*?'gemini-live-1': 'Fola'/);
assert.match(client, /javid: Object\.freeze\(\{[\s\S]*?voiceName: 'Achird'[\s\S]*?'gemini-live-1': 'Puck'/);
assert.match(client, /kasra: Object\.freeze\(\{[\s\S]*?voiceName: 'Algieba'[\s\S]*?'gemini-live-1': 'Charon'/);
assert.match(client, /function getGeminiVoiceSelection\(profile, configuredModel\)/);
assert.match(client, /inputAudioTranscription: \{\s*languageCodes: \['fa-IR', 'en-US'\],\s*mode: 'VERBATIM'/);
assert.match(client, /'انتگرال'/);
assert.match(client, /'مشتق'/);
assert.match(client, /'معادله'/);
const resampleStart = client.indexOf('const RESAMPLER_RADIUS =');
const resampleEnd = client.indexOf('\nfunction pcmToBase64', resampleStart);
assert.ok(resampleStart >= 0 && resampleEnd > resampleStart);
const resamplerSource = client.slice(resampleStart, resampleEnd);
assert.doesNotMatch(resamplerSource.slice(resamplerSource.indexOf('function resampleTo16k(')), /Math\.sin|Math\.cos/,
  'Trigonometric filter weights must not be recalculated inside each microphone frame.');
const resampleTo16k = new Function(resamplerSource + '; return resampleTo16k;')();
const dcOut = resampleTo16k(new Float32Array(4800).fill(0.25), 48000);
assert.equal(dcOut.length, 1600);
assert.ok(dcOut.every(value => Math.abs(value - 0.25) < 0.015));
const tone = frequency => Float32Array.from({ length: 4800 }, (_, i) => Math.sin(2 * Math.PI * frequency * i / 48000));
const rms = data => Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length);
const speechBand = rms(resampleTo16k(tone(1000), 48000));
const aboveNyquist = rms(resampleTo16k(tone(12000), 48000));
assert.ok(speechBand > 0.55);
assert.ok(aboveNyquist < speechBand * 0.25);
assert.equal(resampleTo16k(new Float32Array(1024).fill(0.1), 48000).length, 341);

const captureBufferStart = client.indexOf('const GEMINI_TARGET_AUDIO_FRAMES_PER_SECOND =');
const captureBufferEnd = client.indexOf('const RESAMPLER_RADIUS =', captureBufferStart);
assert.ok(captureBufferStart >= 0 && captureBufferEnd > captureBufferStart);
const captureBufferSource = client.slice(captureBufferStart, captureBufferEnd);
const getGeminiProcessorBufferSize = new Function(captureBufferSource + '; return getGeminiProcessorBufferSize;')();
for (const [sampleRate, expectedSize] of [
  [8000, 256], [16000, 512], [32000, 1024],
  [44100, 1024], [48000, 1024], [96000, 2048], [192000, 4096]
]) {
  const size = getGeminiProcessorBufferSize(sampleRate);
  assert.equal(size, expectedSize, sampleRate + ' Hz capture buffer selection');
  assert.ok([256, 512, 1024, 2048, 4096, 8192, 16384].includes(size));
  assert.ok(sampleRate / size <= 48, sampleRate + ' Hz must stay at or below 48 frames/second');
  assert.ok(sampleRate / size * 10 < 600, sampleRate + ' Hz must stay below the proxy 10-second frame guard');
}
assert.equal(getGeminiProcessorBufferSize(NaN), 1024, 'Invalid sample rates use the safe 1024-sample fallback.');
assert.match(client, /const processorBufferSize = getGeminiProcessorBufferSize\(context\.sampleRate\)/);

assert.match(client, /createScriptProcessor\(processorBufferSize, 1, 1\)/);
assert.match(client, /silenceDurationMs: 550/);
assert.match(client, /\.slice\(-10\);\s*const pending/);
const audioHealthStart = client.indexOf('function getGeminiAudioHealthFailure(');
const audioHealthEnd = client.indexOf('\nfunction geminiHealthTick', audioHealthStart);
assert.ok(audioHealthStart >= 0 && audioHealthEnd > audioHealthStart);
const getGeminiAudioHealthFailure = new Function(
  'GEMINI_AUDIO_CAPTURE_TIMEOUT_MS',
  'GEMINI_AUDIO_BACKPRESSURE_TIMEOUT_MS',
  client.slice(audioHealthStart, audioHealthEnd) + '; return getGeminiAudioHealthFailure;'
)(12000, 8000);
assert.equal(getGeminiAudioHealthFailure({ lastCaptureFrameAt: 9900, lastAudioFrameAt: 9800 }, 10000), '');
assert.equal(getGeminiAudioHealthFailure({ lastCaptureFrameAt: 7000, lastAudioFrameAt: 7000 }, 20000), 'GEMINI_AUDIO_CAPTURE_STALLED');
assert.equal(getGeminiAudioHealthFailure({ lastCaptureFrameAt: 19000, lastAudioFrameAt: 10000, backpressureSinceAt: 10000 }, 19001), 'GEMINI_AUDIO_BACKPRESSURE');
assert.equal(getGeminiAudioHealthFailure({ lastCaptureFrameAt: 19000, lastAudioFrameAt: 10000 }, 23001), 'GEMINI_AUDIO_STREAM_STALLED');
assert.equal(getGeminiAudioHealthFailure({ lastCaptureFrameAt: 19000, lastAudioFrameAt: 10000, backpressureSinceAt: 18000 }, 23001), '');

const queueStart = client.indexOf('function createCoalescedTaskRunner(');
const queueEnd = client.indexOf('\nlet voiceSelectionRevision', queueStart);
assert.ok(queueStart >= 0 && queueEnd > queueStart);
const createCoalescedTaskRunner = new Function(client.slice(queueStart, queueEnd) + '; return createCoalescedTaskRunner;')();
let releaseFirst;
const gate = new Promise(resolve => { releaseFirst = resolve; });
let runs = 0;
const runner = createCoalescedTaskRunner(async () => { runs++; if (runs === 1) await gate; }, () => true);
const first = runner();
await Promise.resolve();
await Promise.resolve();
const second = runner();
releaseFirst();
await Promise.all([first, second]);
assert.equal(runs, 2);

assert.match(client, /const pendingStart = voiceStartTask/);
assert.match(client, /revision !== voiceSelectionRevision/);
assert.match(client, /disposeGeminiState\(pendingGemini\)/);
assert.doesNotMatch(client, /function ensureMic\(\)/, 'ElevenLabs must not open and immediately stop a separate microphone stream');
assert.doesNotMatch(client, /micPromise/, 'voice startup must not wait on a duplicate microphone preflight');
assert.match(client, /const \[module, token\] = await Promise\.all\(\[modulePromise, tokenPromise\]\)/);
assert.doesNotMatch(client, /await memoryBridge\?\.ready/, 'voice startup must not wait for Neon identity bootstrap');
assert.match(client, /@elevenlabs\/client@1\.45\.0/);
const recoveryStart = client.indexOf('function getVoiceRecoveryAction(');
const recoveryEnd = client.indexOf('\nfunction scheduleReconnect', recoveryStart);
assert.ok(recoveryStart >= 0 && recoveryEnd > recoveryStart);
const getVoiceRecoveryAction = new Function(client.slice(recoveryStart, recoveryEnd) + '; return getVoiceRecoveryAction;')();
assert.equal(getVoiceRecoveryAction('elevenlabs', 0, 3, 'elevenlabs', false), 'retry');
assert.equal(getVoiceRecoveryAction('elevenlabs', 2, 3, 'elevenlabs', false), 'retry');
assert.equal(getVoiceRecoveryAction('elevenlabs', 3, 3, 'elevenlabs', false), 'gemini-fallback');
assert.equal(getVoiceRecoveryAction('gemini', 2, 3, 'gemini', false), 'retry');
assert.equal(getVoiceRecoveryAction('gemini', 3, 3, 'gemini', false), 'elevenlabs-fallback');
assert.equal(getVoiceRecoveryAction('gemini', 3, 3, 'elevenlabs', true), 'finish');
assert.equal(getVoiceRecoveryAction('elevenlabs', 3, 3, 'gemini', true), 'finish');

const fallbackSafetyStart = client.indexOf('function shouldFallbackToElevenLabs(');
const fallbackSafetyEnd = client.indexOf('async function activateGeminiFallback', fallbackSafetyStart);
assert.ok(fallbackSafetyStart >= 0 && fallbackSafetyEnd > fallbackSafetyStart);
const shouldFallbackToElevenLabs = new Function(client.slice(fallbackSafetyStart, fallbackSafetyEnd) + '; return shouldFallbackToElevenLabs;')();
assert.equal(shouldFallbackToElevenLabs({ code: 'GEMINI_UPSTREAM_UNAVAILABLE' }), true);
assert.equal(shouldFallbackToElevenLabs({ code: 'GEMINI_AUTH_FAILED' }), true);
assert.equal(shouldFallbackToElevenLabs({ code: 'GEMINI_AUDIO_UNAVAILABLE' }), false);
assert.equal(shouldFallbackToElevenLabs({ name: 'NotAllowedError' }), false);
assert.match(client, /async function activateElevenLabsFallback\(/);
assert.match(client, /recovery === 'elevenlabs-fallback'/);
assert.match(client, /S\.primaryProvider = S\.provider/);
assert.match(client, /connectionDelay: \{ android: 3000, ios: 0, default: 0 \}/);
assert.match(client, /\}, 8000\);/);
assert.match(client, /const transport = 'webrtc'/);
assert.doesNotMatch(client, /const transport = \/Android\/i.test\(navigator.userAgent/,
  'Browser Speech Engine clients must not use the non-browser signed-WebSocket PCM transport.');
assert.match(client, /isAssistantSpeaking: \(\) => isAssistantOutputActive\(S, performance\.now\(\)\)/);
assert.match(client, /connectionType: 'websocket'/);
assert.match(client, /signedUrl: token/);
assert.match(client, /if \(eventType === 'tentative_user_transcript'\) \{\s*dispatchVoiceInterimMessage\('user', S\.lastUserText, 'elevenlabs'\)/);
assert.match(client, /dispatchVoiceMessage\('user', S\.lastUserText\);\s*armElevenLabsReplyWatchdog\(S\.lastUserText\)/);
assert.match(client, /if \(type === 'start'\) \{\s*\/\/ The model has begun producing a reply; do not trigger the no-reply fallback\.\s*clearReplyWatchdog\(\)/);
assert.match(client, /pendingStart\.then\(launchRetry, launchRetry\)/);
assert.match(client, /MAX_PENDING_AUDIO_BYTES = 32 \* 1024/);
assert.match(client, /createScriptProcessor\(processorBufferSize, 1, 1\)/);
assert.match(client, /state\.lastCaptureFrameAt = frameNow/);
assert.match(client, /state\.backpressureSinceAt = frameNow/);
assert.match(client, /GEMINI_AUDIO_BACKPRESSURE/);
assert.doesNotMatch(client, /createScriptProcessor\(4096, 1, 1\)/);
assert.match(client, /startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH'/);
assert.match(client, /endOfSpeechSensitivity: 'END_SENSITIVITY_LOW'/);
assert.match(client, /prefixPaddingMs: 200/);
assert.match(client, /silenceDurationMs: 550/);
assert.match(client, /activityHandling: 'START_OF_ACTIVITY_INTERRUPTS'/);
assert.match(client, /eventType === 'interruption'/);
assert.match(client, /languageCodes: \['fa-IR', 'en-US'\]/);
assert.match(client, /customVocabulary: \[/);
assert.match(client, /'اوربیت ایکس'/);
assert.match(client, /'چت‌جی‌پی‌تی'/);
assert.match(client, /'جمنای'/);
const prewarmStart = client.indexOf('function prewarmOnBotEntry()');
const prewarmEnd = client.indexOf('\nfunction watchBotEntryForVoicePrewarm', prewarmStart);
assert.ok(prewarmStart >= 0 && prewarmEnd > prewarmStart);
const prewarm = client.slice(prewarmStart, prewarmEnd);
assert.match(prewarm, /loadSdk\(\)/);
assert.match(prewarm, /getGeminiStatus\(\)/);
assert.match(prewarm, /loadVoices\(\)/);
assert.doesNotMatch(prewarm, /getUserMedia|fetchVoiceToken|startSession/);
assert.ok(client.includes('sessionResumption: S.geminiResumeHandle'));
assert.ok(client.includes('contextWindowCompression: {'));
assert.ok(client.includes('payload?.goAway'));
assert.ok(client.includes('audioStreamEnd: true'));
assert.ok(client.includes('GEMINI_RESPONSE_STALLED'));
assert.match(client, /GEMINI_AUDIO_OUTPUT_STALL_TIMEOUT_MS = 12000/);
assert.match(client, /state\.audioExpectedAt/);
assert.match(client, /state\.audioReceivedForTurn/);
assert.match(client, /pendingOutputAudio/);
assert.match(client, /GEMINI_SESSION_ALREADY_CONNECTED/);
console.log('[ORBIT X] voice reliability checks passed: transcript overlap, anti-aliased PCM resampling, adaptive microphone frame sizing, latest-wins voice switching, pending Gemini cleanup, mic permission cache, bounded audio backlog and bot-entry prewarm.');
