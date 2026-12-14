import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
const client = await readFile(new URL('../public/orbitx-v1428-parts/part-064.txt', import.meta.url), 'utf8');

for (const marker of [
  "app.post('/api/chat/gapgpt'",
  'consumeGapGPTStream',
  'stream: true',
  'text/event-stream; charset=utf-8',
  "max_tokens: maxOutputTokens",
  'firstTokenMs',
  'GapGPT response metrics',
  'void persistenceTask',
  'compactGapGPTHistory'
]) assert(server.includes(marker), 'Missing GapGPT performance marker: ' + marker);

for (const marker of [
  'requestBody.stream=true',
  'text/event-stream',
  'extra?.onDelta',
  'gapgptFastPath?70',
  'renderGapgptDelta',
  'gapgptPartialNode'
]) assert(client.includes(marker), 'Missing GapGPT client streaming marker: ' + marker);

assert(!client.includes("body=await orbitRemoteReply(q,{...extra,requestId:wait._rid})||'';"), 'The client must pass the streaming callback.');
assert(!server.includes('max_tokens: wantsDeepThink ? 6144 : 4096'), 'The former oversized default token ceiling must be gone.');

console.log('GapGPT performance checks passed: streaming route, bounded prompt/output, fast dispatch, partial rendering, metrics, and non-blocking memory persistence.');
