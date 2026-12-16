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
  'memoryPersisted = await persistenceTask;',
  'compactGapGPTHistory'
]) assert(server.includes(marker), 'Missing GapGPT performance marker: ' + marker);

for (const marker of [
  'requestBody.stream=true',
  'text/event-stream',
  'gapgptFastPath?70',
  'const prepareGapgptRenderer=async()=>',
  'if(gapgptFastPath)await prepareGapgptRenderer();',
  'window.ORBITXMessageRenderer.render(out,body,true)',
  "out.dataset.src=body;out.dataset.fmt='1';out.classList.add('obot-rich-content');",
  "const alreadyRendered=el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===raw&&['ready','fallback'].includes(el.dataset.orbitxRenderState);"
]) assert(client.includes(marker), 'Missing GapGPT complete-render marker: ' + marker);

assert(client.includes("body=await orbitRemoteReply(q,{...extra,requestId:wait._rid})||'';"), 'GapGPT must collect the complete streamed response without a raw-delta UI callback.');
assert(!server.includes('max_tokens: wantsDeepThink ? 6144 : 4096'), 'The former oversized default token ceiling must be gone.');

assert(!server.includes('void persistenceTask;'), 'GapGPT assistant persistence must complete before the response is finalized.');
assert(server.includes('contextTask.catch(() => null)'), 'GapGPT context-read failures must not suppress user-message persistence.');
console.log('GapGPT performance checks passed: streamed transport, bounded prompt/output, complete Markdown/LaTeX rendering, metrics, and durable memory persistence before completion.');

assert(!client.includes('renderGapgptDelta'), 'GapGPT must not expose raw partial deltas to the UI.');
assert(!client.includes('gapgptPartialNode'), 'GapGPT must not create an unformatted preview message.');
assert(!client.includes('onDelta:'), 'GapGPT request must not install a raw-token UI callback.');
assert(client.indexOf('if(gapgptFastPath)await prepareGapgptRenderer();') < client.indexOf("out=add('bot','');"), 'The renderer must be ready before the final message is displayed.');
