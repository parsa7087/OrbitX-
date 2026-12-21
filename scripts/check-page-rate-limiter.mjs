import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { mountOrbitPages } from '../src/pages.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pagesSource = await readFile(path.join(root, 'src/pages.js'), 'utf8');
const serverSource = await readFile(path.join(root, 'server.js'), 'utf8');

const totalRoutes = (pagesSource.match(/app\.get\(/g) || []).length;
const protectedRoutes = (pagesSource.match(/app\.get\(['"][^'"]+['"],\s*pageLimiter,\s*async\s*\(/g) || []).length;
assert.ok(totalRoutes > 0, 'page routes must be registered');
assert.equal(protectedRoutes, totalRoutes, 'every assembled page route must pass through the page limiter');
assert.ok(serverSource.includes('const orbitPageLimiter = rateLimit({'), 'the production page limiter is missing');
assert.ok(serverSource.includes('limit: 300,'), 'the production page request budget must remain bounded');
assert.ok(serverSource.includes('pageLimiter: orbitPageLimiter'), 'the production page limiter must be passed to the page router');

const app = express();
const testLimiter = rateLimit({ windowMs: 60_000, limit: 1, standardHeaders: 'draft-8', legacyHeaders: false });
mountOrbitPages(app, { __dirname: root, pageLimiter: testLimiter });
const server = await new Promise(resolve => {
  const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
});
try {
  const address = server.address();
  const url = 'http://127.0.0.1:' + address.port + '/ORBIT_X_v1495.html';
  const first = await fetch(url);
  assert.equal(first.status, 200, 'the active page must load through the new limiter');
  const html = await first.text();
  assert.ok(html.includes('ORBIT X'), 'the active page response must remain intact');
  const second = await fetch(url);
  assert.equal(second.status, 429, 'repeated page reads must be bounded per visitor');
} finally {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
console.log('Page route security checks passed: all ' + totalRoutes + ' assembled page routes are rate-limited; live v1495 route returns 429 after the test budget is exhausted.');
