import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const partDir = path.join(root, 'public', 'orbitx-v1495-parts');
const partCount = 70;
const parts = await Promise.all(Array.from({ length: partCount }, (_, index) =>
  readFile(path.join(partDir, 'part-' + String(index + 1).padStart(3, '0') + '.txt'), 'utf8')
));
const html = parts.join('');
const server = await readFile(path.join(root, 'server.js'), 'utf8');
const index = await readFile(path.join(root, 'public', 'index.html'), 'utf8');
const count = (value, needle) => value.split(needle).length - 1;

assert.ok(html.startsWith('<!DOCTYPE html>'), 'v1495 must begin with a valid HTML doctype');
assert.equal(count(html, 'let ORBIT_REMOTE_CONFIG='), 1, 'remote config must have exactly one definition');
assert.equal(count(html, 'const ORBIT_PROVIDER_ENDPOINTS='), 1, 'provider map must have exactly one definition');
assert.ok(html.includes("const ORBIT_PROVIDER_ENDPOINTS=Object.freeze({gapgpt:'/api/chat/gapgpt',groq:'/api/chat',cloudflare:'/api/chat/cloudflare'});"));
assert.ok(html.includes("if(endpoint==='/api/chat/gapgpt')payload.stream=true;"));
assert.ok(html.includes("['Gemini',''],['GapGPT','/api/chat/gapgpt'],['Groq','/api/chat'],['Cloudflare','/api/chat/cloudflare']"));
assert.ok(html.includes("function aiApply(){const a=activeAI();try{window.ORBITAI.configureRemote(a?{endpoint:a.e,model:a.m}:{});"));
const botStart = html.indexOf('<script id="orbitx-bot-plus-v1367-js">');
const botEnd = html.indexOf('</script>', botStart);
const botScript = html.slice(botStart, botEnd);
assert.ok(botStart >= 0 && botEnd > botStart, 'original bot plus script must be present');
assert.ok(!botScript.includes('ORBIT_PROVIDER_ENDPOINTS')&&!botScript.includes('providerKey'), 'the original bot UI must not depend on another script lexical scope');
assert.ok(html.includes('Gemini'), 'Gemini slot remains visible');
assert.ok(!html.includes('/api/chat/gemini'), 'Gemini must not have a backend connection yet');
assert.ok(html.includes('markdown-it 14.2.0'), 'bundled Markdown-it runtime must be preserved');
assert.ok(html.toLowerCase().includes('katex'), 'bundled KaTeX runtime must be preserved');
assert.equal(count(html, '</body>'), 1, 'HTML body closing marker must be present exactly once');
assert.equal(count(html, '</html>'), 1, 'HTML closing marker must be present exactly once');
assert.equal(count(html, '<script'), count(html, '</script>'), 'inline script tags must be balanced');

assert.ok(server.includes("app.get('/ORBIT_X_v1495.html'"), 'v1495 route must be registered');
assert.ok(server.includes('const ORBIT_V1495_PART_COUNT = 70;'), 'server must assemble all 70 parts');
assert.ok(server.includes("'orbitx-v1495-parts'"), 'server must read v1495 parts from the dedicated directory');
assert.ok(server.includes('orbitx-memory-bridge-v1428.js?v=1.2.0-conversation-isolation'), 'Neon conversation bridge must be injected once from the server');
assert.ok(server.includes('fetch(`http://127.0.0.1:${port}/ORBIT_X_v1495.html`)'), 'server startup must warm up the new page');
assert.ok(server.includes("app.get('/ORBIT_X_v1428.html'"), 'the existing v1428 route must remain available');
assert.ok(index.includes('/ORBIT_X_v1495.html'), 'root page must open v1495');

console.log('[ORBIT X] v1495 integration checks passed: 70 parts, provider routing, bundled Markdown/KaTeX, Neon bridge, root redirect, and v1428 preservation.');
