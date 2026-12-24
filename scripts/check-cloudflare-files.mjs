import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import mountFiles from '../src/files.cjs';

assert.equal(mountFiles.isSupportedExtension('.pdf'), true);
assert.equal(mountFiles.isSupportedExtension('.docx'), true);
assert.equal(mountFiles.isSupportedExtension('.xlsx'), true);
assert.equal(mountFiles.isSupportedExtension('.numbers'), true);
assert.equal(mountFiles.isSupportedExtension('.pptx'), true);
assert.equal(mountFiles.isSupportedExtension('.odp'), true);
assert.equal(mountFiles.isSupportedExtension('.rtf'), true);
assert.equal(mountFiles.isSupportedExtension('.epub'), true);
assert.equal(mountFiles.isSupportedExtension('.odg'), true);
assert.equal(mountFiles.isSupportedExtension('.et'), true);
assert.equal(mountFiles.isAudioExtension('.MP3'), true);
assert.equal(mountFiles.isAudioExtension('.pdf'), false);
for (const extension of ['.mp3', '.mpeg', '.mpga', '.m4a', '.wav', '.flac', '.ogg', '.oga', '.opus', '.webm', '.aac']) {
  assert.equal(mountFiles.isSupportedExtension(extension), true, extension + ' must be supported for audio analysis.');
}

const id3Audio = Buffer.alloc(32);
id3Audio.write('ID3', 0, 'ascii');
const decodedMp3 = mountFiles.decodeAttachment({
  name: 'voice.mp3',
  type: 'audio/mpeg',
  data: id3Audio.toString('base64')
});
assert.equal(decodedMp3.type, 'audio/mpeg');
assert.equal(decodedMp3.ext, '.mp3');

const wavAudio = Buffer.alloc(44);
wavAudio.write('RIFF', 0, 'ascii');
wavAudio.write('WAVE', 8, 'ascii');
const decodedWav = mountFiles.decodeAttachment({
  name: 'voice.wav',
  type: 'application/octet-stream',
  data: wavAudio.toString('base64')
});
assert.equal(decodedWav.type, 'audio/wav');
assert.equal(decodedWav.ext, '.wav');

assert.throws(() => mountFiles.decodeAttachment({
  name: 'spoofed.mp3',
  type: 'audio/mpeg',
  data: Buffer.from('not actually an audio container').toString('base64')
}), /ساختار فایل صوتی/);

assert.throws(() => mountFiles.decodeAttachment({
  name: 'unsupported.aiff',
  type: 'audio/aiff',
  data: Buffer.from('FORM0000AIFF').toString('base64')
}), /قالب/);

const responseOf = (payload, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => payload
});
const asrCalls = [];
const formatDiscoveryCalls = [];
let analyzedMessages = null;
const fakeCloudflareClient = {
  chat: {
    completions: {
      create: async request => {
        analyzedMessages = request.messages;
        return { choices: [{ message: { content: 'خلاصهٔ فایل صوتی: جلسه دربارهٔ برنامه‌ریزی است.' } }] };
      }
    }
  }
};
const mockAudioFetch = async (url, init = {}) => {
  if (String(url).endsWith('/ai/tomarkdown/supported')) {
    formatDiscoveryCalls.push(String(url));
    return responseOf({ success: true, result: [] });
  }
  if (String(url).includes('/ai/run/@cf/openai/whisper-large-v3-turbo')) {
    const body = JSON.parse(init.body);
    asrCalls.push({ url: String(url), init, body });
    return responseOf({
      success: true,
      result: {
        transcription_info: {
          text: 'سلام. جلسه فردا ساعت پنج برگزار می‌شود.',
          word_count: 7,
          language: 'fa',
          language_probability: 0.97,
          duration: 12.5,
          duration_after_vad: 10.8
        },
        vtt: 'WEBVTT\n\n00:00:00.000 --> 00:00:03.000\nسلام. جلسه فردا ساعت پنج برگزار می‌شود.'
      }
    });
  }
  throw new Error('Unexpected mocked Cloudflare URL: ' + url);
};
const audioTools = mountFiles.createTools({
  accountId: 'a'.repeat(32),
  apiToken: 'test-token-not-a-real-secret',
  client: fakeCloudflareClient,
  fetchImpl: mockAudioFetch
});
const audioAttachment = {
  name: 'meeting.mp3',
  type: 'audio/mpeg',
  data: 'data:audio/mpeg;base64,' + id3Audio.toString('base64')
};
const preparedAudio = await audioTools.prepareAttachments([audioAttachment]);
assert.match(preparedAudio.text, /سلام\. جلسه فردا ساعت پنج برگزار می‌شود/);
assert.match(preparedAudio.text, /WEBVTT/);
assert.equal(preparedAudio.audioFiles.length, 1);
assert.equal(preparedAudio.audioFiles[0].language, 'fa');
assert.equal(preparedAudio.audioFiles[0].duration, 12.5);
assert.equal(preparedAudio.audioFiles[0].wordCount, 7);
assert.equal(asrCalls.length, 1);
assert.equal(formatDiscoveryCalls.length, 0, 'Audio-only uploads must not call the unrelated Markdown-format discovery endpoint.');
assert.equal(asrCalls[0].body.task, 'transcribe');
assert.equal(asrCalls[0].body.vad_filter, true);
assert.equal(asrCalls[0].body.beam_size, 5);
assert.equal(asrCalls[0].body.language, undefined, 'Whisper should detect the spoken language instead of forcing Persian.');
assert.equal(asrCalls[0].body.audio, id3Audio.toString('base64'));
assert.equal(asrCalls[0].init.headers.Authorization, 'Bearer test-token-not-a-real-secret');

