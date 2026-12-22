import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [suffixPart, translationPart, markerPart, historyPart, meanPart, legacySuffixPart, legacyTranslationPart, legacyMarkerPart, legacyHistoryPart, legacyMeanPart, fileStudio, imageStudio, renderer, ttsCheck, server, legacyAreaPart] =
  await Promise.all([
    read('client/parts/v1495/part-027.txt'),
    read('client/parts/v1495/part-033.txt'),
    read('client/parts/v1495/part-043.txt'),
    read('client/parts/v1495/part-044.txt'),
    read('client/parts/v1495/part-056.txt'),
    read('client/parts/v1346/part-01.txt'),
    read('client/parts/v1346/part-02.txt'),
    read('client/parts/v1346/part-04.txt'),
    read('client/parts/v1346/part-04.txt'),
    read('client/parts/v1346/part-05.txt'),
    read('public/orbitx-file-studio.js'),
    read('public/orbitx-image-studio.js'),
    read('public/orbitx-message-renderer.js'),
    read('scripts/check-v1428-integration.mjs'),
    read('server.js'),
    read('legacy-pages/v1357-fragments/part-06.html')
  ]);

function extractFunction(source, name) {
  const pattern = new RegExp('function\\s+' + name + '\\s*\\([^)]*\\)\\s*\\{');
  const match = pattern.exec(source);
  assert.ok(match, name + ' helper must exist');
  let depth = 1;
  let quote = '';
  let escaped = false;
  for (let i = match.index + match[0].length; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return source.slice(match.index, i + 1);
  }
  throw new Error('Unclosed helper: ' + name);
}
function evaluateFunction(source, name, globals = {}) {
  const sandbox = { ...globals };
  vm.runInNewContext(extractFunction(source, name) + '\nglobalThis.__fn = ' + name + ';', sandbox);
  return sandbox.__fn;
}

// The original nested-quantifier suffix matcher is gone; verify the replacement's behaviour.
assert.ok(suffixPart.includes('stripTrailingCalculatorOperators(candidate)'));
assert.ok(!suffixPart.includes('const shorter=candidate.replace('));
const stripSuffix = evaluateFunction(suffixPart, 'stripTrailingCalculatorOperators');
for (const [input, expected] of [
  ['2 + ', '2'], ['2 + mod', '2'], ['2mod', '2'], ['2 MOD   ', '2'],
  ['2 + * /', '2'], ['2modx', '2modx'], ['  2 ^  ', '2']
]) assert.equal(stripSuffix(input), expected, 'suffix stripping: ' + input);
const adversarial = '1' + ' +'.repeat(12000) + '  ';
const started = Date.now();
assert.equal(stripSuffix(adversarial), '1');
assert.ok(Date.now() - started < 250, 'suffix scanner should remain bounded on long operator input');
assert.ok(legacySuffixPart.includes('stripTrailingCalculatorOperators(candidate)'));
assert.ok(!legacySuffixPart.includes('const shorter=candidate.replace('));
const legacyStripSuffix = evaluateFunction(legacySuffixPart, 'stripTrailingCalculatorOperators');
for (const [input, expected] of [['3 + ', '3'], ['3 mod', '3'], ['4 * / ', '4']]) {
  assert.equal(legacyStripSuffix(input), expected, 'legacy suffix stripping: ' + input);
}

