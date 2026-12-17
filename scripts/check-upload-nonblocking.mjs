import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const plus = fs.readFileSync('public/orbitx-v1495-parts/part-064.txt', 'utf8');
const memory = fs.readFileSync('public/orbitx-memory-bridge-v1428.js', 'utf8');
const studio = fs.readFileSync('public/orbitx-file-studio.js', 'utf8');
const imageStudio = fs.readFileSync('public/orbitx-image-studio.js', 'utf8');
const server = fs.readFileSync('server.js', 'utf8');

assert.match(plus, /function readAttachmentDataUrl\(file\)/);
assert.match(plus, /for\(const f of selected\)\s*\{/);
assert.match(plus, /await readAttachmentDataUrl\(f\)/);
assert.match(plus, /15\*1048576/);
assert.match(plus, /i\.value=''/);
assert.doesNotMatch(plus, /\[\.\.\.i\.files\]\.forEach\(f=>[\s\S]{0,300}new FileReader/);

assert.match(memory, /const readJSONStringField=/);
assert.match(memory, /const appendJSONFields=/);
const chatStart = memory.indexOf("if((pathname==='/api/chat'");
const chatEnd = memory.indexOf('\n const deleteConversation', chatStart);
assert.ok(chatStart >= 0 && chatEnd > chatStart, 'complete chat fetch bridge must be present');
const chatBranch = memory.slice(chatStart, chatEnd);
assert.match(chatBranch, /readJSONStringField\(init\.body,'message'\)/);
assert.match(chatBranch, /appendJSONFields\(init\.body/);
assert.doesNotMatch(chatBranch, /JSON\.parse\(init\.body\)/);
assert.doesNotMatch(chatBranch, /JSON\.stringify\(payload\)/);

/* Exercise the two lightweight helpers against a large upload-shaped JSON body. */
const helperStart = memory.indexOf('const readJSONStringField=');
const helperEnd = memory.indexOf(' window.fetch=async function', helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, 'JSON helper declarations must be isolated');
const helperSource = memory.slice(helperStart, helperEnd) +
  '\nglobalThis.__readJSONStringField=readJSONStringField;globalThis.__appendJSONFields=appendJSONFields;';
const helperContext = {};
vm.runInNewContext(helperSource, helperContext, { timeout: 1000 });
const longMessage = 'عنوان فارسی با "نقل‌قول" و مسیر C:\\\\folder\\\\file؛ '.repeat(24);
const largeAttachment = 'A'.repeat(7 * 1024 * 1024);
const originalBody = JSON.stringify({
  message: longMessage,
  attachments: [{ name: 'large.jpg', type: 'image/jpeg', data: 'data:image/jpeg;base64,' + largeAttachment }]
});
assert.equal(helperContext.__readJSONStringField(originalBody, 'message'), longMessage);
const updatedBody = helperContext.__appendJSONFields(originalBody, {
  history: [{ role: 'user', content: longMessage }],
  conversationId: '00000000-0000-4000-8000-000000000001'
});
const updated = JSON.parse(updatedBody);
assert.equal(updated.message, longMessage);
assert.equal(updated.attachments[0].data.length, largeAttachment.length + 'data:image/jpeg;base64,'.length);
assert.equal(updated.conversationId, '00000000-0000-4000-8000-000000000001');
assert.equal(updated.history[0].content, longMessage);

assert.match(studio, /init\.body\.length <= 131072/);
assert.match(server, /express\.json\(\{ limit: '24mb'/);
assert.ok(server.includes('<script defer src="/orbitx-memory-bridge-v1428.js?v=1.5.0-tombstone-conversation-rebind"></script>'), 'legacy v1428 page must retain its embedded bridge URL');
assert.ok(server.includes(`const memoryBridge = '<script src="/orbitx-memory-bridge-v1428.js?v=1.5.1-upload-nonblocking"></script>';`), 'v1495 page must use the updated non-blocking bridge URL');


assert.ok(plus.includes("document.createComment('ORBIT X image preview source')"));
assert.ok(!plus.includes("im.src=small.src"), 'uploaded image preview must not decode a second image');
assert.ok(imageStudio.includes('function zoom(view, image, alt)'));
assert.ok(imageStudio.includes('parent.insertBefore(placeholder, image)'));
assert.ok(!imageStudio.includes('function zoom(url, alt)'), 'generated image preview must reuse the loaded image');
assert.ok(studio.includes('const MAX_PREVIEW_CHARS = 512 * 1024'));
assert.ok(studio.includes('const CODE_BATCH_SIZE = 80'));
assert.ok(studio.includes('requestAnimationFrame(render)'));
assert.ok(studio.includes('file.text.length > MAX_PREVIEW_CHARS'));
assert.ok(studio.includes("setAttribute('sandbox', '')"));
assert.ok(!studio.includes("setAttribute('sandbox', 'allow-scripts')"));
assert.ok(!studio.includes('file.text.split('), 'file preview must not split the entire text into a large array');
assert.ok(studio.includes('new File([], file.name'), 'share capability detection must not copy the full file on preview open');
assert.ok(server.includes('<script src="/orbitx-image-studio.js?v=1.0.1-reuse-preview"></script>'));
assert.ok(server.includes('<script src="/orbitx-file-studio.js?v=1.0.4-safe-preview"></script>'));

console.log('[ORBIT X] attachment and preview protections passed: sequential uploads, large-body preservation, image-node reuse, chunked code rendering, bounded rich previews, and scriptless HTML sandbox.');
