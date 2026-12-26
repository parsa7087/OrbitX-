import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeVoiceCommand, parseVoiceCommand } from '../public/orbitx-voice-control.js';

const expect = (phrase, type, value) => {
  const command = parseVoiceCommand(phrase);
  assert.ok(command, 'Expected command for: ' + phrase);
  assert.equal(command.type, type, 'Wrong command type for: ' + phrase);
  if (value !== undefined) assert.equal(command.value, value, 'Wrong command target for: ' + phrase);
};
const reject = phrase => assert.equal(parseVoiceCommand(phrase), null, 'Ordinary speech must not execute a command: ' + phrase);

assert.equal(normalizeVoiceCommand('میکروفون را بی‌صدا کن'), 'میکروفون را بی صدا کن');
assert.equal(normalizeVoiceCommand('كِتاب ي'), 'کتاب ی');
assert.equal(normalizeVoiceCommand('۱۲۳٤'), '1234');

expect('برو به ماشین‌حساب', 'navigate', 'calc');
expect('لطفاً صفحهٔ تاریخچه را باز کن', 'navigate', 'history');
expect('ابزارها را باز کن', 'navigate', 'tools');
expect('برو به حل‌گر ریاضی', 'navigate', 'math');
expect('تم‌ها را باز کن', 'navigate', 'themes');
expect('open the bot panel', 'navigate', 'bot');

expect('میشه ابزار میانگین رو باز کنی', 'tool', 'mean');
expect('open the speed converter tool', 'tool', 'convert');
expect('ابزار درصد را باز کن', 'tool', 'percent');
expect('آمار رو باز کن', 'tool', 'stats');
expect('حل معادله درجه دو رو باز کن', 'tool', 'quadratic');
expect('دایره رو باز کن', 'tool', 'circle');
expect('تبدیل دما رو باز کن', 'tool', 'temperature');
expect('تبدیل زمان رو باز کن', 'tool', 'time');
expect('تبدیل تاریخ رو باز کن', 'tool', 'date');
expect('تبدیل طول رو باز کن', 'tool', 'length');
expect('تبدیل مساحت رو باز کن', 'tool', 'area');
expect('تبدیل فشار رو باز کن', 'tool', 'pressure');
expect('تبدیل حجم رو باز کن', 'tool', 'volume');
expect('تبدیل انرژی رو باز کن', 'tool', 'energy');
expect('تبدیل نیرو رو باز کن', 'tool', 'force');
expect('تبدیل چگالی رو باز کن', 'tool', 'density');
expect('تبدیل توان رو باز کن', 'tool', 'power');

expect('تم روشن را فعال کن', 'theme', 'light');
expect('set theme to dark', 'theme', 'orbit');
expect('switch to emerald theme', 'theme', 'emerald');
expect('تم نیمه شب رو فعال کن', 'theme', 'midnight');
expect('set theme to aurora', 'theme', 'aurora');
expect('set theme to sunset', 'theme', 'sunset');
expect('set theme to rose', 'theme', 'rose');
expect('set theme to graphite', 'theme', 'graphite');
expect('set theme to cobalt', 'theme', 'cobalt');
expect('set theme to amethyst', 'theme', 'amethyst');
expect('set theme to citrus', 'theme', 'citrus');
expect('set theme to copper', 'theme', 'copper');
expect('set theme to neonflux', 'theme', 'neonflux');
expect('set theme to oceandeep', 'theme', 'oceandeep');
expect('set theme to solarflare', 'theme', 'solarflare');
expect('set theme to cherrypulse', 'theme', 'cherrypulse');
expect('set theme to obsidian', 'theme', 'obsidian');
expect('set theme to sakura', 'theme', 'sakura');
expect('set theme to mintgelato', 'theme', 'mintgelato');
expect('set theme to saffron', 'theme', 'saffron');
expect('set theme to lavendermist', 'theme', 'lavendermist');
expect('set theme to lapisgold', 'theme', 'lapisgold');
expect('رادیان رو فعال کن', 'angle', 'rad');
expect('set degrees', 'angle', 'deg');

