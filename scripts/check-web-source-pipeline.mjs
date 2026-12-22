import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const [client, chatRuntime, sourceUi, chatHistory, actionToolbar, plusUi, server, packageText] = await Promise.all([
  readFile(new URL('../client/parts/v1495/part-065.txt', import.meta.url), 'utf8'),
  readFile(new URL('../client/parts/v1495/part-060.txt', import.meta.url), 'utf8'),
  readFile(new URL('../client/parts/v1495/part-065.txt', import.meta.url), 'utf8'),
  readFile(new URL('../client/parts/v1495/part-062.txt', import.meta.url), 'utf8'),
  readFile(new URL('../client/parts/v1495/part-061.txt', import.meta.url), 'utf8'),
  readFile(new URL('../client/parts/v1495/part-064.txt', import.meta.url), 'utf8'),
  readFile(new URL('../server.js', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8')
]);

const start = client.indexOf('function normalize(data,answer){');
const end = client.indexOf('\nfunction demo(q){', start);
assert.ok(start >= 0 && end > start, 'The active source normalizer must exist in v1495 part 065.');
const normalizerSource = client.slice(start, end);
const normalize = vm.runInNewContext(
  '(()=>{const str=(v,n)=>typeof v===\'string\'?v.trim().slice(0,n):\'\';return (' + normalizerSource + ');})()',
  { URL }
);

const normalized = normalize({
  webSources: [
    {
      title: 'Official documentation',
      url: 'https://developers.cloudflare.com/ai-gateway/',
      description: 'Documentation describing the search integration.',
      lastModifiedDate: '2026-12-21'
    },
    {
      title: 'Duplicate result',
      url: 'https://developers.cloudflare.com/ai-gateway/',
      description: 'This duplicate must be removed.'
    },
    {
      title: 'Unsafe result',
      url: 'javascript:alert(1)',
      description: 'Unsafe schemes must never become source links.'
    }
  ]
});
assert.equal(normalized.length, 1, 'Backend webSources must be recognized, with duplicate and unsafe links removed.');
assert.equal(normalized[0].url, 'https://developers.cloudflare.com/ai-gateway/');
assert.equal(normalized[0].d, 'developers.cloudflare.com');
assert.equal(normalized[0].title, 'Official documentation');
assert.equal(normalized[0].snippet, 'Documentation describing the search integration.');
assert.equal(normalized[0].date, '2026-12-21', 'Cloudflare lastModifiedDate must reach the source card.');

const legacy = normalize({ sources: [{ title: 'Legacy citation', url: 'https://example.org/article', snippet: 'Legacy payload remains supported.' }] });
assert.equal(legacy.length, 1, 'Existing sources/citations payload formats must remain supported.');
assert.equal(legacy[0].title, 'Legacy citation');

assert.ok(chatRuntime.includes('window.orbitxSources?.normalize(data,answer)'), 'The live chat response must pass through the shared source normalizer.');
assert.ok(chatRuntime.includes('if(sources.length&&out)out.dataset.websrc=JSON.stringify(sources);'), 'Normalized sources must be attached to the assistant message.');
assert.ok(sourceUi.includes("if(!m?.dataset.websrc)return;"), 'The source panel must read the assistant message source metadata.');
assert.ok(sourceUi.includes("el('button','ox-src')"), 'The existing sources button/modal UI must remain active.');
assert.ok(sourceUi.includes('window.orbitxSources=Object.freeze({normalize,demo,close})'), 'The normalizer must remain exported for the chat runtime.');
assert.ok(chatHistory.includes("m.dataset.websrc?{s:m.dataset.websrc}:{}"), 'Chat history must preserve source metadata.');
assert.ok(actionToolbar.includes('bar._m=msg'), 'The answer toolbar must retain the owning message for source decoration.');
assert.ok(plusUi.includes("['web_search','🌐 جستجو در وب'"), 'The web-search tool must remain available in the plus panel.');
assert.ok(plusUi.includes("tools.has(id)?tools.delete(id):tools.add(id)"), 'The plus panel must preserve tool selection toggling.');
assert.ok(plusUi.includes('tools:[...tools]'), 'Selected tools must be forwarded into the chat request.');

assert.ok(server.includes("async function cloudflareWebSearch(query)"), 'The server-side Exa web-search connector must remain available.');
assert.ok(server.includes("provider: 'exa'") && server.includes("byokAlias: 'default'"), 'The existing Exa provider and BYOK alias must remain unchanged.');
assert.ok(server.includes('webSources: webSearchResults.slice(0, 5)'), 'The server must return normalized web search results in webSources.');
assert.ok(server.includes('webSources: webSources.slice(0, 5)'), 'The Gemini path must also return webSources.');
assert.ok(JSON.parse(packageText).scripts.check.includes('node scripts/check-web-source-pipeline.mjs'), 'The source-pipeline regression test must be part of the production check suite.');

console.log('[ORBIT X] Web-search source pipeline checks passed: backend webSources parsing, metadata mapping, safe URL filtering, legacy citations, UI wiring, tool selection, and history persistence.');
