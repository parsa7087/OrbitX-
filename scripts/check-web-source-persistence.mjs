import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const [history, chatStore, sourceUi] = await Promise.all([
  readFile(new URL('../client/parts/v1495/part-063.txt', import.meta.url), 'utf8'),
  readFile(new URL('../client/parts/v1495/part-062.txt', import.meta.url), 'utf8'),
  readFile(new URL('../client/parts/v1495/part-065.txt', import.meta.url), 'utf8')
]);

const helperStart = history.indexOf('function mergeServerRestoredMessages(');
const helperEnd = history.indexOf("window.addEventListener('orbitx:server-conversation-restored'", helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, 'The pure local/Neon history merge helper must exist.');
const helperSource = history.slice(helperStart, helperEnd).trim();
const mergeServerRestoredMessages = vm.runInNewContext('(' + helperSource + ')');

const firstSources = JSON.stringify([
  { url: 'https://example.org/first', d: 'example.org', title: 'First source', snippet: 'First result' }
]);
const secondSources = JSON.stringify([
  { url: 'https://example.net/second', d: 'example.net', title: 'Second source', snippet: 'Second result' }
]);
const local = [
  { r: 'me', t: 'Find recent information about topic X' },
  { r: 'bot', t: 'The first answer', h: '12:01', s: firstSources },
  { r: 'me', t: 'Now compare topic Y' },
  { r: 'bot', t: 'The second answer', h: '12:03', s: secondSources }
];
const remote = [
  { role: 'user', content: 'Find recent information about topic X' },
  { role: 'assistant', content: 'The first answer' },
  { role: 'user', content: 'Now compare topic Y' },
  { role: 'assistant', content: 'The second answer' },
  { role: 'assistant', content: 'A later answer with no web search' }
];

const restored = mergeServerRestoredMessages(remote, local);
assert.equal(restored.length, 5, 'All server messages must remain in the restored history.');
assert.equal(restored[1].s, firstSources, 'First answer web sources must survive Neon restoration.');
assert.equal(restored[1].h, '12:01', 'Local message timing metadata must survive where available.');
assert.equal(restored[3].s, secondSources, 'Second answer web sources must stay attached to their own answer.');
assert.equal(restored[4].s, undefined, 'Sources must not bleed onto unrelated server messages.');

const duplicateLocal = [
  { r: 'bot', t: 'Same answer', s: firstSources },
  { r: 'bot', t: 'Same answer', s: secondSources }
];
const duplicateRemote = [
  { role: 'assistant', content: 'Same answer' },
  { role: 'assistant', content: 'Same answer' }
];
const duplicates = mergeServerRestoredMessages(duplicateRemote, duplicateLocal);
assert.equal(duplicates[0].s, firstSources, 'Repeated identical answers must consume local source metadata in order.');
assert.equal(duplicates[1].s, secondSources, 'Source metadata must be paired one-to-one for duplicate answers.');

const normalizedWhitespace = mergeServerRestoredMessages(
  [{ role: 'assistant', content: 'Answer with   normalized spaces' }],
  [{ r: 'bot', t: 'Answer with normalized spaces', s: firstSources }]
);
assert.equal(normalizedWhitespace[0].s, firstSources, 'Whitespace-only formatting differences must not detach sources.');

const wrongRole = mergeServerRestoredMessages(
  [{ role: 'user', content: 'Same text' }],
  [{ r: 'bot', t: 'Same text', s: firstSources }]
);
assert.equal(wrongRole[0].s, undefined, 'Sources must never migrate between user and assistant messages.');

assert.ok(history.includes('mergeServerRestoredMessages(detail.messages,current?.msgs)'), 'The Neon restore handler must merge remote messages with local metadata.');
assert.ok(history.includes('if(item.s)node.dataset.websrc=item.s;'), 'Restored assistant DOM nodes must receive saved source metadata.');
assert.ok(chatStore.includes("...(m.dataset.websrc?{s:m.dataset.websrc}:{})"), 'Local chat history must keep the web-source field.');
assert.ok(chatStore.includes('if(m.s)d.dataset.websrc=m.s;'), 'Opening an existing conversation must restore the source attribute.');
assert.ok(history.includes('if(item.s)node.dataset.websrc=item.s;'), 'Startup local-history fragment restoration must restore the source attribute.');
assert.ok(sourceUi.includes("if(!m?.dataset.websrc)return;"), 'The unchanged existing source-panel decorator must consume restored metadata.');

console.log('[ORBIT X] Web-source persistence checks passed: local/Neon history merge, duplicate-answer pairing, source isolation, local startup restore and conversation switching.');
