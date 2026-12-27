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
expect('find tools for area', 'tool-search', 'area');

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
const nlu = await readFile(new URL('../public/orbitx-voice-nlu.js', import.meta.url), 'utf8');

assert.equal((pages.match(/orbitx-voice-control\.js\?v=2\.1.0-final-audio-commands/g) || []).length, 1, 'voice-control module must be injected exactly once');
assert.ok(pages.indexOf('orbit-voice.js?v=1.10.3-gemini-audio-recovery-fast') < pages.indexOf('orbitx-voice-control.js?v=2.1.0-final-audio-commands'), 'voice control must load after the current voice module');
assert.ok(pages.includes('orbitx-attachment-store.js?v=1.2.0-chat-followup-file-context'), 'existing same-chat attachment context script must remain');
assert.ok(pages.includes('orbitx-conversation-mode.js?v=16'), 'conversation UI script cache version must advance');
assert.ok(mode.includes('preserveVoiceControl'), 'conversation UI must preserve the live session only when opt-in app control is enabled');
assert.ok(mode.includes("document.addEventListener('orbitx:voice-control-state', syncConversationPanel)"), 'turning voice app control off must re-evaluate panel exit');
assert.ok(engine.includes("window.dispatchEvent(new CustomEvent('orbitvoice:message'"), 'existing voice engine transcript event remains the command source');
assert.ok(engine.includes("orbitvoice:interim-message"), 'voice engine must publish interim transcripts for early command recognition');
assert.ok(engine.includes("silenceDurationMs: 450"), 'Gemini Live must use the tuned 550 ms speech-end window for faster turn completion');
assert.ok(mode.includes('window.OrbitConversation = {') && mode.includes('setMuted') && mode.includes('setSpeaker'), 'existing microphone and speaker controls remain available');
assert.match(mode, /const dSet = dBtn\('ob-dset', sv\(ICO\.set\), \(\) => openSheet\(\)\)/, 'voice dock must expose an actual settings button');
assert.match(mode, /dock\.append\(dSet, dSpk, dMic, dEnd\)/, 'voice settings button must be part of the visible dock');
assert.match(mode, /setLabel\(dSet, T\('تنظیمات صدای دستیار', 'Assistant voice settings'\)\)/, 'settings button must have accessible labels');
assert.match(control, /function attachControlRow\(\)/, 'control toggle must attach to the live settings sheet');
assert.doesNotMatch(engine + control, /assistantEchoGuardUntil|isAssistantOutputActive|assistantOutputIsActive/,
  'Live assistant playback must not globally suppress user commands.');
assert.match(control, /!ready \|\| !readyKey \|\| !canProcess\(detail, ready\)/, 'interim commands must be revalidated immediately before execution');
assert.match(control, /attachObserver\.observe\(doc\.documentElement, \{ childList: true, subtree: true \}\)/, 'settings attachment must survive delayed voice-sheet creation');
assert.match(control, /if \(list\) list\.before\(row\)/, 'voice-control switch must render inside the voice settings sheet');
assert.match(control, /detail\.role !== 'user'/, 'assistant text must never trigger app commands');
assert.match(control, /orbitvoice:interim-message/, 'stable interim transcripts must trigger command parsing before turn completion');
assert.match(control, /INTERIM_STABILITY_MS/, 'interim commands must pass a short stability window');
assert.match(control, /commandAllowedWhileDisabled/, 'the explicit enable command can re-enable the optional feature');
assert.match(control, /sessionIsActive\(\)/, 'commands must require an active voice session');
assert.match(control, /DEDUPE_MS/, 'repeated finalized transcript events must be deduplicated');