// Mean parsing now validates individually-bounded numeric tokens, rather than a nested repeated group.
assert.ok(meanPart.includes('function parseMeanValues(query)'));
assert.ok(meanPart.includes('tokens.length>256'));
const meanHelper = extractFunction(meanPart, 'parseMeanValues');
const meanSandbox = { NUM: /^-?\d+(?:\.\d+)?$/ };
vm.runInNewContext(meanHelper + '\nglobalThis.__parseMean = parseMeanValues;', meanSandbox);
assert.deepEqual(Array.from(meanSandbox.__parseMean('average 1 2.5 -4')), [1, 2.5, -4]);
assert.equal(meanSandbox.__parseMean('mean 1'), null);
assert.equal(meanSandbox.__parseMean('mean 1 two'), null);
assert.equal(meanSandbox.__parseMean('mean 1 Infinity'), null);
assert.equal(meanSandbox.__parseMean('mean ' + Array.from({length:257}, () => '1').join(' ')), null);
assert.ok(legacyMeanPart.includes('function parseMeanValues(query)'));
assert.ok(!legacyMeanPart.includes('((?:-?\\d+(?:\\.\\d+)?\\s*)+)'));
const legacyMeanHelper = extractFunction(legacyMeanPart, 'parseMeanValues');
const legacyMeanSandbox = { NUM: meanSandbox.NUM };
vm.runInNewContext(legacyMeanHelper + String.fromCharCode(10) + 'globalThis.__parseMean = parseMeanValues;', legacyMeanSandbox);
assert.deepEqual(Array.from(legacyMeanSandbox.__parseMean('mean 2 4.5')), [2, 4.5]);
assert.equal(legacyMeanSandbox.__parseMean('mean 2 one'), null);

// Translation entities are decoded in one pass, so nested entities cannot cascade.
const decoderStart = translationPart.indexOf('const ONLINE_TRANSLATION_ENTITIES=');
const decoderEnd = translationPart.indexOf('function applyTarget', decoderStart);
assert.ok(decoderStart >= 0 && decoderEnd > decoderStart);
const decoderSandbox = {};
vm.runInNewContext(translationPart.slice(decoderStart, decoderEnd) + '\nglobalThis.__decode = decode;', decoderSandbox);
assert.equal(decoderSandbox.__decode('&amp;lt;'), '&lt;');
assert.equal(decoderSandbox.__decode('&amp;amp;'), '&amp;');
assert.equal(decoderSandbox.__decode('&lt;'), '<');
assert.equal(decoderSandbox.__decode('A &amp; B'), 'A & B');
const legacyDecoderStart = legacyTranslationPart.indexOf('const ONLINE_TRANSLATION_ENTITIES=');
const legacyDecoderEnd = legacyTranslationPart.indexOf('function applyTarget', legacyDecoderStart);
assert.ok(legacyDecoderStart >= 0 && legacyDecoderEnd > legacyDecoderStart);
const legacyDecoderSandbox = {};
vm.runInNewContext(legacyTranslationPart.slice(legacyDecoderStart, legacyDecoderEnd) + String.fromCharCode(10) + 'globalThis.__decode = decode;', legacyDecoderSandbox);
assert.equal(legacyDecoderSandbox.__decode('&amp;lt;'), '&lt;');
assert.equal(legacyDecoderSandbox.__decode('&amp;amp;'), '&amp;');

// Stray markers are literal DOM text checks, not HTML-filtering regexes.
const isMarker = evaluateFunction(markerPart, 'isStrayCommentMarker');
assert.ok(!markerPart.includes('const marker='));
assert.ok(!markerPart.includes('marker.test(value)'));
assert.equal(isMarker(' <!-- '), true);
assert.equal(isMarker('-->'), true);
assert.equal(isMarker('<  --'), true);
assert.equal(isMarker('<script>'), false);
assert.equal(isMarker('text<!--comment-->'), false);
const legacyIsMarker = evaluateFunction(legacyMarkerPart, 'isStrayCommentMarker');
assert.ok(!legacyMarkerPart.includes('const marker='));
assert.equal(legacyIsMarker(' <!-- '), true);
assert.equal(legacyIsMarker('<script>'), false);

