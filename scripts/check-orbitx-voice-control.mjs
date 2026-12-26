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
expect('open tools', 'navigate', 'tools');
expect('take me to tools', 'navigate', 'tools');
expect('go to utilities', 'navigate', 'tools');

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

expect('لطفاً می‌خوام برم تو قسمت ماشین حساب', 'navigate', 'calc');
expect('میشه صفحه ماشین‌حساب رو بیاری بالا', 'navigate', 'calc');
expect('منو ببر تو تاریخچه محاسبات', 'navigate', 'history');
expect('برو تو ابزارهای سریع', 'navigate', 'tools');
expect('یه ابزار میانگین رو برام باز کن', 'tool', 'mean');
expect('میشه مبدل دما رو بیاری', 'tool', 'temperature');
expect('تبدیل فشار رو نشون بده', 'tool', 'pressure');
expect('لطفاً ابزار درصدگیری رو بازش کن', 'tool', 'percent');
expect('تم رو بذار روی اقیانوس عمیق', 'theme', 'oceandeep');
expect('پوسته روشن رو اعمال کن', 'theme', 'light');
expect('حالت رادیان رو بزن', 'angle', 'rad');
expect('میکروفون رو روشن کن', 'unmute-mic');
expect('میکروفونو قطع کن', 'mute-mic');
expect('بلندگو رو فعال کن', 'unmute-speaker');
expect('صدای دستیار رو قطع کن لطفا', 'mute-speaker');
expect('گفتگو رو خاتمه بده', 'stop-conversation');
expect('پنجره تنظیمات صدا رو بیار', 'open-settings');
expect('کنترل صوتی رو روشن کن', 'enable-control');
expect('can you open the average tool for me', 'tool', 'mean');
expect('take me to history', 'navigate', 'history');
expect('please bring up the date converter', 'tool', 'date');
expect('go to the averge tool', 'tool', 'mean');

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
reject('چرا صدای دستیار قطع شد؟');
reject('چرا مکالمه قطع شد؟');
reject('کنترل صوتی فعال است؟');
reject('تنظیمات صدا باز شده؟');
reject('صدای دستیار روشن شد؟');
reject('میکروفونم ضعیفه');
reject('تاریخچه را پاک کن');
reject('میکروفون رو قطع نکن');


/* Additional app surfaces verified against the assembled v1495 DOM. */
expect('ماشین حساب کسر رو باز کن', 'solver-section', 'fraction');
expect('نامعادله خطی رو نمایش بده', 'solver-section', 'inequality');
expect('بخش دستگاه معادلات رو باز کن', 'solver-section', 'system');
expect('محاسبات ماتریس رو بیار', 'solver-section', 'matrix');
expect('نمودار توابع مثلثاتی رو باز کن', 'solver-section', 'trig');
expect('ماشین حساب حد رو باز کن', 'solver-section', 'limit');
expect('بخش مشتق رو باز کن', 'solver-section', 'derivative');
expect('بخش انتگرال رو باز کن', 'solver-section', 'integral');

expect('تنظیمات برنامه رو باز کن', 'app-settings', 'open');
expect('تنظیمات کلی رو ببند', 'app-settings', 'close');
expect('صفحه رو تمام صفحه کن', 'fullscreen', 'on');
expect('از حالت تمام صفحه خارج شو', 'fullscreen', 'off');
expect('زبان برنامه رو انگلیسی کن', 'language', 'en');
expect('برنامه رو فارسی کن', 'language', 'fa');
expect('استودیوی تم رو باز کن', 'open-studio', 'theme');
expect('استودیوی دکمه ها رو باز کن', 'open-studio', 'keys');
expect('کاهش حرکت رو روشن کن', 'motion', 'reduce');
expect('حرکت رو خودکار کن', 'motion', 'auto');
expect('انیمیشن ها رو کامل فعال کن', 'motion', 'full');
expect('صدای کلیدها رو روشن کن', 'key-sound', 'on');
expect('صدای کلیدها رو قطع کن', 'key-sound', 'off');
expect('ویبره رو روشن کن', 'vibration', 'on');
expect('لرزش رو خاموش کن', 'vibration', 'off');
expect('نمایش علمی رو فعال کن', 'scientific', 'sci');
expect('حالت اعشاری رو فعال کن', 'scientific', 'decimal');
expect('نمادهای بیشتر رو باز کن', 'more-panel', 'open');
expect('پنل نمادها رو ببند', 'more-panel', 'close');
expect('حافظه ماشین حساب رو باز کن', 'memory-panel');
expect('محاسبات دقیق رو نمایش بده در تاریخچه', 'history-filter', 'exact');
expect('محاسبات تقریبی رو نمایش بده در تاریخچه', 'history-filter', 'approx');
expect('همه موارد رو نمایش بده در تاریخچه', 'history-filter', 'all');
expect('جستجو در تاریخچه برای سینوس', 'history-search', 'سینوس');
expect('در تاریخچه دنبال مشتق بگرد', 'history-search', 'مشتق');
expect('تاریخچه رو برای جواب نهایی جستجو کن', 'history-search', 'جواب نهایی');
expect('جستجوی ابزارها برای دما', 'tool-search', 'دما');
expect('search in history for matrix', 'history-search', 'matrix');
expect('search tools for pressure', 'tool-search', 'pressure');