const analyzedAudio = await audioTools.analyze([audioAttachment], 'فایل صوتی را خلاصه کن');
assert.match(analyzedAudio.text, /خلاصهٔ فایل صوتی/);
assert.equal(analyzedAudio.audioFiles[0].language, 'fa');
assert.equal(analyzedAudio.audioModel, '@cf/openai/whisper-large-v3-turbo');
assert.ok(analyzedMessages.some(message => typeof message.content === 'string' && message.content.includes('سلام. جلسه فردا ساعت پنج برگزار می‌شود.')));
assert.ok(!analyzedMessages.some(message => typeof message.content === 'string' && message.content.includes(id3Audio.toString('base64'))),
  'raw audio bytes must not be sent to the text analysis model.');

const largeAudioBuffer = Buffer.alloc(2 * 1024 * 1024 + 17, 0x55);
largeAudioBuffer.write('ID3', 0, 'ascii');
const largeAudioChunkCalls = [];
const chunkedAudioTools = mountFiles.createTools({
  accountId: 'a'.repeat(32),
  apiToken: 'test-token',
  client: fakeCloudflareClient,
  fetchImpl: async (url, init = {}) => {
    if (!String(url).includes('/ai/run/@cf/openai/whisper-large-v3-turbo')) {
      throw new Error('Unexpected mocked Cloudflare URL: ' + url);
    }
    const body = JSON.parse(init.body);
    const audioBytes = Buffer.from(body.audio, 'base64');
    largeAudioChunkCalls.push({ body, bytes: audioBytes.length });
    return responseOf({
      success: true,
      result: {
        transcription_info: {
          text: 'بخش ' + largeAudioChunkCalls.length,
          word_count: 2,
          language: 'fa',
          language_probability: 0.95,
          duration: 1
        }
      }
    });
  }
});
const chunkedPrepared = await chunkedAudioTools.prepareAttachments([{
  name: 'large-meeting.mp3',
  type: 'audio/mpeg',
  data: 'data:audio/mpeg;base64,' + largeAudioBuffer.toString('base64')
}]);
assert.deepEqual(
  largeAudioChunkCalls.map(call => call.bytes),
  [1024 * 1024, 1024 * 1024, 17],
  'large audio must be split into sequential chunks no larger than one MiB'
);
assert.ok(largeAudioChunkCalls.every(call => call.body.condition_on_previous_text === false));
assert.match(chunkedPrepared.text, /بخش 1[\s\S]*بخش 2[\s\S]*بخش 3/);
assert.equal(chunkedPrepared.audioFiles[0].chunks, 3);
assert.equal(chunkedPrepared.audioFiles[0].duration, 3);

const tooManyAudioTools = mountFiles.createTools({
  accountId: 'a'.repeat(32), apiToken: 'test-token', client: fakeCloudflareClient,
  fetchImpl: async url => String(url).endsWith('/ai/tomarkdown/supported')
    ? responseOf({ success: true, result: [] })
    : responseOf({ success: true, result: { text: 'unexpected' } })
});
await assert.rejects(
  tooManyAudioTools.prepareAttachments([audioAttachment, audioAttachment]),
  error => error?.code === 'CLOUDFLARE_AUDIO_COUNT'
);

const quotaAudioTools = mountFiles.createTools({
  accountId: 'a'.repeat(32), apiToken: 'test-token', client: fakeCloudflareClient,
  fetchImpl: async url => String(url).endsWith('/ai/tomarkdown/supported')
    ? responseOf({ success: true, result: [] })
    : responseOf({ success: false, errors: [{ code: 'quota_exceeded' }] }, 429)
});
await assert.rejects(
  quotaAudioTools.prepareAttachments([audioAttachment]),
  error => error?.code === 'CLOUDFLARE_AUDIO_QUOTA' && error?.status === 429
);