// History button label/count content is inserted as text nodes.
const buildStart = historyPart.indexOf('function build(){');
const buildEnd = historyPart.indexOf('function place(', buildStart);
assert.ok(buildStart >= 0 && buildEnd > buildStart);
const buildSource = historyPart.slice(buildStart, buildEnd);
assert.doesNotMatch(buildSource, /\.innerHTML\s*=/);
assert.ok(buildSource.includes('document.createElementNS'));
assert.ok(buildSource.includes('heading.textContent=t[k][0]'));
assert.ok(buildSource.includes('sub.textContent=t[k][1]'));
assert.ok(buildSource.includes('count.textContent=cnt'));
assert.ok(buildSource.includes('b.replaceChildren(ico,label,count)'));
const legacyBuildStart = legacyHistoryPart.indexOf('function build(){');
const legacyBuildEnd = legacyHistoryPart.indexOf('function place(', legacyBuildStart);
assert.ok(legacyBuildStart >= 0 && legacyBuildEnd > legacyBuildStart);
const legacyBuildSource = legacyHistoryPart.slice(legacyBuildStart, legacyBuildEnd);
assert.doesNotMatch(legacyBuildSource, /\\.innerHTML\\s*=/);
assert.ok(legacyBuildSource.includes('document.createElementNS'));
assert.ok(legacyBuildSource.includes('count.textContent=cnt'));
assert.ok(legacyBuildSource.includes('b.replaceChildren(ico,label,count)'));

// File-studio Markdown links must be parsed, credential-free absolute HTTP(S) URLs.
const safeHref = evaluateFunction(fileStudio, 'safeHttpHref', { URL });
assert.equal(safeHref('https://example.com/a?b=1'), 'https://example.com/a?b=1');
assert.equal(safeHref('http://example.com'), 'http://example.com/');
for (const bad of ['javascript:alert(1)', 'data:text/html,<svg>', '//example.com', 'https://u:p@example.com']) {
  assert.equal(safeHref(bad), null, 'unsafe URL must be rejected: ' + bad);
}
assert.ok(!fileStudio.includes('a.href = x.slice(i + 2, -1)'));
const htmlPreviewStart = fileStudio.indexOf("function previewHtml(file, ctx) {");
const htmlPreviewEnd = fileStudio.indexOf("\n  const PREVIEW =", htmlPreviewStart);
assert.ok(htmlPreviewStart >= 0 && htmlPreviewEnd > htmlPreviewStart);
const htmlPreview = fileStudio.slice(htmlPreviewStart, htmlPreviewEnd);
assert.ok(fileStudio.includes("const CSP_STATIC = \"default-src 'none'; script-src 'none'; connect-src 'none';"),
  'HTML previews must default to a deny-by-default CSP with scripts and network connections disabled');
assert.ok(fileStudio.includes("const CSP_LIVE = \"default-src 'none'; script-src 'unsafe-inline' "),
  'script execution may only use the explicitly selected isolated preview policy');
assert.ok(htmlPreview.includes("const live = !!ctx.state.run"),
  'HTML scripts must remain disabled until the explicit Run scripts action is selected');
assert.ok(htmlPreview.includes("frame.setAttribute('sandbox', live ? 'allow-scripts' : '')"),
  'the iframe must have an empty sandbox by default and may receive allow-scripts only when explicitly enabled');
assert.ok(!htmlPreview.includes('allow-same-origin') && !htmlPreview.includes('allow-top-navigation') && !htmlPreview.includes('allow-popups'),
  'the isolated HTML preview must never gain same-origin, top-navigation, or popup permissions');
assert.ok(htmlPreview.includes("frame.setAttribute('referrerpolicy', 'no-referrer')"),
  'HTML previews must not send a referrer');
assert.ok(htmlPreview.includes("new Blob([doc], { type: 'text/html;charset=utf-8' })"),
  'the preview document must be loaded through an isolated Blob URL');
assert.ok(htmlPreview.includes("frame.src = url"),
  'the iframe must navigate to its Blob URL rather than assigning untrusted source to srcdoc');
assert.ok(!fileStudio.includes('.srcdoc'),
  'untrusted HTML must never be assigned to an iframe srcdoc sink');
