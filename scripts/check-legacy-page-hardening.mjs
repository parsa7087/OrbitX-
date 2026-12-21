import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readdir, readFile } from 'node:fs/promises';
import express from 'express';
import { Script } from 'node:vm';
import { mountOrbitPages } from '../src/pages.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pagesSource = await readFile(path.join(root, 'src/pages.js'), 'utf8');
const serverSource = await readFile(path.join(root, 'server.js'), 'utf8');
assert.ok(pagesSource.includes('readLegacyV1357Html'));
assert.ok(pagesSource.includes("app.get('/ORBIT_X_v1325_bot_gemini_motion.html'"),
  'the historical v1325 URL must remain served by its server-side page route');
assert.ok(pagesSource.includes("'client', 'parts', 'v1346'"),
  'the v1325 URL must be assembled from the maintained, hardened v1346 source parts');
const pageRouteMount = serverSource.indexOf('mountOrbitPages(app, { __dirname });');
const staticPublicMount = serverSource.indexOf("app.use(express.static(path.join(__dirname, 'public')");
assert.ok(pageRouteMount >= 0 && staticPublicMount > pageRouteMount,
  'the server-side legacy route must take precedence over static public files');
await assert.rejects(
  readFile(path.join(root, 'public', 'ORBIT_X_v1325_bot_gemini_motion.html')),
  { code: 'ENOENT' },
  'the obsolete, unserved monolithic v1325 HTML copy must not remain in public/'
);
assert.ok(!pagesSource.includes("public', 'ORBIT_X_v1357.html'"),
  'the removed monolithic snapshot must not be referenced by page routes');

const fragmentsDir = path.join(root, 'legacy-pages', 'v1357-fragments');
await assert.rejects(
  readdir(path.join(root, 'public', 'orbitx-v1357-fragments')),
  { code: 'ENOENT' },
  'legacy HTML fragments must not be web-accessible under public/'
);
const fragmentNames = (await readdir(fragmentsDir)).filter(name => /^part-\d{2}\.html$/.test(name)).sort();
assert.equal(fragmentNames.length, 9, 'the legacy page must remain in nine source HTML fragments');
const fragmentPrefix = '<!doctype html><html><head></head><body><!-- ORBIT-X-LEGACY-FRAGMENT:START -->\n';
const fragmentSuffix = '\n<!-- ORBIT-X-LEGACY-FRAGMENT:END --></body></html>';
const rawParts = await Promise.all(fragmentNames.map(async name => {
  const part = await readFile(path.join(fragmentsDir, name), 'utf8');
  assert.ok(part.startsWith(fragmentPrefix) && part.endsWith(fragmentSuffix), name + ' wrapper must be intact');
  return part.slice(fragmentPrefix.length, -fragmentSuffix.length);
}));
const assembledSource = rawParts.join('');
assert.ok(assembledSource.length > 5_000_000, 'the full legacy page source must be preserved');

