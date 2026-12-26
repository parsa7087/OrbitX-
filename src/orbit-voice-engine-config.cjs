'use strict';

const ORBIT_VOICE_ASR_KEYWORDS = Object.freeze([
  'ORBIT X', 'OrbitX', 'اوربیت ایکس',
  'ChatGPT', 'چت‌جی‌پی‌تی', 'چت جی پی تی',
  'Gemini', 'Google Gemini', 'جمنای', 'گوگل جمنای',
  'ElevenLabs', 'ایلیون‌لبز',
  'Groq', 'گروک', 'GitHub', 'گیت‌هاب',
  'Render', 'Neon'
]);

const ORBIT_VOICE_REQUIRED_CLIENT_EVENTS = Object.freeze([
  'audio',
  'interruption',
  'agent_response',
  'user_transcript',
  'agent_chat_response_part',
  'tentative_user_transcript'
]);

function asRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function uniqueTerms(...groups) {
  const values = [];
  const seen = new Set();
  for (const group of groups) {
    if (!Array.isArray(group)) continue;
    for (const raw of group) {
      if (typeof raw !== 'string') continue;
      const value = raw.trim().replace(/\s+/gu, ' ');
      if (!value) continue;
      const key = value.normalize('NFKC').toLocaleLowerCase().replace(/[\s\u200c]+/gu, '');
      if (seen.has(key)) continue;
      seen.add(key);
      values.push(value);
    }
  }
  return values;
}

function buildOrbitVoiceSpeechEngineConfig(baseConfig, currentConfig = baseConfig) {
  const base = asRecord(baseConfig);
  const current = asRecord(currentConfig);

  const baseAsr = asRecord(base.asr);
  const currentAsr = asRecord(current.asr);
  const asr = { ...currentAsr, ...baseAsr };
  // Speech Engine's documented realtime ASR configuration exposes high quality,
  // the ElevenLabs provider, PCM 16 kHz input and vocabulary hints.
  asr.quality = 'high';
  asr.provider = String(baseAsr.provider || currentAsr.provider || 'elevenlabs');
  asr.user_input_audio_format = String(
    baseAsr.user_input_audio_format || currentAsr.user_input_audio_format || 'pcm_16000'
  );
  asr.keywords = uniqueTerms(currentAsr.keywords, baseAsr.keywords, ORBIT_VOICE_ASR_KEYWORDS);

  const baseVad = asRecord(base.vad);
  const currentVad = asRecord(current.vad);
  const vad = {
    ...currentVad,
    ...baseVad,
    // Required so the caller can interrupt the assistant while it is speaking.
    background_voice_detection: true
  };

  const baseConversation = asRecord(base.conversation);
  const currentConversation = asRecord(current.conversation);
  const existingEvents = [
    ...(Array.isArray(currentConversation.client_events) ? currentConversation.client_events : []),
    ...(Array.isArray(baseConversation.client_events) ? baseConversation.client_events : [])
  ];
  const conversation = {
    ...currentConversation,
    ...baseConversation,
    // ElevenLabs Speech Engine defaults to 600s and documents 7200s as its maximum.
    // Keep sessions continuous for long live conversations without changing provider call quotas.
    max_duration_seconds: 7200,
    client_events: [...new Set([...existingEvents, ...ORBIT_VOICE_REQUIRED_CLIENT_EVENTS])]
  };

  const baseTurn = asRecord(base.turn);
  const currentTurn = asRecord(current.turn);
  const turn = { ...currentTurn, ...baseTurn, turn_eagerness: 'eager' };
  const result = { asr, vad, conversation, turn };
  return result;
}

function matchesExpected(actual, expected) {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) return false;
    return expected.every(item => actual.some(candidate => matchesExpected(candidate, item)));
  }
  if (expected && typeof expected === 'object') {
    if (!actual || typeof actual !== 'object' || Array.isArray(actual)) return false;
    return Object.keys(expected).every(key => matchesExpected(actual[key], expected[key]));
  }
  return Object.is(actual, expected);
}

function buildOrbitVoiceSpeechEnginePatch(baseConfig, currentConfig) {
  const expected = buildOrbitVoiceSpeechEngineConfig(baseConfig, currentConfig);
  const current = asRecord(currentConfig);
  const patch = {};
  for (const key of ['asr', 'turn', 'vad', 'conversation']) {
    if (expected[key] && !matchesExpected(current[key], expected[key])) {
      patch[key] = expected[key];
    }
  }
  return patch;
}

function orbitVoiceSpeechEngineConfigMatches(actualConfig, expectedConfig) {
  const actual = asRecord(actualConfig);
  const expected = asRecord(expectedConfig);
  return ['asr', 'turn', 'vad', 'conversation']
    .every(key => !expected[key] || matchesExpected(actual[key], expected[key]));
}

module.exports = {
  ORBIT_VOICE_ASR_KEYWORDS,
  ORBIT_VOICE_REQUIRED_CLIENT_EVENTS,
  buildOrbitVoiceSpeechEngineConfig,
  buildOrbitVoiceSpeechEnginePatch,
  orbitVoiceSpeechEngineConfigMatches
};
