import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  buildGenerationInput,
  discoverGenerationDependency,
  extractCompletedQueueOutput,
  extractGenerationStatusText,
  inspectSpaceInitialization,
  resolveInitializedDitModel,
  readAceStepStartupStatus,
  readAceMusicFlashApiInfo,
  readAceMusicZeroGpuQuota,
  generateAceStepMusic,
  generateAceMusicFlash
} from '../src/music-generation.js';

const config = {
  components: [
    { id: 16, type: 'dropdown', props: { label: 'models', value: 'acestep-v15-xl-turbo', choices: [['ACE-Step XL Turbo', 'acestep-v15-xl-turbo'], ['ACE-Step Turbo', 'acestep-v15-turbo']] } },
    { id: 14, type: 'radio', props: { label: 'Generation Mode', value: 'simple', choices: [['Simple', 'simple'], ['Custom', 'custom'], ['Cover', 'cover'], ['Repaint', 'repaint']] } },
    { id: 1, type: 'textbox', props: { label: 'Prompt', value: '' } },
    { id: 2, type: 'textbox', props: { label: 'Lyrics', value: '' } },
    { id: 3, type: 'checkbox', props: { label: 'Instrumental', value: false } },
    { id: 4, type: 'number', props: { label: 'Audio Duration (seconds)', value: -1 } },
    { id: 5, type: 'number', props: { label: 'Batch size', value: 2 } },
    { id: 6, type: 'dropdown', props: { label: 'Audio Format', value: 'mp3', choices: ['mp3', 'flac'] } },
    { id: 7, type: 'dropdown', props: { label: 'Task Type', value: 'text2music', choices: ['text2music'] } },
    { id: 8, type: 'checkbox', props: { label: 'Think', value: true } },
    { id: 11, type: 'checkbox', props: { label: 'CoT Metas (Chain-of-Thought Metadata)', value: true } },
    { id: 12, type: 'checkbox', props: { label: 'CaptionRewrite', value: true } },
    { id: 13, type: 'checkbox', props: { label: 'CoT Language Detection', value: true } },
    { id: 10, type: 'textbox', props: { label: 'Generation Status', value: '' } },
    { id: 18, type: 'textbox', props: { label: 'Status', value: '✅ Model initialized successfully on cuda\n✅ DiT model 2: acestep-v15-turbo' } },
    { id: 9, type: 'audio', props: { label: 'Generated Audio' } }
  ],
  dependencies: [
    { id: 17, api_name: '/generation_wrapper', inputs: [16, 14, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13], outputs: [10, 9], queue: true }
  ]
};
const info = {
  named_endpoints: {
    '/generation_wrapper': {
      parameters: [
        { parameter_name: 'selected_model' },
        { parameter_name: 'generation_mode' },
        { parameter_name: 'caption' },
        { parameter_name: 'lyrics' },
        { parameter_name: 'instrumental' },
        { parameter_name: 'audio_duration' },
        { parameter_name: 'batch_size_input' },
        { parameter_name: 'audio_format' },
        { parameter_name: 'task_type' },
        { parameter_name: 'think_checkbox' },
        { parameter_name: 'use_cot_metas' },
        { parameter_name: 'use_cot_caption' },
        { parameter_name: 'use_cot_language' }
      ]
    }
  }
};
const candidate = discoverGenerationDependency(config, info);
assert.equal(candidate.dep.id, 17);
assert.equal(candidate.audioOutput, true);
assert.deepEqual(candidate.audioOutputIndices, [1]);
assert.deepEqual(candidate.statusOutputIndices, [0]);
assert.equal(
  extractGenerationStatusText(['ACE-Step error: model not loaded', null], candidate.statusOutputIndices),
  'ACE-Step error: model not loaded'
);
const input = buildGenerationInput(config, candidate, 'A calm Persian pop song', { instrumental: true });
assert.deepEqual(input, ['acestep-v15-turbo', 'custom', 'A calm Persian pop song', '', true, 30, 1, 'mp3', 'text2music', false, false, false, false]);
assert.deepEqual(input.slice(9), [false, false, false, false], 'all 5Hz LM-dependent options must be disabled');

// Parameter names must disable LM paths even when labels are translated and
// component types are not reported as "checkbox" by Gradio.
const relabeledConfig = {
  ...config,
  components: config.components.map(component =>
    [8, 11, 12, 13].includes(component.id)
      ? { ...component, type: 'switch', props: { ...component.props, label: 'Advanced option' } }
      : component
  )
};
const relabeledInput = buildGenerationInput(
  relabeledConfig,
  discoverGenerationDependency(relabeledConfig, info),
  'A calm Persian pop song',
  { instrumental: true }
);
assert.deepEqual(relabeledInput.slice(9), [false, false, false, false]);

