import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const rendererSource = await readFile(
  new URL('../public/orbitx-latex-document-renderer.js', import.meta.url),
  'utf8'
);
const window = {};
vm.runInNewContext(rendererSource, { window });

assert.equal(typeof window.ORBITXLatexDocument?.preprocess, 'function',
  'LaTeX document preprocessor must be exposed');

const backslash = String.fromCharCode(92);
const escapedPairs = Array.from({ length: 2500 }, () => backslash + '#').join('');
const expression = '$' + escapedPairs + '$';
const input = [
  backslash + 'begin{table}',
  backslash + 'begin{tabular}{c}',
  expression,
  backslash + 'end{tabular}',
  backslash + 'end{table}'
].join('\n');

const startedAt = Date.now();
const output = window.ORBITXLatexDocument.preprocess(input);
const elapsedMs = Date.now() - startedAt;

assert.ok(output.includes(expression),
  'escaped math in a LaTeX table must be preserved exactly');
assert.ok(elapsedMs < 1200,
  'escaped-dollar matching must stay bounded for 5,000 ambiguous escape characters; took ' + elapsedMs + ' ms');

console.log('LaTeX regex security check passed: preserved escaped math in ' + elapsedMs + ' ms.');