assert.ok(htmlPreview.includes("dispose() { if (url) URL.revokeObjectURL(url); url = null; }"),
  'the preview Blob URL must be revoked when its preview is disposed');
assert.ok(fileStudio.includes('cur?.dispose?.(); cur = null;'),
  'switching preview/code tabs must dispose the previous preview and revoke its Blob URL');


// Image marker hydration may inspect the original source, but must never copy DOM text
// back into the renderer-owned data-orbit-raw property (the rich-HTML renderer sink).
const imageHydrate = extractFunction(imageStudio, 'hydrate');
assert.ok(imageHydrate.includes("typeof message.dataset.orbitRaw === 'string'"),
  'image hydration must prefer the original renderer-owned source when available');
assert.ok(imageHydrate.includes('message.dataset.src ?? message.textContent'),
  'legacy image markers must remain discoverable when no renderer source is present');
assert.ok(imageHydrate.includes("MARK.exec(raw || '')"),
  'image marker detection must remain functional');
assert.ok(!imageHydrate.includes('message.dataset.orbitRaw = raw'),
  'DOM-derived image text must not be assigned to the renderer-owned HTML source');
assert.ok(imageStudio.includes("message.dataset.orbitRaw = caption + ' ⟦oximg:' + id + '⟧';"),
  'newly generated image messages must keep their original, app-created raw source');
assert.ok(imageStudio.includes('message.dataset.src = strip(raw)'));
assert.ok(renderer.includes('new window.markdownit({html:false,linkify:false'));
assert.ok(renderer.includes('trust:false'));
assert.ok(!imageStudio.includes('.innerHTML') && !imageStudio.includes('insertAdjacentHTML'));

// The served v1357 area tool must render all data-derived comparison labels as text nodes.
assert.ok(legacyAreaPart.includes('function renderSafeCompare('));
assert.ok(!legacyAreaPart.includes('S.cmp.innerHTML='));
assert.ok(!legacyAreaPart.includes('S.anatT.innerHTML='));
assert.ok(legacyAreaPart.includes('S.anatT.replaceChildren(title,details)'));
const safeDomDocument = {
  createElement(tag) { return { nodeType: 1, tagName: String(tag).toUpperCase(), textContent: '' }; },
  createTextNode(value) { return { nodeType: 3, textContent: String(value) }; }
};
const renderSafeCompare = evaluateFunction(legacyAreaPart, 'renderSafeCompare', { document: safeDomDocument });
const compareTarget = { nodes: [], replaceChildren(...nodes) { this.nodes = nodes; } };
const hostileCompareText = '<img src=x onerror=alert(1)>';
renderSafeCompare(compareTarget, 'before ', hostileCompareText, ' after');
assert.equal(compareTarget.nodes.length, 3);
assert.equal(compareTarget.nodes[0].nodeType, 3);
assert.equal(compareTarget.nodes[1].tagName, 'B');
assert.equal(compareTarget.nodes[1].textContent, hostileCompareText,
  'HTML-looking content must remain literal text inside the emphasis node');
assert.equal(compareTarget.nodes[2].nodeType, 3);
assert.ok(legacyAreaPart.includes('title.textContent='));
assert.ok(legacyAreaPart.includes('details.textContent='));

// The source-check uses an exact fetch-call regexp, not URL substring matching.
assert.ok(ttsCheck.includes('if(!/fetch\\('));
assert.ok(!ttsCheck.includes('ttsImplementation.includes("https://generativelanguage.googleapis.com'));

// Helmet report-only policy remains enabled; it is not disabled and not enforced.
assert.ok(server.includes('reportOnly: true'));
assert.ok(server.includes("'report-to': ['csp']"));
assert.ok(server.includes("'report-uri': [CSP_REPORT_PATH]"));
assert.ok(!server.includes('contentSecurityPolicy: false'));

console.log('CodeQL high-alert regression checks passed: safe DOM construction, parsed URLs, single-pass decode, bounded parsers, and Helmet CSP report-only.');
