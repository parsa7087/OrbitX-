// Real-browser verification of voice control against the assembled v1495 page (not part of the build gate).
// Needs Playwright and Chrome:  node scripts/e2e-orbitx-voice-control.mjs   (CHROME_PATH optional)
// External hosts are blocked and the live conversation is replaced by a local stub: no provider is contacted.
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createRequire, register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch (_) {
  console.log('[ORBIT X] voice-control e2e skipped: Playwright is not installed.');
  process.exit(0);
}
// The page limiter is irrelevant here, so the check also runs without installed server dependencies.
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s,c,n){return s==='express-rate-limit'?{url:'data:text/javascript,export const rateLimit=()=>(a,b,n)=>n()',shortCircuit:true}:n(s,c)}"));
const { mountOrbitPages } = await import(pathToFileURL(path.join(repo, 'src/pages.js')));
const routes = {};
mountOrbitPages({ get: (p, ...h) => { routes[p] = h.at(-1); } }, { __dirname: repo });
const page1495 = await new Promise((ok, no) => routes['/ORBIT_X_v1495.html']({}, { set() {}, type() { return this; }, send: ok }, no));

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  try {
    const body = url === '/' ? page1495 : await readFile(path.join(repo, 'public', path.normalize(url)));
    res.writeHead(200, { 'content-type': url.endsWith('.js') ? 'text/javascript' : url.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8' });
    res.end(body);
  } catch (_) { res.writeHead(404); res.end(); }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.route('**/*', r => r.request().url().startsWith(origin) ? r.continue() : r.abort());
await page.goto(origin + '/');
await page.waitForFunction(() => window.OrbitXVoiceControl && window.OrbitConversation);
await page.waitForTimeout(2500);
await page.evaluate(() => {
  const s = { active: true, muted: false, speaker: true, log: [] };
  window.__s = s;
  window.OrbitConversation = { isActive: () => s.active, stop: () => { s.active = false; }, setMuted: v => { s.muted = v; }, isMuted: () => s.muted,
    setSpeaker: v => { s.speaker = v; }, isSpeakerOn: () => s.speaker, openSettings: () => { s.log.push('voice-settings'); } };
  window.OrbitConversationEngine = null;
  document.addEventListener('orbitx:voice-command', e => s.log.push(e.detail));
});

const emit = (type, text, role = 'user') => page.evaluate(([t, x, r]) => window.dispatchEvent(new CustomEvent(t, { detail: { role: r, text: x } })), [type, text, role]);
const count = () => page.evaluate(() => window.__s.log.filter(x => x.type).length);
async function say(text) {
  await page.waitForTimeout(20);
  const before = await count();
  await emit('orbitvoice:message', text);
  try { await page.waitForFunction(n => window.__s.log.filter(x => x.type).length > n, before, { timeout: 5000 }); } catch (_) { return null; }
  return page.evaluate(() => window.__s.log.filter(x => x.type).at(-1));
}
const failures = [];
let passed = 0;
async function check(text, expression) {
  const result = await say(text);
  const state = expression ? await page.evaluate(expression) : true;
  if (result && result.ok && state) passed++;
  else failures.push(text + ' -> ' + JSON.stringify(result) + ' state=' + state);
}
const active = id => `document.querySelector('.tab.active').dataset.panel === '${id}'`;

// Disabled by default: only the explicit enable command is honoured.
assert.equal(await say('تاریخچه رو باز کن'), null, 'commands must not run while voice control is off');
await check('کنترل صوتی رو روشن کن', 'window.OrbitXVoiceControl.isEnabled()');

for (const [phrase, id] of [['تاریخچه رو باز کن', 'history'], ['برو تو ابزارها', 'tools'], ['حلگر رو بیار', 'math'], ['گالری تم رو باز کن', 'themes'], ['open the chatbot', 'bot'], ['ماشین حساب رو بیار', 'calc']]) await check(phrase, active(id));

const { VOICE_CATALOG } = await import(pathToFileURL(path.join(repo, 'public/orbitx-voice-nlu.js')));
const { CONTROLS, FIELDS, SOLVER_TABS } = await import(pathToFileURL(path.join(repo, 'public/orbitx-voice-registry.js')));
const toolName = { percent: 'percentage calculator', quadratic: 'quadratic solver', mean: 'average calculator', convert: 'speed converter', stats: 'statistics', circle: 'circle calculator' };
for (const id of VOICE_CATALOG.tools) await check('open ' + (toolName[id] || id + ' converter'), `!document.getElementById('toolWorkspace').hidden && !!document.querySelector('.tab.active[data-panel=tools]')`);
for (const id of VOICE_CATALOG.themes) {
  const spoken = id === 'orbit' ? 'dark' : id;
  await check('set theme to ' + spoken, `document.documentElement.getAttribute('data-theme') === '${id}'`);
}
await check('تم قبلی رو برگردون', `document.documentElement.getAttribute('data-theme') === 'lavendermist'`);
for (const { id } of VOICE_CATALOG.solvers) {
  const name = { equation: 'equation solver', fraction: 'fraction solver', inequality: 'inequality solver', system: 'system of equations', matrix: 'matrix calculator', trig: 'trig graph', limit: 'limit calculator', derivative: 'derivative', integral: 'integral' }[id];
  await check('open ' + name, `document.getElementById('orbit-solver-tab-v338-${SOLVER_TABS[id]}').getAttribute('aria-selected') === 'true' || document.getElementById('orbit-solver-tab-v338-${SOLVER_TABS[id]}').classList.contains('active')`);
}

// Every registry control and field must resolve to a real, usable element on its own screen.
const reachable = await page.evaluate(() => Object.keys(window.OrbitXVoiceControl).includes('probe'));
assert.ok(reachable, 'probe must be exposed for verification');
// These exist only in a particular app state; voice control reports "could not be completed" otherwise.
const CONDITIONAL = [
  [/^calc\.(applyExpr|cancelExpr)$/, 'only while editing the expression'], [/^history\.(searchClear|cancelClear)$/, 'needs a query / open confirmation'],
  [/^tools\.searchClear$/, 'needs a tool search query'], [/^themeFilter\.custom$/, 'needs a saved custom theme'], [/^studio\.ptl(Undo|Fix)$/, 'needs a studio edit'],
  [/^matrix\.(scalar|[ab](1[34]|2[34]|3\d|4\d))$/, 'needs the scalar operation / a larger matrix'], [/^(mean|stats)\.value([4-9]|10)$/, 'needs that many inputs built'],
  [/^calc\.caret(Left|Right)$/, 'disabled while there is no expression'], [/^keys\.(orderReset|apply|cancel)$/, 'disabled until a key setting changes'],
  [/^bot\.(sound|room|act-)/, 'playroom is folded away on a phone-sized screen']
];
const missing = [];
let conditional = 0;
for (const entry of [...CONTROLS, ...FIELDS]) {
  if (/^(mean|stats)\.value/.test(entry.key)) {
    const tool = entry.key.split('.')[0];
    await page.evaluate(k => window.OrbitXVoiceControl.probe(k), tool + '.count');
    await page.evaluate(t => { const count = document.getElementById(t + 'CountInput'); if (count && !document.getElementById(t + 'Value1')) { count.value = '3'; count.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.' + t + '-build-button').click(); } }, tool);
  }
  const found = await page.evaluate(key => window.OrbitXVoiceControl.probe(key), entry.key);
  if (found) continue;
  if (CONDITIONAL.some(([pattern]) => pattern.test(entry.key))) conditional++;
  else missing.push(entry.key + ' ' + entry.selector);
}
console.log('registry entries', CONTROLS.length + FIELDS.length, 'state-dependent', conditional);

await check('تنظیمات برنامه رو باز کن', `!document.getElementById('orbitSettingsPanel').hidden`);
await check('ببندش', `document.getElementById('orbitSettingsPanel').hidden`);
await check('صدای کلیدها رو روشن کن', `document.getElementById('soundToggle').getAttribute('aria-pressed') === 'true'`);
await check('صدای کلیدها رو خاموش کن', `document.getElementById('soundToggle').getAttribute('aria-pressed') === 'false'`);
await check('میکروفون رو قطع کن', 'window.__s.muted === true');
await check('میکروفون رو روشن کن', 'window.__s.muted === false');
await check('بلندگو رو خاموش کن', 'window.__s.speaker === false && window.__s.muted === false');
await check('بلندگوی دستیار رو فعال کن', 'window.__s.speaker === true');
await check('برو تنظیمات صدا', `window.__s.log.includes('voice-settings')`);
await check('open feedback settings', `document.getElementById('soundTest').getClientRects().length > 0`);
await check('ویبره رو خاموش کن', `document.getElementById('vibrationToggle').getAttribute('aria-pressed') === 'false'`);
await say('تنظیمات رو ببند');
await check('حالت رادیان رو فعال کن', `document.getElementById('rad').getAttribute('aria-pressed') === 'true'`);
await check('برو تو ماشین حساب و بعد عدد ۱۲۵ رو وارد کن', `/125|۱۲۵/.test(document.getElementById('expression').textContent)`);
await check('ابزار تبدیل طول رو باز کن', `!document.getElementById('toolWorkspace').hidden`);
await check('۵ کیلومتر رو به متر تبدیل کن', `document.getElementById('lengthFrom').value === 'km' && document.getElementById('lengthTo').value === 'm' && document.getElementById('lengthValue').value === '5'`);
await check('ابزار درصد رو باز کن', `!!document.getElementById('percent')`);
await check('عدد اصلی رو دویست بذار', `document.getElementById('base').value === '200'`);
await check('در تاریخچه دنبال مشتق بگرد', `document.getElementById('historySearch').value === 'مشتق'`);
await check('محاسبات دقیق رو نمایش بده در تاریخچه', `document.querySelector('[data-history-filter=exact]').getAttribute('aria-pressed') === 'true'`);

// Interim + final: one execution per turn; corrected final wins; unstable and assistant text ignored.
await page.waitForTimeout(1500);
let n = await count();
await emit('orbitvoice:interim-message', 'ابزارها رو باز کن');
await page.waitForTimeout(1600);
await emit('orbitvoice:message', 'ابزارها رو باز کن');
await page.waitForTimeout(400);
assert.equal(await count() - n, 1, 'interim and final of one turn execute once');
n = await count();
await emit('orbitvoice:interim-message', 'open history');
await page.waitForTimeout(10);
await emit('orbitvoice:message', 'open history of rome');
await page.waitForTimeout(500);
assert.equal(await count() - n, 0, 'an unstable interim must not execute when the final says otherwise');
await emit('orbitvoice:message', 'تاریخچه رو باز کن', 'assistant');
await emit('orbitvoice:interim-message', 'تاریخچه رو باز کن', 'assistant');
await page.waitForTimeout(400);
assert.equal(await count() - n, 0, 'assistant text never executes');
await emit('orbitvoice:message', 'open tools');
await emit('orbitvoice:message', 'open tools');
await page.waitForTimeout(600);
assert.equal(await count() - n, 1, 'repeated final events are deduplicated');
await say('مکالمه رو تموم کن');
n = await count();
await emit('orbitvoice:message', 'تاریخچه رو باز کن');
await page.waitForTimeout(400);
assert.equal(await count() - n, 0, 'no command without an active session');

const metrics = await page.evaluate(() => window.OrbitXVoiceControl.metrics());
await browser.close();
server.close();
console.log('passed', passed, 'failed', failures.length, 'unreachable', missing.length, 'parse timing in browser', JSON.stringify(metrics));
if (failures.length) console.log(failures.join('\n'));
if (missing.length) console.log('UNREACHABLE\n' + missing.join('\n'));
if (errors.length) console.log('PAGE ERRORS\n' + errors.join('\n'));
assert.equal(failures.length + missing.length + errors.length, 0);