expect('میکروفون را بی‌صدا کن', 'mute-mic');
expect('صدای دستیار را قطع کن', 'mute-speaker');
expect('turn on assistant voice', 'unmute-speaker');
expect('مکالمه رو پایان بده', 'stop-conversation');
expect('open voice settings', 'open-settings');
expect('کنترل برنامه با صدا را خاموش کن', 'disable-control');

reject('سلام، می‌تونی دربارهٔ میانگین توضیح بدی؟');
reject('ماشین حساب چه قابلیت‌هایی دارد؟');
reject('به نظرم تم روشن بهتر است');
reject('تاریخچه را پاک کن');
reject('همه فایل‌ها را ارسال کن');
reject('میانگین');
reject('رادیان');
reject('باز کن');
reject('delete history');
reject('send my files');
reject('turn off');

const pages = await readFile(new URL('../src/pages.js', import.meta.url), 'utf8');
const mode = await readFile(new URL('../public/orbitx-conversation-mode.js', import.meta.url), 'utf8');
const engine = await readFile(new URL('../public/orbit-voice.js', import.meta.url), 'utf8');
const control = await readFile(new URL('../public/orbitx-voice-control.js', import.meta.url), 'utf8');

assert.equal((pages.match(/orbitx-voice-control\.js\?v=1\.0\.1-settings-access/g) || []).length, 1, 'voice-control module must be injected exactly once');
assert.ok(pages.indexOf('orbit-voice.js?v=1.8.1') < pages.indexOf('orbitx-voice-control.js?v=1.0.1-settings-access'), 'voice control must load after the current voice module');
assert.ok(pages.includes('orbitx-attachment-store.js?v=1.2.0-chat-followup-file-context'), 'existing same-chat attachment context script must remain');
assert.ok(pages.includes('orbitx-conversation-mode.js?v=16'), 'conversation UI script cache version must advance');
assert.ok(mode.includes('preserveVoiceControl'), 'conversation UI must preserve the live session only when opt-in app control is enabled');
assert.ok(mode.includes("document.addEventListener('orbitx:voice-control-state', syncConversationPanel)"), 'turning voice app control off must re-evaluate panel exit');
assert.ok(engine.includes("window.dispatchEvent(new CustomEvent('orbitvoice:message'"), 'existing voice engine transcript event remains the command source');
assert.ok(mode.includes('window.OrbitConversation = {') && mode.includes('setMuted') && mode.includes('setSpeaker'), 'existing microphone and speaker controls remain available');
assert.match(mode, /const dSet = dBtn\('ob-dset', sv\(ICO\.set\), \(\) => openSheet\(\)\)/, 'voice dock must expose an actual settings button');
assert.match(mode, /dock\.append\(dSet, dSpk, dMic, dEnd\)/, 'voice settings button must be part of the visible dock');
assert.match(mode, /setLabel\(dSet, T\('تنظیمات صدای دستیار', 'Assistant voice settings'\)\)/, 'settings button must have accessible labels');
assert.match(control, /function attachControlRow\(\)/, 'control toggle must attach to the live settings sheet');
assert.match(control, /attachObserver\.observe\(doc\.documentElement, \{ childList: true, subtree: true \}\)/, 'settings attachment must survive delayed voice-sheet creation');
assert.match(control, /if \(list\) list\.before\(row\)/, 'voice-control switch must render inside the voice settings sheet');
assert.match(control, /detail\.role !== 'user'/, 'assistant text must never trigger app commands');
assert.match(control, /sessionIsActive\(\)/, 'commands must require an active voice session');
assert.match(control, /DEDUPE_MS/, 'repeated finalized transcript events must be deduplicated');
assert.doesNotMatch(control, /\beval\s*\(|new Function|fetch\s*\(|WebSocket|getUserMedia/i, 'voice-control module must not introduce executable model code, network or another speech transport');

console.log('[ORBIT X] voice-control checks passed: Persian/English commands, conservative intent matching, safe allowlist, duplicate-safe event integration, opt-in keep-alive, and unchanged provider transport.');
