import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseGeminiAttachments, GeminiAttachmentError } from '../src/gemini-audio-input.js';

const b64 = Buffer.from('small audio fixture').toString('base64');
const file = (name, mime, encoded = b64) => ({
  name,
  type: mime,
  data: 'data:' + mime + ';base64,' + encoded
});

const parsed = parseGeminiAttachments([
  file('voice.mp3', 'audio/mpeg'),
  file('worksheet.png', 'image/png')
]);
assert.equal(parsed.audioParts.length, 1);
assert.equal(parsed.imageParts.length, 1);
assert.equal(parsed.audioParts[0].inlineData.mimeType, 'audio/mpeg');
assert.equal(parsed.imageParts[0].inlineData.mimeType, 'image/png');

for (const [name, mime, expected] of [
  ['voice.mp3', 'audio/mp3', 'audio/mp3'],
  ['voice.mp3', 'audio/mpeg', 'audio/mpeg'],
  ['voice.mpga', 'audio/mpga', 'audio/mpga'],
  ['voice.mpa', 'audio/mpa', 'audio/mpa'],
  ['voice.flac', 'audio/flac', 'audio/flac'],
  ['voice.aac', 'audio/aac', 'audio/x-aac'],
  ['voice.m4a', 'audio/m4a', 'audio/m4a'],
  ['voice.m4a', 'audio/mp4', 'audio/m4a'],
  ['voice.webm', 'audio/webm', 'audio/webm'],
  ['voice.m4a', 'application/octet-stream', 'audio/m4a']
]) {
  const result = parseGeminiAttachments([file(name, mime)]);
  assert.equal(result.audioParts[0].inlineData.mimeType, expected, name + ' MIME normalization');
}

assert.throws(
  () => parseGeminiAttachments([file('one.mp3', 'audio/mpeg'), file('two.mp3', 'audio/mpeg')]),
  error => error instanceof GeminiAttachmentError && error.code === 'GEMINI_AUDIO_LIMIT'
);
assert.equal(parseGeminiAttachments([file('song.m4a', 'audio/mp4')]).audioParts[0].inlineData.mimeType, 'audio/m4a');
assert.throws(
  () => parseGeminiAttachments([file('voice.wav', 'audio/wav')]),
  error => error instanceof GeminiAttachmentError && error.code === 'GEMINI_AUDIO_FORMAT'
);
assert.throws(
  () => parseGeminiAttachments([file('audio.mp3', 'audio/mpeg', Buffer.alloc(8 * 1024 * 1024 + 1).toString('base64'))]),
  error => error instanceof GeminiAttachmentError && error.code === 'GEMINI_AUDIO_SIZE'
);
assert.throws(
  () => parseGeminiAttachments([file('document.pdf', 'application/pdf')]),
  error => error instanceof GeminiAttachmentError && error.code === 'GEMINI_ATTACHMENT_FORMAT'
);
assert.throws(
  () => parseGeminiAttachments(Array.from({ length: 5 }, (_, i) => file('f' + i + '.mp3', 'audio/mpeg'))),
  error => error instanceof GeminiAttachmentError && error.code === 'GEMINI_ATTACHMENT_COUNT'
);

const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
const client = await readFile(new URL('../client/parts/v1495/part-060.txt', import.meta.url), 'utf8');
assert.ok(server.includes("import { parseGeminiAttachments, GeminiAttachmentError } from './src/gemini-audio-input.js';"));
assert.ok(server.includes('({ imageParts, audioParts } = parseGeminiAttachments(attachments))'));
assert.ok(server.includes('...imageParts, ...audioParts'));
assert.ok(client.includes('const isAudioFile=file=>/^audio\\//i.test('));
assert.ok(client.includes('const isGeminiAudio=file=>'));
assert.ok(client.includes('audioFiles.length<=1'));
assert.ok(client.includes('const endpoint=audioFiles.length&&geminiCompatible?ORBIT_PROVIDER_ENDPOINTS.gemini:'));
assert.ok(client.includes("(attachments.length?'/api/chat':ORBIT_REMOTE_CONFIG.endpoint)"));
console.log('[ORBIT X] Gemini audio input checks passed: audio MIME validation, size/count limits, mixed image+audio payloads, and Gemini-only audio routing.');