const batchConfig = {
  ...config,
  components: [
    ...config.components,
    { id: 15, type: 'checkbox', props: { label: 'ParallelThinking', value: true } }
  ],
  dependencies: [{
    ...config.dependencies[0],
    inputs: [...config.dependencies[0].inputs, 15]
  }]
};
const batchInfo = {
  named_endpoints: {
    '/generation_wrapper': {
      parameters: [
        ...info.named_endpoints['/generation_wrapper'].parameters,
        { parameter_name: 'allow_lm_batch' }
      ]
    }
  }
};
const batchCandidate = discoverGenerationDependency(batchConfig, batchInfo);
assert.deepEqual(
  buildGenerationInput(batchConfig, batchCandidate, 'A calm Persian pop song', { instrumental: true }).slice(9),
  [false, false, false, false, false],
  'Think, CoT options, CaptionRewrite and ParallelThinking must all be disabled'
);
assert.equal(batchCandidate.inputComponents.length, batchCandidate.dep.inputs.length);


// ACE-Step v1.5 real wrapper signature: hidden CoT switches default true.
// /info deliberately omits trailing State parameters (50 vs 54) to reproduce
// the production mapping bug that discarded all parameter names.
const officialInputs = Array.from({ length: 54 }, (_, index) => ({
  id: 1000 + index,
  type: 'textbox',
  props: { label: 'Input ' + index, value: '' }
}));
const setOfficialInput = (index, type, props) => {
  officialInputs[index] = { id: 1000 + index, type, props };
};
setOfficialInput(0, 'dropdown', { label: 'models', value: 'acestep-v15-xl-turbo', choices: ['acestep-v15-xl-turbo', 'acestep-v15-turbo'] });
setOfficialInput(1, 'radio', { label: '', value: 'simple', choices: [['Simple', 'simple'], ['Custom', 'custom'], ['Cover', 'cover'], ['Repaint', 'repaint']] });
setOfficialInput(2, 'textbox', { label: 'Song Description', elem_id: 'simple_query_input', value: '' });
setOfficialInput(3, 'dropdown', { label: 'Simple Vocal Language', value: 'unknown', choices: ['unknown'] });
setOfficialInput(4, 'textbox', { label: 'Prompt', value: '' });
setOfficialInput(5, 'textbox', { label: 'Lyrics', value: '' });
setOfficialInput(15, 'number', { label: 'Audio Duration', value: -1 });
setOfficialInput(16, 'number', { label: 'Batch Size', value: 2 });
setOfficialInput(23, 'dropdown', { label: 'Task Type', value: 'text2music', choices: ['text2music'] });
setOfficialInput(30, 'dropdown', { label: 'Audio Format', value: 'mp3', choices: ['mp3'] });
setOfficialInput(32, 'checkbox', { label: 'Thinking', value: true });
setOfficialInput(37, 'checkbox', { value: true });
setOfficialInput(38, 'checkbox', { value: true });
setOfficialInput(39, 'checkbox', { value: true });
setOfficialInput(40, 'state', { value: true });
setOfficialInput(41, 'checkbox', { value: true });
setOfficialInput(42, 'checkbox', { value: true });
setOfficialInput(43, 'checkbox', { value: true });
setOfficialInput(44, 'checkbox', { value: true });
setOfficialInput(49, 'checkbox', { value: true });
const officialParameterNames = Array.from({ length: 50 }, (_, index) => 'arg_' + index);
Object.assign(officialParameterNames, {
  0: 'selected_model',
  1: 'generation_mode',
  2: 'simple_query_input',
  3: 'simple_vocal_language',
  4: 'captions',
  5: 'lyrics',
  15: 'audio_duration',
  16: 'batch_size_input',
  23: 'task_type',
  30: 'audio_format',
  32: 'think_checkbox',
  37: 'use_cot_metas',
  38: 'use_cot_caption',
  39: 'use_cot_language',
  40: 'is_format_caption_state',
  41: 'constrained_decoding_debug',
  42: 'allow_lm_batch',
  43: 'auto_score',
  44: 'auto_lrc',
  49: 'autogen_checkbox'
});
const officialConfig = {
  components: [
    ...officialInputs,
    { id: 2000, type: 'textbox', props: { label: 'Generation Status', value: '' } },
    { id: 2001, type: 'audio', props: { label: 'Generated Audio' } }
  ],
  dependencies: [{
    id: 88,
    api_name: '/generation_wrapper',
    inputs: officialInputs.map(component => component.id),
    outputs: [2000, 2001],
    queue: true
  }]
};
const officialInfo = {
  named_endpoints: {
    '/generation_wrapper': {
      parameters: officialParameterNames.map(parameter_name => ({ parameter_name }))
    }
  }
};
const officialCandidate = discoverGenerationDependency(officialConfig, officialInfo);
assert.equal(officialCandidate.dep.id, 88);
assert.equal(officialCandidate.hasGenerationMode, true);
assert.equal(officialCandidate.inputComponents.length, 54);
assert.equal(officialCandidate.endpointInfo.parameters.length, 50, 'fixture must reproduce Gradio metadata/input-count mismatch');
const officialData = buildGenerationInput(officialConfig, officialCandidate, 'A calm Persian pop song', { instrumental: true });
assert.equal(officialData[0], 'acestep-v15-turbo', 'the known smaller, secondary handler must be selected when available');
assert.equal(officialData[1], 'custom', 'generation_wrapper must never enter Simple mode');
assert.equal(officialData[2], '', 'simple_query_input must not receive the prompt text');
assert.equal(officialData[4], 'A calm Persian pop song', 'the prompt must populate captions, not the Simple query');
for (const index of [32, 37, 38, 39, 40, 41, 42, 43, 44, 49]) {
  assert.equal(officialData[index], false, 'ACE-Step input ' + index + ' must be false');
}
assert.equal(
  [32, 37, 38, 39, 42].every(index => officialData[index] === false),
  true,
  'all active 5Hz LM controls must be disabled even when /info metadata is shorter'
);
assert.equal(
  extractGenerationStatusText([
    null,
    "❌ Model not fully initialized. Missing components: ['model', 'vae', 'text_tokenizer', 'text_encoder']"
  ], []),
  "❌ Model not fully initialized. Missing components: ['model', 'vae', 'text_tokenizer', 'text_encoder']",
  'model readiness failures must be found even if the Space renames its Status output'
);


