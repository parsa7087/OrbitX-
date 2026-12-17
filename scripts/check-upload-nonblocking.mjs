'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');

const plus = fs.readFileSync('public/orbitx-v1495-parts/part-064.txt', 'utf8');
const memory = fs.readFileSync('public/orbitx-memory-bridge-v1428.js', 'utf8');
const studio = fs.readFileSync('public/orbitx-file-studio.js', 'utf8');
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
const chatEnd = memory.indexOf("return nativeFetch(input,init);", chatStart);
assert.ok(chatStart >= 0 && chatEnd > chatStart, 'chat fetch bridge must be present');
const chatBranch = memory.slice(chatStart, chatEnd);
assert.match(chatBranch, /readJSONStringField\(init\.body,'message'\)/);
assert.match(chatBranch, /appendJSONFields\(init\.body/);
assert.doesNotMatch(chatBranch, /JSON\.parse\(init\.body\)/);
assert.doesNotMatch(chatBranch, /JSON\.stringify\(payload\)/);

assert.match(studio, /init\.body\.length <= 131072/);
assert.match(server, /express\.json\(\{ limit: '24mb'/);

console.log('[ORBIT X] non-blocking attachment upload checks passed: sequential reads, aggregate size guard, lightweight chat-envelope update, and bounded file-studio inspection.');