// Extract script elements with a small HTML-token scanner. HTML end tags may
// legally contain whitespace and ignored attributes (for example </script\t\n data-x>),
// so a simplified closing-tag regexp is not a safe parser.
function isHtmlSpace(char) {
  const code = String(char || '').charCodeAt(0);
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d || code === 0x0c;
}
function findHtmlTagEnd(source, start) {
  let quote = '';
  for (let i = start; i < source.length; i++) {
    const char = source[i];
    if (quote) {
      if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '>') return i + 1;
  }
  return -1;
}
function findRawTextClose(source, lowerSource, tagName, from) {
  const marker = '</' + tagName;
  let index = from;
  while ((index = lowerSource.indexOf(marker, index)) !== -1) {
    const next = lowerSource[index + marker.length] || '';
    if (next === '>' || next === '/' || isHtmlSpace(next)) return index;
    index += marker.length;
  }
  return -1;
}
function readAttribute(attrs, wantedName) {
  let index = 0;
  while (index < attrs.length) {
    while (index < attrs.length && (isHtmlSpace(attrs[index]) || attrs[index] === '/')) index++;
    const nameStart = index;
    while (index < attrs.length &&
      !isHtmlSpace(attrs[index]) && attrs[index] !== '/' &&
      attrs[index] !== '=' && attrs[index] !== '>') index++;
    if (index === nameStart) { index++; continue; }
    const name = attrs.slice(nameStart, index).toLowerCase();
    while (index < attrs.length && isHtmlSpace(attrs[index])) index++;
    let value = '';
    if (attrs[index] === '=') {
      index++;
      while (index < attrs.length && isHtmlSpace(attrs[index])) index++;
      const quote = attrs[index] === '"' || attrs[index] === "'" ? attrs[index++] : '';
      const valueStart = index;
      if (quote) {
        while (index < attrs.length && attrs[index] !== quote) index++;
        value = attrs.slice(valueStart, index);
        if (attrs[index] === quote) index++;
      } else {
        while (index < attrs.length && !isHtmlSpace(attrs[index]) && attrs[index] !== '>') index++;
        value = attrs.slice(valueStart, index);
      }
    }
    if (name === wantedName) return { found: true, value };
  }
  return { found: false, value: '' };
}
function compileInlineScripts(source) {
  const lowerSource = source.toLowerCase();
  const rawTextTags = new Set(['style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes']);
  const compiled = [];
  let cursor = 0;
  while (cursor < source.length) {
    const tagStart = source.indexOf('<', cursor);
    if (tagStart < 0) break;
    if (source.startsWith('<!--', tagStart)) {
      const commentEnd = source.indexOf('-->', tagStart + 4);
      if (commentEnd < 0) throw new Error('Unclosed HTML comment in legacy source.');
      cursor = commentEnd + 3;
      continue;
    }
    let nameStart = tagStart + 1;
    let closing = false;
    if (source[nameStart] === '/') { closing = true; nameStart++; }
    const nameEnd = (() => {
      let i = nameStart;
      while (i < source.length) {
        const char = source[i];
        if (isHtmlSpace(char) || char === '/' || char === '>' || char === '<') break;
        i++;
      }
      return i;
    })();
    if (nameEnd === nameStart) { cursor = tagStart + 1; continue; }
    const tagName = lowerSource.slice(nameStart, nameEnd);
    const openEnd = findHtmlTagEnd(source, nameEnd);
    if (openEnd < 0) throw new Error('Unclosed HTML tag in legacy source: ' + tagName);
    if (!closing && tagName === 'script') {
      const closeStart = findRawTextClose(source, lowerSource, 'script', openEnd);
      if (closeStart < 0) throw new Error('Unclosed script element in legacy source.');
      const closeEnd = findHtmlTagEnd(source, closeStart + 2);
      if (closeEnd < 0) throw new Error('Malformed script closing tag in legacy source.');
      const attrs = source.slice(nameEnd, openEnd - 1);
      const body = source.slice(openEnd, closeStart);
      const srcAttr = readAttribute(attrs, 'src');
      const typeAttr = readAttribute(attrs, 'type');
      const type = typeAttr.found ? typeAttr.value.trim().toLowerCase() : '';
      if (!srcAttr.found && body.trim() &&
          (!type || type === 'text/javascript' || type === 'application/javascript')) {
        compiled.push(body);
      }
      cursor = closeEnd;
      continue;
    }
    if (!closing && rawTextTags.has(tagName)) {
      const closeStart = findRawTextClose(source, lowerSource, tagName, openEnd);
      if (closeStart < 0) throw new Error('Unclosed raw-text element in legacy source: ' + tagName);
      const closeEnd = findHtmlTagEnd(source, closeStart + 2);
      if (closeEnd < 0) throw new Error('Malformed raw-text closing tag in legacy source: ' + tagName);
      cursor = closeEnd;
      continue;
    }
    cursor = openEnd;
  }
  return compiled;
}
const oddScriptEnd = '</script' + String.fromCharCode(0x09, 0x0a) + ' data-x>';
const parserRegression = compileInlineScripts('<script>globalThis.probe = 1;' + oddScriptEnd);
assert.equal(parserRegression.length, 1, 'script end tags with whitespace and ignored attributes must be recognized');
let compiledScripts = 0;
for (const body of compileInlineScripts(assembledSource)) {
  new Script(body, { filename: 'ORBIT_X_v1357-inline-' + (compiledScripts + 1) + '.js' });
  compiledScripts++;
}

for (const marker of [
  'function stripTrailingCalculatorOperators',
  'const ONLINE_TRANSLATION_ENTITIES=',
  'function isStrayCommentMarker',
  'b.replaceChildren(ico,label,count)',
  'function parseLegacyMeanValues'
]) assert.ok(assembledSource.includes(marker), 'assembled source is missing ' + marker);

const areaCompareStart = assembledSource.indexOf('const r=a/ref.a,nm=T(ref.fa,ref.e);');
const areaCompareEnd = assembledSource.indexOf('S.cmp.replaceChildren', areaCompareStart);
assert.ok(areaCompareStart >= 0 && areaCompareEnd > areaCompareStart,
  'legacy area comparison must create its emphasized label with DOM text nodes');
assert.ok(!assembledSource.slice(areaCompareStart, areaCompareEnd + 120).includes('S.cmp.innerHTML='),
  'legacy area comparison must not parse dynamic text as HTML');
const anatomyStart = assembledSource.indexOf('function anatomy(info){');
const anatomyEnd = assembledSource.indexOf('if(key===S.key)return;', anatomyStart);
assert.ok(anatomyStart >= 0 && anatomyEnd > anatomyStart,
  'legacy geometry explanation must keep its DOM construction block');