const readyState = inspectSpaceInitialization(config);
assert.equal(readyState.known, true);
assert.equal(readyState.primaryReady, true);
assert.deepEqual(readyState.readyModels, ['acestep-v15-xl-turbo', 'acestep-v15-turbo']);
assert.equal(resolveInitializedDitModel(config, readyState), 'acestep-v15-turbo',
  'choose Turbo when both upstream handlers are ready');

const primaryOnlyConfig = {
  ...config,
  components: config.components.map(component =>
    component.id === 18
      ? { ...component, props: { ...component.props, value: '✅ Model initialized successfully on cuda\n⚠️ DiT model 2 failed: model download failed' } }
      : component
  )
};
assert.equal(resolveInitializedDitModel(primaryOnlyConfig), 'acestep-v15-xl-turbo',
  'use the primary model only when its initialization is confirmed');

const secondaryOnlyConfig = {
  ...config,
  components: config.components.map(component =>
    component.id === 18
      ? { ...component, props: { ...component.props, value: '❌ Error initializing model: primary unavailable\n✅ DiT model 2: acestep-v15-turbo' } }
      : component
  )
};
assert.equal(resolveInitializedDitModel(secondaryOnlyConfig), 'acestep-v15-turbo',
  'use the secondary model when only that handler initialized');

const debugUiConfig = {
  ...config,
  components: config.components.map(component =>
    component.id === 18
      ? { ...component, props: { ...component.props, value: '⚠️ DEBUG_UI mode - models not loaded\nUI is functional but generation is disabled' } }
      : component
  )
};
assert.throws(
  () => resolveInitializedDitModel(debugUiConfig),
  error => error.code === 'MUSIC_PROVIDER_DEBUG_UI' && /DEBUG_UI/.test(error.message),
  'do not submit generation requests when DEBUG_UI intentionally skips initialization'
);

const failedInitializationConfig = {
  ...config,
  components: config.components.map(component =>
    component.id === 18
      ? { ...component, props: { ...component.props, value: '❌ Error initializing model: download failed\n⚠️ DiT model 2 failed: shared components unavailable' } }
      : component
  )
};
const repositoryNotFoundConfig = {
  ...config,
  components: config.components.map(component =>
    component.id === 18
      ? {
          ...component,
          props: {
            ...component.props,
            value: '❌ Error initializing model: 401 Client Error. Repository Not Found for url: https://huggingface.co/api/models/ACE-Step/acestep-v15-xl-turbo/revision/main'
          }
        }
      : component
  )
};
assert.throws(
  () => resolveInitializedDitModel(repositoryNotFoundConfig),
  error => error.code === 'MUSIC_PROVIDER_MODEL_REPOSITORY_NOT_FOUND' &&
    error.message.includes('ACE-Music') &&
    error.message.includes('MODEL_REPO_MAPPING'),
  'legacy ACE-Step model owner must be reported as a repository mapping failure'
);
assert.throws(
  () => resolveInitializedDitModel(failedInitializationConfig),
  error => error.code === 'MUSIC_PROVIDER_MODEL_INIT_FAILED',
  'stop before the queue when neither handler initialized'
);

