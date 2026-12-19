import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

const routeStart = server.indexOf("app.post('/api/chat/gemini'");
const routeEnd = server.indexOf("\napp.post('/api/chat/gapgpt'", routeStart);
assert.ok(routeStart >= 0, 'Gemini chat route must exist.');
assert.ok(routeEnd > routeStart, 'Gemini route boundary must exist.');

const geminiRoute = server.slice(routeStart, routeEnd);
assert.match(
  server,
  /const GEMINI_CHAT_TIMEOUT_MS\\s*=\\s*5\\s*\\*\\s*60\\s*\\*\\s*1000\\s*;/,
  'Gemini timeout must be exactly five minutes.'
);
assert.equal(
  (geminiRoute.match(/AbortSignal\\.timeout/g) || []).length,
  1,
  'Gemini route must use one explicit upstream timeout.'
);
assert.match(
  geminiRoute,
  /signal:\\s*AbortSignal\\.timeout\\(GEMINI_CHAT_TIMEOUT_MS\\)/,
  'Gemini generation must use the five-minute timeout for normal, tool and image requests.'
);
assert.ok(
  packageJson.scripts?.check?.includes('node scripts/check-gemini-timeout.mjs'),
  'The Gemini timeout regression test must run as part of npm run check.'
);

console.info('[ORBIT X] Gemini timeout checks passed: 300000 ms for all Gemini chat requests.');
