import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  buildGenerationInput,
  discoverGenerationDependency,
  extractCompletedQueueOutput,
  extractGenerationStatusText,
  generateAceStepMusic
} from '../src/music-generation.js';

const config = {
  components: [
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
    { id: 9, type: 'audio', props: { label: 'Generated Audio' } }
  ],
  dependencies: [
    { id: 17, api_name: '/generate_music', inputs: [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13], outputs: [10, 9], queue: true }
  ]
};
const info = {
  named_endpoints: {
    '/generate_music': {
      parameters: [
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
assert.deepEqual(input, ['A calm Persian pop song', '', true, 30, 1, 'mp3', 'text2music', false, false, false, false]);
assert.deepEqual(input.slice(7), [false, false, false, false], 'all 5Hz LM-dependent options must be disabled');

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
assert.deepEqual(relabeledInput.slice(7), [false, false, false, false]);

const batchConfig = {
  ...config,
  components: [
    ...config.components,
    { id: 14, type: 'checkbox', props: { label: 'ParallelThinking', value: true } }
  ],
  dependencies: [{
    ...config.dependencies[0],
    inputs: [...config.dependencies[0].inputs, 14]
  }]
};
const batchInfo = {
  named_endpoints: {
    '/generate_music': {
      parameters: [
        ...info.named_endpoints['/generate_music'].parameters,
        { parameter_name: 'allow_lm_batch' }
      ]
    }
  }
};
const batchCandidate = discoverGenerationDependency(batchConfig, batchInfo);
assert.deepEqual(
  buildGenerationInput(batchConfig, batchCandidate, 'A calm Persian pop song', { instrumental: true }).slice(7),
  [false, false, false, false, false],
  'Think, CoT options, CaptionRewrite and ParallelThinking must all be disabled'
);
assert.equal(batchCandidate.inputComponents.length, batchCandidate.dep.inputs.length);

assert.deepEqual(
  extractCompletedQueueOutput([{ msg: 'process_completed', success: true, output: { data: ['audio'] } }]),
  ['audio']
);
assert.throws(
  () => discoverGenerationDependency({ components: [], dependencies: [] }, {}),
  error => error.code === 'MUSIC_API_SCHEMA_UNSUPPORTED'
);

let joinPayload = null;
let shouldSimulateModelFailure = false;
const authHeadersSeen = [];
const configJson = JSON.stringify(config);
const infoJson = JSON.stringify(info);
const fakeFetch = async (inputUrl, options = {}) => {
  const url = new URL(String(inputUrl));
  const headers = options.headers || {};
  authHeadersSeen.push(headers['X-HF-Authorization']);
  if (url.pathname === '/config') return new Response(configJson, { status: 200, headers: { 'Content-Type': 'application/json' } });
  if (url.pathname === '/gradio_api/info') return new Response(infoJson, { status: 200, headers: { 'Content-Type': 'application/json' } });
  if (url.pathname === '/gradio_api/queue/join') {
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

const generated = await generateAceStepMusic({
  prompt: 'A calm Persian pop song',
  token: 'hf_test_token',
  instrumental: false,
  fetchImpl: fakeFetch
});
assert.equal(joinPayload.fn_index, 17);
assert.equal(joinPayload.data[0], 'A calm Persian pop song');
assert.equal(joinPayload.data[3], 30);
assert.equal(joinPayload.data[4], 1);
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

const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
const client = await readFile(new URL('../client/parts/v1495/part-060.txt', import.meta.url), 'utf8');
assert.ok(server.includes("import { generateAceStepMusic, MusicGenerationError } from './src/music-generation.js';"));
assert.ok(server.includes("app.post('/api/music/generate'"));
assert.ok(server.includes("app.get('/api/music/generate/:jobId'"));
assert.ok(server.includes('process.env.HF_TOKEN'));
assert.ok(server.includes("req.get('x-orbit-music-job-token')"));
assert.ok(server.includes('MUSIC_DAILY_SERVICE_LIMIT'));
assert.ok(client.includes('function orbitWantsMusicGeneration(message)'));
assert.ok(client.includes("fetch('/api/music/generate'"));
assert.ok(client.includes("createElement('audio')"));
assert.ok(client.includes('generatedAudio.audioBase64'));
assert.ok(client.includes('orbitGenerateMusic.abort?.()'));
console.log('[ORBIT X] Music generation checks passed: dynamic Space schema discovery, Gradio queue, audio retrieval, daily quota guard, private job token, and in-chat playback.');