const noStatusConfig = {
  ...config,
  components: config.components.filter(component => component.id !== 18)
};
assert.equal(resolveInitializedDitModel(noStatusConfig), 'acestep-v15-turbo',
  'keep compatibility with Spaces that omit the startup Status component');

assert.deepEqual(
  extractCompletedQueueOutput([{ msg: 'process_completed', success: true, output: { data: ['audio'] } }]),
  ['audio']
);
assert.throws(
  () => discoverGenerationDependency({ components: [], dependencies: [] }, {}),
  error => error.code === 'MUSIC_API_SCHEMA_UNSUPPORTED'
);

let joinPayload = null;
let queueJoinCount = 0;
let activeConfigJson = JSON.stringify(config);
let shouldSimulateModelFailure = false;
const authHeadersSeen = [];
const configJson = JSON.stringify(config);
const infoJson = JSON.stringify(info);
const flashApiInfo = {
  named_endpoints: {
    '/studio_stream': {
      parameters: [
        { parameter_name: 'caption', parameter_type: { type: 'string' }, parameter_has_default: false },
        { parameter_name: 'lyrics', parameter_type: { type: 'string' }, parameter_has_default: true },
        { parameter_name: 'seconds', parameter_type: { type: 'number' }, parameter_has_default: true },
        { parameter_name: 'seed', parameter_type: { type: 'number' }, parameter_has_default: true },
        { parameter_name: 'score', parameter_type: { type: 'boolean' }, parameter_has_default: true },
        { parameter_name: 'cover', parameter_type: { type: 'string' }, parameter_has_default: true },
        { parameter_name: 'run_id', parameter_type: { type: 'string' }, parameter_has_default: true }
      ],
      returns: [{ type: 'object' }]
    },
    '/export_mp4': {
      parameters: [
        { parameter_name: 'audio', parameter_type: { type: 'string' }, parameter_has_default: false },
        { parameter_name: 'title', parameter_type: { type: 'string' }, parameter_has_default: true }
      ],
      returns: [{ type: 'object' }]
    },
    '/compose': {
      parameters: [
        { parameter_name: 'caption', parameter_type: { type: 'string' }, parameter_has_default: false },
        { parameter_name: 'lyrics', parameter_type: { type: 'string' }, parameter_has_default: true },
        { parameter_name: 'seconds', parameter_type: { type: 'number' }, parameter_has_default: true },
        { parameter_name: 'seed', parameter_type: { type: 'number' }, parameter_has_default: true },
        { parameter_name: 'score', parameter_type: { type: 'boolean' }, parameter_has_default: true },
        { parameter_name: 'cover', parameter_type: { type: 'string' }, parameter_has_default: true }
      ],
      returns: [{ type: 'object' }]
    }
  }
};
const flashApiInfoJson = JSON.stringify(flashApiInfo);
let flashCallPayload = null;
let flashCallCount = 0;
let flashPollCount = 0;
let flashFileFetchCount = 0;
let flashErrorDetail = null;

