import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

const routeStart = server.indexOf("app.post('/api/chat/gemini'");
const routeEnd = server.indexOf("\napp.post('/api/chat/gapgpt'", routeStart);
assert.ok(routeStart >= 0, 'Gemini chat route must exist.');
assert.ok(routeEnd > routeStart, 'Gemini route boundary must exist.');

const geminiRoute = server.slice(routeStart, routeEnd);
assert.equal(
  server.split('const CHAT_UPSTREAM_TIMEOUT_MS = 5 * 60 * 1000;').length - 1,
  1,
  'All chat providers must share the five-minute upstream timeout.'
);
assert.ok(server.includes('const GEMINI_CHAT_TIMEOUT_MS = CHAT_UPSTREAM_TIMEOUT_MS;'), 'Gemini must use the shared five-minute timeout.');
assert.equal(
  geminiRoute.split('AbortSignal.timeout(').length - 1,
  1,
  'Gemini route must use one explicit upstream timeout.'
);
assert.ok(
  geminiRoute.includes('signal: AbortSignal.timeout(GEMINI_CHAT_TIMEOUT_MS)'),
  'Gemini generation must use the five-minute timeout for normal, tool and image requests.'
);
assert.ok(
  packageJson.scripts?.check?.includes('node scripts/check-gemini-timeout.mjs'),
  'The Gemini timeout regression test must run as part of npm run check.'
);

console.info('[ORBIT X] Gemini timeout checks passed: 300000 ms for all Gemini chat requests.');