const base64 = Buffer.from('ORBIT X sample text', 'utf8').toString('base64');
const decoded = mountFiles.decodeAttachment({
  name: 'sample.txt',
  type: 'text/plain',
  data: base64
});
assert.equal(decoded.name, 'sample.txt');
assert.equal(decoded.buffer.toString('utf8'), 'ORBIT X sample text');
const genericPdf = mountFiles.decodeAttachment({
  name: 'report.pdf', type: 'application/octet-stream',
  data: Buffer.from('%PDF-1.7 sample').toString('base64')
});
assert.equal(genericPdf.type, 'application/pdf');
const genericPptx = mountFiles.decodeAttachment({
  name: 'slides.pptx', type: 'application/octet-stream',
  data: Buffer.from('PK\\u0003\\u0004 sample').toString('base64')
});
assert.equal(genericPptx.type, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');

const dataUriDecoded = mountFiles.decodeAttachment({
  name: 'sample.md',
  type: '',
  data: 'data:text/markdown;base64,' + Buffer.from('# file', 'utf8').toString('base64')
});
assert.equal(dataUriDecoded.buffer.toString('utf8'), '# file');

assert.throws(() => mountFiles.decodeAttachment({
  name: 'unsupported.bin',
  type: 'application/octet-stream',
  data: base64
}), /قالب/);
assert.throws(() => mountFiles.decodeAttachment({
  name: 'bad.txt',
  type: 'text/plain',
  data: '%%%not-base64%%%'
}), /کدگذاری/);

const part = await readFile(new URL('../client/parts/v1495/part-060.txt', import.meta.url), 'utf8');
const source = await readFile(new URL('../server.js', import.meta.url), 'utf8');
assert.ok(source.includes('const cloudflareFileTools = mountFiles(app,'));
assert.ok(source.includes('cloudflareFileTools.prepareAttachments(rawAttachments)'));
assert.ok(source.includes('cloudflareFileTools.analyze(rawAttachments, message, history)'));
assert.ok(source.includes("provider: 'cloudflare-workers-ai'"));
assert.ok(source.includes("app.use('/api/chat', chatFileLimiter"));
assert.ok(source.includes("'/api/chat/gemini'"));
assert.ok(source.includes("'/api/chat/gapgpt'"));
assert.ok(source.includes("'/api/chat/cloudflare'"));
assert.ok(source.indexOf("app.use('/api/chat', chatFileLimiter") < source.indexOf("app.post('/api/chat/gemini'"));
assert.ok(source.indexOf("app.use('/api/chat', chatFileLimiter") < source.indexOf("app.post('/api/chat/gapgpt'"));
assert.ok(source.includes("req.body?.stream === true"));
assert.ok(source.includes('messageWithFiles'));
assert.ok(source.includes('const chatAudioLimiter = rateLimit('));
assert.ok(source.includes('limit: 3'));
assert.ok(source.includes('mountFiles.isAudioExtension'));
assert.ok(source.includes('CLOUDFLARE_AUDIO_RATE_LIMITED'));
assert.ok(source.includes('audioFiles: result.audioFiles || []'));
const files = await readFile(new URL('../src/files.cjs', import.meta.url), 'utf8');
assert.ok(files.includes("app.post('/api/files/create'"));
assert.ok(files.includes('async function analyze(rawFiles, prompt, history = [])'));
assert.ok(files.includes('...safeHistory'));
assert.ok(files.includes("import('officeparser')"));
assert.ok(files.includes("await ast.to('text'"));
assert.ok(files.includes('LOCAL_PARSER_EXT.has(file.ext)'));
assert.ok(files.includes('OFFICE_FALLBACK_EXT.has(file.ext)'));
assert.ok(files.includes('Cloudflare conversion fallback to OfficeParser'));
assert.ok(files.includes('LOCAL_PARSER_EXT'));
assert.ok(files.includes("'.et'"));
assert.ok(files.includes("application/octet-stream"));
assert.ok(files.includes("app.get('/api/files/status'"));
assert.ok(files.includes('/ai/tomarkdown'));
assert.ok(files.includes('/ai/tomarkdown/supported'));

assert.ok(files.includes('@cf/openai/whisper-large-v3-turbo'));
assert.ok(files.includes("'/ai/run/' + audioModel"));
assert.ok(files.includes('initial_prompt:'));
assert.ok(files.includes('CLOUDFLARE_AUDIO_QUOTA'));
assert.ok(files.includes('audioAnalysis: tools.configured'));
assert.ok(files.includes('MAX_AUDIO_FILES_PER_REQUEST = 1'));
assert.ok(files.includes('needsDynamicFormatLookup'));

const officeParser = await readFile(new URL('../src/files.cjs', import.meta.url), 'utf8');
assert.ok(officeParser.includes('allowRemoteAssets: false'), 'local Office parsing must not fetch remote assets');
assert.ok(officeParser.includes('abortSignal: parseController.signal'), 'local Office parsing must expose a cancellation signal');
assert.ok(officeParser.includes('maxUncompressedBytes: 64 * 1024 * 1024'), 'Office archive expansion must have a bounded output size');
assert.ok(officeParser.includes('maxZipEntries: 1500'), 'Office archive entry count must be bounded');
assert.ok(officeParser.includes('maxXmlElements: 200000'), 'Office XML element count must be bounded');
assert.ok(officeParser.includes('CLOUDFLARE_LOCAL_PARSER_TIMEOUT'), 'Office parser timeout must return a bounded error');

assert.ok(part.indexOf("if(extra.tools.includes('image')&&!extra.attachments.length)") >= 0);
assert.ok(!part.includes('editing an attached image is not enabled yet.'));
console.log('[ORBIT X] Provider-independent file routing, MIME inference, OfficeParser fallbacks, Cloudflare dynamic formats and file-creation checks passed.');
