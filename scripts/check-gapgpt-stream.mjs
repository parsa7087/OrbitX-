import assert from 'node:assert/strict';
import { consumeGapGPTStream, extractGapGPTDeltaText } from '../src/gapgpt-stream.js';

assert.equal(extractGapGPTDeltaText({ choices: [{ delta: { content: 'سلام' } }] }), 'سلام');
assert.equal(extractGapGPTDeltaText({ choices: [{ delta: { content: [{ type: 'text', text: 'جواب' }] } }] }), 'جواب');
assert.equal(extractGapGPTDeltaText({ choices: [{ delta: { reasoning_content: 'hidden reasoning' } }] }), '');

async function* fakeStream() {
  yield { id: 'chat-1', choices: [{ delta: { role: 'assistant' } }] };
  yield { id: 'chat-1', choices: [{ delta: { content: 'پاسخ ' } }] };
  yield { id: 'chat-1', choices: [{ delta: { content: 'سریع' } }] };
  yield { id: 'chat-1', choices: [{ delta: { content: [{ type: 'text', text: '!' }] } }] };
}

const seen = [];
const answer = await consumeGapGPTStream(fakeStream(), async (delta, chunk) => {
  seen.push({ delta, id: chunk.id });
});
assert.equal(answer, 'پاسخ سریع!');
assert.deepEqual(seen.map(item => item.delta), ['پاسخ ', 'سریع', '!']);
assert(seen.every(item => item.id === 'chat-1'));

let chunksRead = 0;
async function* cancellableStream() {
  yield { choices: [{ delta: { content: 'first' } }] };
  chunksRead++;
  yield { choices: [{ delta: { content: 'must not be read' } }] };
}
const partial = await consumeGapGPTStream(cancellableStream(), null, () => chunksRead > 0);
assert.equal(partial, 'first');

await assert.rejects(() => consumeGapGPTStream({}, null), /async iterable/);

console.log('GapGPT stream checks passed: text deltas, array content, no reasoning leakage, cancellation, and invalid stream handling.');
