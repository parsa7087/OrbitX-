import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readdir, readFile } from 'node:fs/promises';
import express from 'express';
import { Script } from 'node:vm';
import { mountOrbitPages } from '../src/pages.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pagesSource = await readFile(path.join(root, 'src/pages.js'), 'utf8');
assert.ok(pagesSource.includes('readLegacyV1357Html'));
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

// Parse, but never execute, all inline JavaScript in the reconstructed legacy page.
const scriptRe = /<script\\b([^>]*)>([\\s\\S]*?)<\\/script\\s*>/gi;
let scriptMatch, compiledScripts = 0;
while ((scriptMatch = scriptRe.exec(assembledSource))) {
  const attrs = scriptMatch[1] || '';
  const body = scriptMatch[2] || '';
  if (/\\bsrc\\s*=/.test(attrs) || !body.trim()) continue;
  const type = /\\btype\\s*=\\s*["']([^"']+)["']/i.exec(attrs)?.[1]?.toLowerCase() || '';
  if (type && !['text/javascript', 'application/javascript'].includes(type)) continue;
  new Script(body, { filename: 'ORBIT_X_v1357-inline-' + (compiledScripts + 1) + '.js' });
  compiledScripts++;
}
assert.ok(compiledScripts >= 200, 'expected at least 200 inline scripts to compile; found ' + compiledScripts);

for (const marker of [
  'function stripTrailingCalculatorOperators',
  'const ONLINE_TRANSLATION_ENTITIES=',
  'function isStrayCommentMarker',
  'b.replaceChildren(ico,label,count)',
  'function parseLegacyMeanValues'
]) assert.ok(assembledSource.includes(marker), 'assembled source is missing ' + marker);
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
    assert.ok(!html.includes('m=qn.match(/^(?:میانگین|متوسط|معدل|average|avg|mean|miangin)\\s+((?:-?\\d+(?:\\.\\d+)?\\s*)+)$/);'),
      route + ' must not return the nested repeated-number mean regexp');
  }
} finally {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
console.log('Legacy v1357 page hardening passed on v1357, v1358, and v1360 routes.');