const fakeFetch = async (inputUrl, options = {}) => {
  const url = new URL(String(inputUrl));
  const headers = options.headers || {};
  if (headers['X-HF-Authorization']) authHeadersSeen.push(headers['X-HF-Authorization']);
  if (url.hostname === 'huggingface.co' && url.pathname === '/api/spaces/zero-gpu/quota') return new Response(JSON.stringify({ base: 300, current: 300, resetsAt: null, overquotaUsed: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  if (url.hostname === 'ace-music-ace-music-v1-flash.hf.space' && url.pathname === '/gradio_api/info') return new Response(flashApiInfoJson, { status: 200, headers: { 'Content-Type': 'application/json' } });
  if (url.hostname === 'ace-music-ace-music-v1-flash.hf.space' && url.pathname === '/gradio_api/call/v2/studio_stream') {
    flashCallCount++;
    flashCallPayload = JSON.parse(options.body);
    return new Response(JSON.stringify({ event_id: 'flash-event-1' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  if (url.hostname === 'ace-music-ace-music-v1-flash.hf.space' && url.pathname === '/gradio_api/call/studio_stream/flash-event-1') {
    flashPollCount++;
    if (flashErrorDetail) return new Response(['event: error', 'data: ' + JSON.stringify({ error: flashErrorDetail }), '', ''].join(String.fromCharCode(10)), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    const completed = [{
      status: 'Done: 60 s',
      done: true,
      mp3_url: '/gradio_api/file=/tmp/gradio/flash-result.mp3',
      flac_url: '/gradio_api/file=/tmp/gradio/flash-result.flac'
    }];
    return new Response(['event: complete', 'data: ' + JSON.stringify(completed), '', ''].join(String.fromCharCode(10)), {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' }
    });
  }
  if (url.hostname === 'ace-music-ace-music-v1-flash.hf.space' && url.pathname.startsWith('/gradio_api/file=')) {
    flashFileFetchCount++;
    return new Response(Buffer.from('ID3' + 'FLASH_AUDIO_FIXTURE'), {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': '24' }
    });
  }
  if (url.pathname === '/config') return new Response(activeConfigJson, { status: 200, headers: { 'Content-Type': 'application/json' } });
  if (url.pathname === '/gradio_api/info') return new Response(infoJson, { status: 200, headers: { 'Content-Type': 'application/json' } });
  if (url.pathname === '/gradio_api/queue/join') {
    queueJoinCount++;
    joinPayload = JSON.parse(options.body);
    return new Response(JSON.stringify({ event_id: 'evt-1' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  if (url.pathname === '/gradio_api/queue/data') {
    const event = {
      msg: 'process_completed',
      success: true,
      output: {
        data: shouldSimulateModelFailure
          ? ['ACE-Step error: model not loaded', null]
          : [
              'Generation completed successfully',
              {
                path: '/tmp/gradio/opaque-output',
                url: '/file=/tmp/gradio/opaque-output',
                meta: { _type: 'gradio.FileData' }
              }
            ]
      }
    };
    return new Response('data: ' + JSON.stringify(event) + '\r\n\r\n', {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' }
    });
  }
  if (url.pathname.startsWith('/file=')) {
    return new Response(Buffer.from('ID3' + 'ORBITX_AUDIO_FIXTURE'), {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': '23' }
    });
  }
  throw new Error('Unexpected mocked URL: ' + url.href);
};



const flashQuota = await readAceMusicZeroGpuQuota({
  token: 'hf_test_token',
  fetchImpl: fakeFetch
});
assert.equal(flashQuota.available, true);
assert.equal(flashQuota.baseSeconds, 300);
assert.equal(flashQuota.remainingSeconds, 300, 'Hub API current must map to remainingSeconds');
assert.equal(flashQuota.exhausted, false);
assert.equal(flashQuota.overquotaUsedSeconds, 0);

const legacyQuota = await readAceMusicZeroGpuQuota({
  token: 'hf_test_token',
  fetchImpl: async () => new Response(JSON.stringify({
    base: 180,
    remaining: '45',
    resets_at: '2026-12-25T10:00:00Z',
    overquota_used: '5'
  }), { status: 200 })
});
assert.equal(legacyQuota.available, true);
assert.equal(legacyQuota.remainingSeconds, 45);
assert.equal(legacyQuota.resetAt, '2026-12-25T10:00:00Z');
assert.equal(legacyQuota.overquotaUsedSeconds, 5);

const badQuotaShape = await readAceMusicZeroGpuQuota({
  token: 'hf_test_token',
  fetchImpl: async () => new Response(JSON.stringify({ base: 300, used: 300 }), { status: 200 })
});
assert.equal(badQuotaShape.available, false);
assert.equal(badQuotaShape.code, 'MUSIC_ZERO_GPU_QUOTA_BAD_RESPONSE');

const quotaPermissionMissing = await readAceMusicZeroGpuQuota({
  token: 'hf_test_token',
  fetchImpl: async () => new Response('{"error":"forbidden"}', { status: 403 })
});
assert.equal(quotaPermissionMissing.available, false);
assert.equal(quotaPermissionMissing.code, 'MUSIC_ZERO_GPU_QUOTA_PERMISSION_REQUIRED');

let flashCallsWithoutBillingRead = 0;
const noBillingReadFetch = async inputUrl => {
  const url = new URL(String(inputUrl));
  if (url.hostname === 'huggingface.co' && url.pathname === '/api/spaces/zero-gpu/quota') {
    return new Response('{"error":"forbidden"}', { status: 403 });
  }
  if (url.hostname === 'ace-music-ace-music-v1-flash.hf.space') flashCallsWithoutBillingRead++;
  throw new Error('Unexpected request after missing HF billing permission: ' + url.href);
};
await assert.rejects(
  () => generateAceMusicFlash({
    prompt: 'A cinematic Persian pop song',
    token: 'hf_test_token',
    fetchImpl: noBillingReadFetch
  }),
  error => error.code === 'MUSIC_ZERO_GPU_QUOTA_PERMISSION_REQUIRED' &&
    error.status === 503 &&
    error.beforeQueue === true &&
    /Billing > Read billing usage and payment method status/.test(error.message)
);
assert.equal(flashCallsWithoutBillingRead, 0,
  'missing quota-read permission must stop before calling the hosted ZeroGPU Space');

let lowQuotaFlashCalls = 0;
const lowQuotaFetch = async (inputUrl) => {
  const url = new URL(String(inputUrl));
  if (url.hostname === 'huggingface.co' && url.pathname === '/api/spaces/zero-gpu/quota') {
    return new Response(JSON.stringify({ base: 300, current: 0, resetsAt: '2026-12-25T10:00:00Z' }), { status: 200 });
  }
  if (url.hostname === 'ace-music-ace-music-v1-flash.hf.space') lowQuotaFlashCalls++;
  throw new Error('Unexpected low quota preflight request: ' + url.href);
};
await assert.rejects(
  () => generateAceMusicFlash({
    prompt: 'A cinematic Persian pop song',
    token: 'hf_test_token',
    fetchImpl: lowQuotaFetch
  }),
  error => error.code === 'MUSIC_DAILY_QUOTA' &&
    error.beforeQueue === true &&
    /سهمیهٔ ZeroGPU/.test(error.message) &&
    /2026-12-25T10:00:00Z/.test(error.message)
);
assert.equal(lowQuotaFlashCalls, 0, 'confirmed zero quota must stop before calling the Gradio Space');

const flashGenerated = await generateAceMusicFlash({
  prompt: 'A cinematic Persian pop song with warm strings',
  token: 'hf_test_token',
  instrumental: false,
  fetchImpl: fakeFetch
});
assert.equal(flashCallCount, 1, 'Flash generation must call the documented named endpoint exactly once');
assert.deepEqual(flashCallPayload, {
  caption: 'A cinematic Persian pop song with warm strings',
  lyrics: '',
  seconds: 60,
  score: false
});
assert.equal(flashPollCount, 1, 'Flash generation must poll the named call event');
assert.equal(flashFileFetchCount, 1, 'Flash generation must download the returned audio file');
assert.equal(flashGenerated.sizeBytes, 22, 'real mp3_url output must resolve to the actual downloaded file');
assert.equal(flashGenerated.mimeType, 'audio/mpeg');
assert.equal(flashGenerated.filename, 'ORBIT-X-song.mp3');
assert.equal(Buffer.from(flashGenerated.audioBase64, 'base64').toString('ascii').startsWith('ID3'), true);
assert.ok(authHeadersSeen.every(value => value === 'Bearer hf_test_token'),
  'all Flash requests, including schema, call, poll and file retrieval, must carry the HF token');

const flashInstrumental = await generateAceMusicFlash({
  prompt: 'Create a soft ambient track',
  token: 'hf_test_token',
  instrumental: true,
  fetchImpl: fakeFetch
});
assert.ok(flashCallPayload.caption.endsWith('Instrumental only, no vocals.'));
assert.equal(flashInstrumental.mimeType, 'audio/mpeg');

flashErrorDetail = 'ZeroGPU quota exceeded (43s requested vs. 0s left). Try again in 23:59:59.';
await assert.rejects(
  () => generateAceMusicFlash({
    prompt: 'A cinematic Persian pop song',
    token: 'hf_test_token',
    fetchImpl: fakeFetch
  }),
  error => error.code === 'MUSIC_DAILY_QUOTA' &&
    error.status === 429 &&
    error.refundQuotaReservation === true &&
    /تکرار درخواست رفع نمی‌شود/.test(error.message)
);

flashErrorDetail = 'You have exceeded your ZeroGPU runs limit. Subscribe to Hugging Face PRO to get 40 min of ZeroGPU quota a day.';
await assert.rejects(
  () => generateAceMusicFlash({
    prompt: 'A cinematic Persian pop song',
    token: 'hf_test_token',
    fetchImpl: fakeFetch
  }),
  error => error.code === 'MUSIC_ZERO_GPU_RUNS_LIMIT' &&
    error.status === 429 &&
    error.refundQuotaReservation === true &&
    /سقف مستقل تعداد اجراهای ZeroGPU/.test(error.message) &&
    /ثانیه‌های باقی‌مانده/.test(error.message)
);

flashErrorDetail = 'No GPU available right now; queue is temporarily full.';
await assert.rejects(
  () => generateAceMusicFlash({
    prompt: 'A cinematic Persian pop song',
    token: 'hf_test_token',
    fetchImpl: fakeFetch
  }),
  error => error.code === 'MUSIC_PROVIDER_CAPACITY' &&
    error.status === 503 &&
    error.refundQuotaReservation === true &&
    /به‌تنهایی به معنی تمام‌شدن سهمیه/.test(error.message)
);
flashErrorDetail = null;

const queueCountBeforeFlashDiscovery = queueJoinCount;
const flashSchema = await readAceMusicFlashApiInfo({
  token: 'hf_test_token',
  fetchImpl: fakeFetch
});
assert.equal(flashSchema.provider, 'ACE Music V1 Flash');
assert.equal(flashSchema.state, 'schema_available');
assert.equal(flashSchema.schemaAvailable, true);
assert.equal(flashSchema.endpointCount, 3);
assert.equal(flashSchema.generationAvailable, true);
assert.equal(flashSchema.mainEndpoint, '/studio_stream');
assert.equal(flashSchema.endpoints[0].name, '/studio_stream');
assert.deepEqual(
  flashSchema.endpoints[0].parameters.map(parameter => [parameter.name, parameter.type, parameter.required]),
  [['caption', 'string', true], ['lyrics', 'string', false], ['seconds', 'number', false], ['seed', 'number', false], ['score', 'boolean', false], ['cover', 'string', false], ['run_id', 'string', false]]
);
assert.equal(JSON.stringify(flashSchema).includes('private-default-value'), false,
  'API discovery must never expose parameter defaults');
assert.equal(queueJoinCount, queueCountBeforeFlashDiscovery,
  'Flash schema discovery must never submit a generation request');
assert.ok(authHeadersSeen.at(-1) === 'Bearer hf_test_token',
  'Flash API discovery must pass the configured HF token');

const queueCountBeforeStatusRead = queueJoinCount;
const readyDiagnostics = await readAceStepStartupStatus({
  token: 'hf_test_token',
  fetchImpl: fakeFetch
});
assert.equal(readyDiagnostics.state, 'ready');
assert.equal(readyDiagnostics.generationAvailable, true);
assert.deepEqual(readyDiagnostics.readyModels, ['acestep-v15-xl-turbo', 'acestep-v15-turbo']);
assert.equal(queueJoinCount, queueCountBeforeStatusRead, 'read-only status check must never join the generation queue');

activeConfigJson = JSON.stringify(repositoryNotFoundConfig);
const missingRepoDiagnostics = await readAceStepStartupStatus({
  token: 'hf_test_token',
  fetchImpl: fakeFetch
});
assert.equal(missingRepoDiagnostics.state, 'model_repository_missing');
assert.equal(missingRepoDiagnostics.generationAvailable, false);
assert.equal(missingRepoDiagnostics.code, 'MUSIC_PROVIDER_MODEL_REPOSITORY_NOT_FOUND');
assert.ok(missingRepoDiagnostics.startupMessage.includes('ACE-Step/acestep-v15-xl-turbo'));

activeConfigJson = JSON.stringify(debugUiConfig);
const debugDiagnostics = await readAceStepStartupStatus({
  token: 'hf_test_token',
  fetchImpl: fakeFetch
});
assert.equal(debugDiagnostics.state, 'debug_ui');
assert.equal(debugDiagnostics.generationAvailable, false);
activeConfigJson = JSON.stringify(config);

const generated = await generateAceStepMusic({
  prompt: 'A calm Persian pop song',
  token: 'hf_test_token',
  instrumental: false,
  fetchImpl: fakeFetch
});
assert.equal(joinPayload.fn_index, 17);
assert.equal(joinPayload.data[0], 'acestep-v15-turbo');
assert.equal(joinPayload.data[1], 'custom');
assert.equal(joinPayload.data[2], 'A calm Persian pop song');
assert.equal(joinPayload.data[5], 30);
assert.equal(joinPayload.data[6], 1);
assert.ok(joinPayload.session_hash);
assert.ok(authHeadersSeen.length >= 5);
assert.ok(authHeadersSeen.every(value => value === 'Bearer hf_test_token'));
assert.equal(generated.mimeType, 'audio/mpeg');
assert.equal(generated.filename, 'ORBIT-X-song.mp3');
assert.equal(Buffer.from(generated.audioBase64, 'base64').toString('ascii').startsWith('ID3'), true);

shouldSimulateModelFailure = true;
await assert.rejects(
  () => generateAceStepMusic({
    prompt: 'A calm Persian pop song',
    token: 'hf_test_token',
    instrumental: false,
    fetchImpl: fakeFetch
  }),
  error => error.code === 'MUSIC_MODEL_NOT_READY' && error.message.includes('model not loaded')
);

const joinsBeforeDebugUi = queueJoinCount;
activeConfigJson = JSON.stringify(debugUiConfig);
await assert.rejects(
  () => generateAceStepMusic({
    prompt: 'A calm Persian pop song',
    token: 'hf_test_token',
    instrumental: false,
    fetchImpl: fakeFetch
  }),
  error => error.code === 'MUSIC_PROVIDER_DEBUG_UI'
);
assert.equal(queueJoinCount, joinsBeforeDebugUi, 'DEBUG_UI preflight must stop before queue/join');

const joinsBeforeMissingRepo = queueJoinCount;
activeConfigJson = JSON.stringify(repositoryNotFoundConfig);
await assert.rejects(
  () => generateAceStepMusic({
    prompt: 'A calm Persian pop song',
    token: 'hf_test_token',
    instrumental: false,
    fetchImpl: fakeFetch
  }),
  error => error.code === 'MUSIC_PROVIDER_MODEL_REPOSITORY_NOT_FOUND' && error.beforeQueue === true
);
assert.equal(queueJoinCount, joinsBeforeMissingRepo, 'repository mapping failure must stop before queue/join');
activeConfigJson = JSON.stringify(config);

const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
const client = await readFile(new URL('../client/parts/v1495/part-060.txt', import.meta.url), 'utf8');
assert.ok(server.includes("import { generateAceMusicFlash, readAceMusicFlashApiInfo, readAceMusicZeroGpuQuota, MusicGenerationError } from './src/music-generation.js';"));
assert.ok(server.includes("await generateAceMusicFlash({ prompt, token: hfToken, instrumental })"));
assert.ok(server.includes("app.get('/api/music/flash-discovery'"));
assert.ok(server.includes("app.get('/api/music/quota'"));
assert.ok(server.includes('quotaAvailable: quota.available && !quota.exhausted'));
assert.ok(server.includes('readAceMusicZeroGpuQuota'));
assert.ok(server.includes("app.get('/api/music/status'"));
assert.ok(server.includes("app.post('/api/music/generate'"));
assert.ok(server.includes("app.get('/api/music/generate/:jobId'"));
assert.ok(server.includes('process.env.HF_TOKEN'));
assert.ok(server.includes("req.get('x-orbit-music-job-token')"));
assert.ok(server.includes('MUSIC_DAILY_SERVICE_LIMIT'));
assert.ok(server.includes('error?.beforeQueue === true || error?.refundQuotaReservation === true'));
assert.ok(server.includes('quotaReservationReleased'));
assert.ok(!client.includes('function orbitWantsMusicGeneration(message)'), 'ordinary chat messages must not auto-detect song-generation intent');
assert.ok(!client.includes('orbitWantsMusicGeneration('), 'the music maker must not be activated by chat text');
assert.ok(client.includes("if(extra.tools.includes('music')&&!extra.attachments.length)"), 'only the dedicated Plus-menu music tool may activate song generation');
assert.ok(client.includes("fetch('/api/music/generate'"));
assert.ok(client.includes("createElement('audio')"));
assert.ok(client.includes('generatedAudio?.audioBase64') || client.includes('generatedAudio.audioBase64'));
assert.ok(client.includes('orbitGenerateMusic.abort?.()'));
const audioPlayer = await readFile(new URL('../public/orbitx-audio-player.js', import.meta.url), 'utf8');
assert.ok(audioPlayer.includes('function promoteGeneratedAudio()'),
  'backup music output must be promoted to the existing audio attachment player');
assert.ok(audioPlayer.includes("panel.querySelectorAll('.ox-audio-result')"),
  'the generated audio result must be detected in the chat');
assert.ok(audioPlayer.includes("const sent = el('div', 'op-sent');") &&
  audioPlayer.includes("const node = el('div', 'op-file');") &&
  audioPlayer.includes('node._f = file;'),
  'generated music must use the existing attachment file model and DOM structure');
assert.ok(audioPlayer.includes('promoteGeneratedAudio();'),
  'generated music promotion must run before the attachment scan upgrades audio files');

console.log('[ORBIT X] Music generation checks passed: ACE-Step diagnostics, ACE Music Flash named-call API, event polling, audio retrieval, instrumental prompts, pre-call quota refunds, private job token, and in-chat playback.');