const anatomySource = assembledSource.slice(anatomyStart, anatomyEnd);
assert.ok(anatomySource.includes('S.anatT.replaceChildren(equation,explanation)'),
  'legacy geometry explanation must use textContent-backed nodes');
assert.ok(!anatomySource.includes('S.anatT.innerHTML='),
  'legacy geometry explanation must not reinterpret dynamic text as HTML');
for (const marker of [
  'const shorter=candidate.replace(',
  "function decode(value){return String(value||'').replace(/&amp;/g",
  'const marker=/',
  'marker.test(value)',
  'b.innerHTML=\'<span class="hx-fi"',
  '((?:-?\\d+(?:\\.\\d+)?\\s*)+)'
]) assert.ok(!assembledSource.includes(marker), 'assembled source retained unsafe pattern: ' + marker);

const app = express();
mountOrbitPages(app, { __dirname: root });

const server = await new Promise(resolve => {
  const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
});
try {
  const base = 'http://127.0.0.1:' + server.address().port;
  const v1325Response = await fetch(base + '/ORBIT_X_v1325_bot_gemini_motion.html');
  assert.equal(v1325Response.status, 200, 'the historical v1325 URL must remain served');
  assert.match(v1325Response.headers.get('content-type') || '', /text\/html/i);
  const v1325Html = await v1325Response.text();
  for (const marker of [
    'function stripTrailingCalculatorOperators',
    'const ONLINE_TRANSLATION_ENTITIES=',
    'function isStrayCommentMarker',
    'b.replaceChildren(ico,label,count)',
    'function parseMeanValues'
  ]) assert.ok(v1325Html.includes(marker), 'v1325 route is missing hardened source: ' + marker);
  for (const marker of [
    'const shorter=candidate.replace(',
    "function decode(value){return String(value||'').replace(/&amp;/g",
    'const marker=/',
    'marker.test(value)',
    String.raw`b.innerHTML='<span class="hx-fi"`,
    String.raw`m=qn.match(/^(?:میانگین|متوسط|معدل|average|avg|mean|miangin)\s+((?:-?\d+(?:\.\d+)?\s*)+)$/);`
  ]) assert.ok(!v1325Html.includes(marker), 'v1325 route returned an obsolete unsafe pattern: ' + marker);

  for (const route of ['/ORBIT_X_v1357.html', '/ORBIT_X_v1358.html', '/ORBIT_X_v1360.html']) {
    const response = await fetch(base + route);
    assert.equal(response.status, 200, route + ' must continue to be served');
    assert.match(response.headers.get('content-type') || '', /text\/html/i);
    const html = await response.text();

    assert.ok(html.includes('function stripTrailingCalculatorOperators'),
      route + ' must use the bounded calculator suffix scanner');
    assert.ok(!html.includes('const shorter=candidate.replace('),
      route + ' must not return the old nested-quantifier suffix regexp');
    assert.ok(html.includes('ONLINE_TRANSLATION_ENTITIES'),
      route + ' must use the one-pass HTML entity decoder');
    assert.ok(!html.includes("function decode(value){return String(value||'').replace(/&amp;/g"),
      route + ' must not return the chained entity decoder');
    assert.ok(html.includes('function isStrayCommentMarker'),
      route + ' must use literal marker detection');
    assert.ok(!html.includes('const marker=/^\\s*(?:<\\s*--|<!--|-->)\\s*$/;'),
      route + ' must not return the HTML-like marker regexp');
    assert.ok(html.includes('b.replaceChildren(ico,label,count)'),
      route + ' must render history-filter labels/counts with DOM text nodes');
    assert.ok(!html.includes('b.innerHTML=\'<span class="hx-fi"'),
      route + ' must not return the history-filter text-to-HTML sink');
    assert.ok(html.includes('function parseLegacyMeanValues'),
      route + ' must use the bounded mean input parser');
    assert.ok(html.includes('S.cmp.replaceChildren(document.createTextNode(lead),bold,document.createTextNode(tail))'),
      route + ' must render area comparison text without innerHTML');
    assert.ok(html.includes('S.anatT.replaceChildren(equation,explanation)'),
      route + ' must render geometry explanation with textContent-backed nodes');
    assert.ok(!html.includes('S.cmp.innerHTML=') && !html.includes('S.anatT.innerHTML='),
      route + ' must not reinterpret dynamic area text as HTML');
    assert.ok(!html.includes('m=qn.match(/^(?:میانگین|متوسط|معدل|average|avg|mean|miangin)\\s+((?:-?\\d+(?:\\.\\d+)?\\s*)+)$/);'),
      route + ' must not return the nested repeated-number mean regexp');
  }
} finally {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
console.log('Legacy page hardening passed: v1325 route plus v1357, v1358, and v1360 routes; obsolete public copies absent.');