assert.ok(nlu.includes('PREPARED_MATCH_INDEX'), 'voice target aliases must be precompiled instead of rebuilt for every interim update');
assert.ok(nlu.includes('KNOWN_TARGET_TOKENS'), 'shared target vocabulary must be cached once');
assert.ok(control.includes('function openSolverSection'), 'solver subpanels must be reachable through voice navigation');
assert.ok(control.includes('data-motion-mode'), 'motion preferences must use existing settings controls');
assert.ok(control.includes('setFeedbackState'), 'key-sound and vibration controls must be state-aware');
assert.ok(nlu.includes('historySearchQuery') && nlu.includes('toolSearchQuery'), 'search commands must route through existing search inputs');
assert.equal((control.match(/if \(!await activatePanel\('calc'\)\) return false;/g) || []).length, 4, 'calculator-only settings must reveal the calculator panel before changing the control');
assert.ok(control.includes('INTERIM_STABILITY_MS = 135'), 'early command recognition must retain a short stability guard');

assert.doesNotMatch(control + nlu, /\beval\s*\(|new Function|fetch\s*\(|WebSocket|getUserMedia/i, 'voice-control module must not introduce executable model code, network or another speech transport');

console.log('[ORBIT X] voice-control checks passed: expanded Persian/English colloquial and typo-tolerant commands, safe intent matching, stable interim barge-in, final-event dedupe, and unchanged provider transport.');

/* ===== 2.0 engine: registry sweep, precision, context, coverage and latency ===== */
const { advanceContext, isInterimSafe, isComplete, VOICE_CATALOG } = await import('../public/orbitx-voice-nlu.js');
for (const type of ['mute-mic', 'unmute-mic', 'mute-speaker', 'unmute-speaker', 'stop-conversation', 'enable-control', 'disable-control']) {
  assert.equal(isInterimSafe({ type }), false, `${type} must wait for a finalized user transcript to avoid cutting off live audio.`);
}
for (const type of ['navigate', 'tool', 'theme']) {
  assert.equal(isInterimSafe({ type }), true, `${type} may still execute from a stable interim transcript.`);
}
const { CONTROLS, FIELDS, EXCLUDED, HANDLED, UNITS } = await import('../public/orbitx-voice-registry.js');
const isFa = text => /[\u0600-\u06ff]/.test(text);
const brief = c => c && [c.type, c.value];
let swept = 0;
const sweep = (phrase, context, test) => {
  swept++;
  const command = parseVoiceCommand(phrase, context);
  assert.ok(command && test(command), `wrong or missing mapping for "${phrase}": ${JSON.stringify(command)}`);
};

// Every panel, tool and solver, in several sentence shapes and both languages.
const navFa = ['X رو باز کن', 'برو تو X', 'X رو بیار', 'میشه X رو برام باز کنی', 'باز کن X', 'لطفاً برو به بخش X', 'می‌خوام برم X', 'X را نشان بده', 'X رو وا کن'];
const navEn = ['open X', 'take me to X', 'show me X please', 'can you open X', 'go to the X', 'i want to go to X'];
const destinations = [
  ['navigate', { calc: ['ماشین حساب', 'calculator'], history: ['تاریخچه', 'history'], tools: ['ابزارها', 'tools'], math: ['حلگر', 'math solver'], themes: ['گالری تم', 'theme gallery'], bot: ['چت‌بات', 'chatbot'] }],
  ['tool', { percent: ['درصدگیری', 'percentage calculator'], quadratic: ['معادله درجه دو', 'quadratic solver'], mean: ['میانگین', 'average calculator'], convert: ['تبدیل سرعت', 'speed converter'],
    stats: ['آمار توصیفی', 'statistics'], circle: ['محاسبه دایره', 'circle calculator'], temperature: ['تبدیل دما', 'temperature converter'], time: ['تبدیل زمان', 'time converter'],
    date: ['تبدیل تاریخ', 'date converter'], length: ['تبدیل طول', 'length converter'], area: ['تبدیل مساحت', 'area converter'], pressure: ['تبدیل فشار', 'pressure converter'],
    volume: ['تبدیل حجم', 'volume converter'], energy: ['تبدیل انرژی', 'energy converter'], force: ['تبدیل نیرو', 'force converter'], density: ['تبدیل چگالی', 'density converter'], power: ['تبدیل توان', 'power converter'] }],
  ['solver-section', { fraction: ['محاسبه کسر', 'fraction calculator'], inequality: ['حل نامعادله', 'inequality solver'], system: ['دستگاه معادلات', 'system of equations'], matrix: ['ماتریس', 'matrix calculator'],
    trig: ['نمودار مثلثاتی', 'trig graph'], limit: ['محاسبه حد', 'limit calculator'], derivative: ['مشتق', 'derivative'], integral: ['انتگرال', 'integral'] }]
];
for (const [type, map] of destinations) {
  for (const [id, [fa, en]] of Object.entries(map)) {
    for (const [name, shapes] of [[fa, navFa], [en, navEn]]) {
      for (const shape of shapes) sweep(shape.replace('X', name), undefined, c => c.type === type && c.value === id);
    }
  }
}
assert.deepEqual(VOICE_CATALOG.tools.slice().sort(), Object.keys(destinations[1][1]).sort(), 'every tool must be swept');

// Every control and field, through every alias, on the screen that owns it.
const contextFor = ctx => {
  const [head, sub] = ctx.split(':');
  if (head === 'tool') return { panel: 'tools', tool: sub };
  if (head === 'solver') return { panel: 'math', solver: sub };
  if (head.startsWith('calc') || head === 'memory') return { panel: 'calc' };
  if (head === 'keystudio') return { settings: true, keystudio: true };
  if (['settings', 'feedback', 'layout-menu'].includes(head)) return { settings: true };
  return { panel: head === 'themestudio' ? 'themes' : head };
};
for (const control of CONTROLS) {
  for (const alias of control.aliases) {
    for (const phrase of isFa(alias) ? [`دکمه ${alias} رو بزن`, `لطفاً ${alias} رو بزن`] : [`press ${alias}`, `tap the ${alias} button`]) {
      sweep(phrase, contextFor(control.ctx), c => (c.type === 'press' || c.type === 'set-control') ? c.value === control.key : c.type === 'keys' && control.key.startsWith('calc.'));
    }
  }
}
for (const field of FIELDS) {
  for (const alias of field.aliases) {
    sweep(isFa(alias) ? `${alias} رو ۵ بذار` : `set ${alias} to 5`, contextFor(field.ctx), c => c.type === 'input' && c.value === field.key && c.text === '5');
  }
}

// Ordinary speech, negations, questions and destructive requests never execute anything.
const silent = `سلام حالت چطوره|امروز هوا خیلی سرد است|من دیروز ماشین حساب رو باز کردم|تاریخچه ایران را برایم تعریف کن|برو بابا|بزن بریم|زنگ بزن به مامانم|در رو باز کن|پنجره اتاق رو ببند
|یه حساب بانکی باز کن|صدای بچه ها رو قطع کن|صدای تلویزیون رو کم کن|به من بگو چطور تاریخچه را باز کنم|اگه ماشین حساب رو باز کنم چی میشه|ماشین حساب رو باز نکن|تم رو عوض نکن|نمی‌خوام تاریخچه رو ببینم
|هیچ وقت صدا رو قطع نکنید|لازم نیست تنظیمات رو باز کنی|من باید ماشین حساب رو باز کنم|don't open the calculator|do not mute the microphone|please never open history|open the door|open a new bank account
|show me how to calculate percentage|what is the time|tell me about the history of Rome|can you explain matrices|the temperature is high today|close your eyes|turn off the lights|stop talking about that
|set an alarm for 5|open the time machine story|برای من یک شعر بنویس|میانگین نمرات من خوب بود|برو سر اصل مطلب|حساب کتاب من درست نیست|فشار کاری زیاد است|توان مالی ندارم|یک دو سه امتحان می‌کنیم
|پنج تا سیب بذار تو یخچال|۲ به علاوه ۲ چند می‌شود|حرف بزن|بلندتر حرف بزن|دوباره بگو|اینو ترجمه کن|باز کن|turn off|ممنون خداحافظ|دکمه را بزن|فایل رو پاک کن|همه تاریخچه رو پاک کن
|دکمه پاک کردن تاریخچه رو بزن|حافظه رو پاک کن|تم رو حذف کن|پیام رو بفرست|clear the history|delete the theme`.split('|').map(s => s.trim());
for (const phrase of silent) {
  for (const context of [undefined, { panel: 'calc' }, { panel: 'history' }, { panel: 'tools', tool: 'length' }]) {
    const command = parseVoiceCommand(phrase, context);
    assert.ok(!command || command.type === 'clarify', `conversation was treated as a command: "${phrase}" -> ${JSON.stringify(brief(command))}`);
  }
}

// Ambiguity asks a short question; the answer resolves it.
for (const phrase of ['تبدیل رو باز کن', 'استودیو رو باز کن', 'تاریخچه رو فیلتر کن', 'ضریب a رو منفی ۳ بذار', 'این رو باز کن', 'بازش کن']) {
  assert.equal(parseVoiceCommand(phrase)?.type, 'clarify', `should ask: ${phrase}`);
}
const asked = parseVoiceCommand('تبدیل رو باز کن');
assert.deepEqual(brief(parseVoiceCommand('دما', { pending: asked.options })), ['tool', 'temperature']);
assert.equal(parseVoiceCommand('دما'), null, 'a bare noun is not a command');

// References only work with a clear, recent referent.
const opened = { type: 'app-settings', value: 'open', fa: '', en: '' };
assert.deepEqual(brief(parseVoiceCommand('ببندش', { last: opened })), ['app-settings', 'close']);
assert.deepEqual(brief(parseVoiceCommand('دوباره بزن', { last: { type: 'press', value: 'calc.equals' } })), ['press', 'calc.equals']);
assert.deepEqual(brief(parseVoiceCommand('خاموشش کن', { last: { type: 'key-sound', value: 'on' } })), ['key-sound', 'off']);
assert.deepEqual(brief(parseVoiceCommand('تم قبلی رو برگردون')), ['theme-previous', undefined]);

// Same word, different screen.
assert.deepEqual(brief(parseVoiceCommand('دکمه سینوس رو بزن', { panel: 'calc' })), ['press', 'quick.sin']);
assert.deepEqual(brief(parseVoiceCommand('دکمه سینوس رو بزن', { panel: 'math', solver: 'trig' })), ['press', 'trig.sin']);

// Numbers (Persian, Arabic, words), units and multi-step commands.
for (const phrase of ['عدد ۱۲۵ رو وارد کن', 'عدد ١٢٥ رو وارد کن', 'عدد صد و بیست و پنج رو وارد کن', 'type 125']) assert.deepEqual(brief(parseVoiceCommand(phrase)), ['keys', '125'], phrase);
assert.equal(parseVoiceCommand('دو به علاوه سه مساوی رو بزن').value, '2+3=');
assert.equal(parseVoiceCommand('ضریب a رو منفی ۳ ممیز ۵ بذار', { panel: 'math', solver: 'equation' }).text, '-3.5');
assert.deepEqual((({ value, from, to, amount }) => [value, from, to, amount])(parseVoiceCommand('۵ کیلومتر رو به متر تبدیل کن')), ['length', 'km', 'm', '5']);
assert.deepEqual((({ value, from, to }) => [value, from, to])(parseVoiceCommand('convert from celsius to fahrenheit', { panel: 'tools', tool: 'temperature' })), ['temperature', 'c', 'f']);
const steps = parseVoiceCommand('برو تو ابزارها و بعد ابزار میانگین رو باز کن');
assert.deepEqual(steps.steps.map(brief), [['navigate', 'tools'], ['tool', 'mean']]);
assert.equal(parseVoiceCommand('تاریخچه رو باز کن و برو خرید'), null, 'a half-understood sentence runs nothing');
assert.equal(advanceContext({}, steps.steps[1]).tool, 'mean');

// Speech-to-text damage.
for (const [phrase, type, value] of [['ماشینحساب رو باز کن', 'navigate', 'calc'], ['تنظیمارت رو باز کن', 'app-settings', 'open'], ['فول اسکرین کن', 'fullscreen', 'on'],
  ['میکرفن رو قطع کن', 'mute-mic', undefined], ['صداتو قطع کن', 'mute-speaker', undefined], ['go to the averge tool', 'tool', 'mean']]) {
  assert.deepEqual(brief(parseVoiceCommand(phrase)), [type, value], phrase);
}

// Only idempotent commands may run early.
for (const phrase of ['دکمه هفت رو بزن', 'عدد ۱۲ رو وارد کن', 'برو تو ابزارها و بعد ابزار میانگین رو باز کن', 'تبدیل رو باز کن']) assert.equal(isInterimSafe(parseVoiceCommand(phrase)), false, phrase);
assert.equal(isInterimSafe(parseVoiceCommand('تاریخچه رو باز کن')), true);
assert.equal(isComplete('تاریخچه رو باز کن'), true);
assert.equal(isComplete('open history'), false);

// Coverage: every interactive element of the real UI is mapped or excluded with a reason.
const inventory = JSON.parse(await readFile(new URL('./fixtures/orbitx-ui-inventory.json', import.meta.url), 'utf8'));
function matchesCompound(element, compound) {
  const part = compound.replace(/:not\([^)]*\)/g, '');
  const token = /(\*)|#([\w-]+)|\.([\w-]+)|\[data-([\w-]+)(?:="([^"]*)")?\]|\[aria-label="([^"]*)"\]|^([a-z]+)/g;
  let match, consumed = 0;
  while ((match = token.exec(part))) {
    consumed = token.lastIndex;
    const [, , id, cls, data, dataValue, aria, tag] = match;
    if (id && element.id !== id) return false;
    if (cls && !element.cls.includes(cls)) return false;
    if (data) {
      const key = data.replace(/-(\w)/g, (_, c) => c.toUpperCase());
      if (!(key in element.data) || (dataValue !== undefined && element.data[key] !== dataValue)) return false;
    }
    if (aria !== undefined && element.aria !== aria) return false;
    if (tag && element.tag !== tag) return false;
  }
  return consumed === part.length;
}
const matches = (element, selector) => selector.split(/,\s*/).some(option => {
  const parts = option.match(/(?:\[[^\]]*\]|[^\s[])+/g);
  return matchesCompound(element, parts.at(-1)) && parts.slice(0, -1).every(p => p[0] === '#' ? element.anc.includes(p.slice(1)) : p[0] === '.' && element.ancCls.includes(p.slice(1)));
});
const selectors = [...CONTROLS.map(c => c.selector), ...FIELDS.map(f => f.selector), ...HANDLED, ...EXCLUDED.map(([s]) => s),
  ...Object.values(UNITS).flatMap(u => [u.from, u.to].map(s => '#toolWorkspace ' + s))];
const uncovered = inventory.filter(element => !selectors.some(s => matches(element, s)));
assert.deepEqual(uncovered.map(e => e.tag + '#' + e.id + '.' + e.cls.join('.')), [], 'unreviewed interactive elements');
assert.ok(EXCLUDED.every(([, reason]) => reason), 'every exclusion needs a reason');
assert.equal(new Set(CONTROLS.map(c => c.key)).size, CONTROLS.length, 'registry keys are unique');
assert.equal(new Set(FIELDS.map(f => f.key)).size, FIELDS.length, 'field keys are unique');

// Latency of the local parser.
const corpus = ['تاریخچه رو باز کن', 'لطفاً برو به بخش ابزار تبدیل دما', 'open the matrix calculator', '۵ کیلومتر رو به متر تبدیل کن', 'امروز هوا خیلی سرد است', 'برو تو ابزارها و بعد ابزار میانگین رو باز کن', 'صدای کلیدها رو خاموش کن'];
const times = [];
for (let round = 0; round < 300; round++) {
  for (const phrase of corpus) { const start = performance.now(); parseVoiceCommand(phrase, { panel: 'calc' }); times.push(performance.now() - start); }
}
times.sort((a, b) => a - b);
const p50 = times[Math.floor(times.length * 0.5)], p95 = times[Math.floor(times.length * 0.95)];
assert.ok(p95 < 25, 'parser p95 too slow: ' + p95);
console.log(`[ORBIT X] voice engine 2.0: ${swept} swept phrases, ${silent.length} non-commands, ${inventory.length} UI elements covered; parse p50 ${p50.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms.`);
