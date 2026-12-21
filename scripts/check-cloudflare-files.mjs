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
