import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import mountFiles from '../files.cjs';

assert.equal(mountFiles.isSupportedExtension('.pdf'), true);
assert.equal(mountFiles.isSupportedExtension('.docx'), true);
assert.equal(mountFiles.isSupportedExtension('.xlsx'), true);
assert.equal(mountFiles.isSupportedExtension('.numbers'), true);
assert.equal(mountFiles.isSupportedExtension('.pptx'), false);

const base64 = Buffer.from('ORBIT X sample text', 'utf8').toString('base64');
const decoded = mountFiles.decodeAttachment({
  name: 'sample.txt',
  type: 'text/plain',
  data: base64
});
assert.equal(decoded.name, 'sample.txt');
assert.equal(decoded.buffer.toString('utf8'), 'ORBIT X sample text');

const dataUriDecoded = mountFiles.decodeAttachment({
  name: 'sample.md',
  type: '',
  data: 'data:text/markdown;base64,' + Buffer.from('# file', 'utf8').toString('base64')
});
assert.equal(dataUriDecoded.buffer.toString('utf8'), '# file');

assert.throws(() => mountFiles.decodeAttachment({
  name: 'unsupported.pptx',
  type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  data: base64
}), /قالب/);
assert.throws(() => mountFiles.decodeAttachment({
  name: 'bad.txt',
  type: 'text/plain',
  data: '%%%not-base64%%%'
}), /کدگذاری/);

const source = await readFile(new URL('../server.js', import.meta.url), 'utf8');
assert.ok(source.includes('const cloudflareFileTools = mountFiles(app,'));
assert.ok(source.includes('cloudflareFileTools.prepareAttachments(rawAttachments)'));
assert.ok(source.includes('cloudflareFileTools.analyze(rawAttachments, message, history)'));
assert.ok(source.includes("provider: 'cloudflare-workers-ai'"));
assert.ok(source.includes("req.body?.stream === true"));
assert.ok(source.includes('messageWithFiles'));
const files = await readFile(new URL('../files.cjs', import.meta.url), 'utf8');
assert.ok(files.includes("app.post('/api/files/create'"));
assert.ok(files.includes('async function analyze(rawFiles, prompt, history = [])'));
assert.ok(files.includes('...safeHistory'));
assert.ok(files.includes("app.get('/api/files/status'"));
assert.ok(files.includes('/ai/tomarkdown'));
assert.ok(files.includes('/ai/tomarkdown/supported'));

console.log('[ORBIT X] Cloudflare file-analysis, supported-format, chat-attachment and file-creation checks passed.');
