export function extractGapGPTDeltaText(chunk) {
  const content = chunk?.choices?.[0]?.delta?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map(part => typeof part?.text === 'string' ? part.text : '').join('');
  }
  return '';
}

export async function consumeGapGPTStream(stream, onDelta, shouldStop = () => false) {
  if (!stream || typeof stream[Symbol.asyncIterator] !== 'function') {
    throw new TypeError('GapGPT stream must be an async iterable.');
  }
  let answer = '';
  for await (const chunk of stream) {
    if (shouldStop()) break;
    const delta = extractGapGPTDeltaText(chunk);
    if (!delta) continue;
    answer += delta;
    if (typeof onDelta === 'function') await onDelta(delta, chunk);
  }
  return answer;
}
