/* Guards the v1495 page against truncated or mis-joined parts.
 * In December 2026 the tail of part-060 was cut off by a bad upload: one inline script silently lost its end and the
 * next scripts (orb morph, performance) disappeared, yet every other check passed. This check joins the parts exactly
 * like src/pages.js does and requires that (1) every inline classic script compiles, (2) every <script> is closed,
 * and (3) the scripts that sit on part boundaries are present exactly once. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PART_COUNT = 70;
const html = Array.from({ length: PART_COUNT }, (_, i) =>
  readFileSync(path.join(root, 'client', 'parts', 'v1495', 'part-' + String(i + 1).padStart(3, '0') + '.txt'), 'utf8')).join('');

const opens = (html.match(/<script\b/gi) || []).length;
const closes = (html.match(/<\/script\b[^>]*>/gi) || []).length;
assert.equal(opens, closes, 'every <script> must have a matching </script> (opened ' + opens + ', closed ' + closes + ')');

const failures = [];
let compiled = 0;
const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script\b[^>]*>/gi;
for (let m; (m = re.exec(html));) {
  const attrs = m[1] || '';
  if (/\ssrc=|type="module"|application\/(ld\+)?json|importmap/.test(attrs)) continue;
  const id = (attrs.match(/id="([^"]+)"/) || [])[1] || '(no id)';
  try { new vm.Script(m[2], { filename: id }); compiled++; } catch (error) { failures.push(id + ': ' + error.message); }
}
assert.deepEqual(failures, [], 'inline scripts with syntax errors:\n  ' + failures.join('\n  '));
assert.ok(compiled >= 280, 'expected at least 280 inline scripts, found ' + compiled);

for (const id of ['orbitx-bot-look-v1348-js', 'orbitx-bot-perf-v1336-js', 'orbitx-bot-morph-v1337-js', 'orbitx-bot-robot3d-v1341-js']) {
  const count = (html.match(new RegExp('<script id="' + id + '"', 'g')) || []).length;
  assert.equal(count, 1, id + ' must appear exactly once (found ' + count + ')');
}
console.log('[ORBIT X] v1495 script integrity passed: ' + compiled + ' inline scripts compile, all <script> tags are closed.');