reject('صدای کلیدها چقدر خوب است؟');
reject('آیا تنظیمات برنامه باز است؟');
reject('نمودار مثلثاتی چیست؟');
reject('کاهش حرکت بهتر است یا کامل؟');
reject('تاریخچه را پاک کن');
reject('حافظه ماشین حساب را پاک کن');
reject('استودیوی تم را حذف کن');
reject('تمام صفحه چه کاربردی دارد؟');


const pages = await readFile(new URL('../src/pages.js', import.meta.url), 'utf8');
const mode = await readFile(new URL('../public/orbitx-conversation-mode.js', import.meta.url), 'utf8');
const engine = await readFile(new URL('../public/orbit-voice.js', import.meta.url), 'utf8');
const control = await readFile(new URL('../public/orbitx-voice-control.js', import.meta.url), 'utf8');

assert.equal((pages.match(/orbitx-voice-control\.js\?v=1\.1\.0-all-sections-fast-index/g) || []).length, 1, 'voice-control module must be injected exactly once');
assert.ok(pages.indexOf('orbit-voice.js?v=1.8.2-interim-barge-in') < pages.indexOf('orbitx-voice-control.js?v=1.1.0-all-sections-fast-index'), 'voice control must load after the current voice module');
assert.ok(pages.includes('orbitx-attachment-store.js?v=1.2.0-chat-followup-file-context'), 'existing same-chat attachment context script must remain');
assert.ok(pages.includes('orbitx-conversation-mode.js?v=16'), 'conversation UI script cache version must advance');
assert.ok(mode.includes('preserveVoiceControl'), 'conversation UI must preserve the live session only when opt-in app control is enabled');
assert.ok(mode.includes("document.addEventListener('orbitx:voice-control-state', syncConversationPanel)"), 'turning voice app control off must re-evaluate panel exit');
assert.ok(engine.includes("window.dispatchEvent(new CustomEvent('orbitvoice:message'"), 'existing voice engine transcript event remains the command source');
assert.ok(engine.includes("orbitvoice:interim-message"), 'voice engine must publish interim transcripts for early command recognition');
assert.ok(engine.includes("silenceDurationMs: 700"), 'Gemini Live must use a balanced speech-end window for reduced turn latency');
assert.ok(mode.includes('window.OrbitConversation = {') && mode.includes('setMuted') && mode.includes('setSpeaker'), 'existing microphone and speaker controls remain available');
assert.match(mode, /const dSet = dBtn\('ob-dset', sv\(ICO\.set\), \(\) => openSheet\(\)\)/, 'voice dock must expose an actual settings button');
assert.match(mode, /dock\.append\(dSet, dSpk, dMic, dEnd\)/, 'voice settings button must be part of the visible dock');
assert.match(mode, /setLabel\(dSet, T\('تنظیمات صدای دستیار', 'Assistant voice settings'\)\)/, 'settings button must have accessible labels');
assert.match(control, /function attachControlRow\(\)/, 'control toggle must attach to the live settings sheet');
assert.match(control, /attachObserver\.observe\(doc\.documentElement, \{ childList: true, subtree: true \}\)/, 'settings attachment must survive delayed voice-sheet creation');
assert.match(control, /if \(list\) list\.before\(row\)/, 'voice-control switch must render inside the voice settings sheet');
assert.match(control, /detail\.role !== 'user'/, 'assistant text must never trigger app commands');
assert.match(control, /orbitvoice:interim-message/, 'stable interim transcripts must trigger command parsing before turn completion');
assert.match(control, /INTERIM_STABILITY_MS/, 'interim commands must pass a short stability window');
assert.match(control, /commandAllowedWhileDisabled/, 'the explicit enable command can re-enable the optional feature');
assert.match(control, /sessionIsActive\(\)/, 'commands must require an active voice session');
assert.match(control, /DEDUPE_MS/, 'repeated finalized transcript events must be deduplicated');

assert.ok(control.includes('PREPARED_MATCH_INDEX'), 'voice target aliases must be precompiled instead of rebuilt for every interim update');
assert.ok(control.includes('KNOWN_TARGET_TOKENS'), 'shared target vocabulary must be cached once');
assert.ok(control.includes('function openSolverSection'), 'solver subpanels must be reachable through voice navigation');
assert.ok(control.includes('data-motion-mode'), 'motion preferences must use existing settings controls');
assert.ok(control.includes('setFeedbackState'), 'key-sound and vibration controls must be state-aware');
assert.ok(control.includes('historySearchQuery') && control.includes('toolSearchQuery'), 'search commands must route through existing search inputs');
assert.ok(control.includes('INTERIM_STABILITY_MS = 135'), 'early command recognition must retain a short stability guard');

assert.doesNotMatch(control, /\beval\s*\(|new Function|fetch\s*\(|WebSocket|getUserMedia/i, 'voice-control module must not introduce executable model code, network or another speech transport');

console.log('[ORBIT X] voice-control checks passed: expanded Persian/English colloquial and typo-tolerant commands, safe intent matching, stable interim barge-in, final-event dedupe, and unchanged provider transport.');
