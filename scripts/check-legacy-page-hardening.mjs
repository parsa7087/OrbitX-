import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { mountOrbitPages } from '../src/pages.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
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
