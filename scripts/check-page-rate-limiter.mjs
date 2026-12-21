import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import express from 'express';
import { mountOrbitPages } from '../src/pages.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pagesSource = await readFile(path.join(root, 'src/pages.js'), 'utf8');

const totalRoutes = (pagesSource.match(/app\.get\(/g) || []).length;
const protectedRoutes = (pagesSource.match(/app\.get\(['"][^'"]+['"],\s*pageLimiter,\s*async\s*\(/g) || []).length;
assert.ok(totalRoutes > 0, 'page routes must be registered');
assert.equal(protectedRoutes, totalRoutes, 'every assembled page route must pass through the page limiter');
assert.ok(pagesSource.includes("import { rateLimit } from 'express-rate-limit';"), 'page module must import express-rate-limit');
assert.ok(pagesSource.includes('const pageLimiter = rateLimit({'), 'the production page limiter must be instantiated beside the page routes');
assert.ok(pagesSource.includes('limit: 300,'), 'the production page request budget must remain bounded');

const app = express();
mountOrbitPages(app, { __dirname: root });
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
  // The production route budget is 300 requests per 15 minutes. Use HEAD for
  // the remaining requests so the test exercises the real limiter without
  // repeatedly transferring the assembled HTML body.
  for (let request = 1; request < 300; request++) {
    const response = await fetch(url, { method: 'HEAD' });
    assert.equal(response.status, 200, 'page request ' + (request + 1) + ' must remain within the configured budget');
    await response.body?.cancel();
  }
  const blocked = await fetch(url, { method: 'HEAD' });
  assert.equal(blocked.status, 429, 'the request beyond the 300-request budget must be throttled');
} finally {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
console.log('Page route security checks passed: all ' + totalRoutes + ' assembled page routes are rate-limited; live v1495 route returns 429 after the test budget is exhausted.');
