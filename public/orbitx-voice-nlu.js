/* Local, synchronous command understanding for ORBIT X. No network, no model, no DOM.
 * Pipeline: normalize -> speech-to-text repair -> safety gate (negation/question) -> action extraction
 * -> target lookup in a prebuilt index -> ambiguity check -> command object.
 * A sentence is a command only when EVERY word is explained; anything left over means "conversation". */
import { CONTROLS, FIELDS, UNITS } from './orbitx-voice-registry.js?v=2.0.0';

const list = s => s.split('|').map(v => v.trim()).filter(Boolean);

export function normalizeVoiceCommand(value) {
  const faDigits = '۰۱۲۳۴۵۶۷۸۹';
  const arDigits = '٠١٢٣٤٥٦٧٨٩';
  return String(value == null ? '' : value).normalize('NFKC').toLowerCase()
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه')
    .replace(/[ۀة]/g, 'ه').replace(/[\u064b-\u065f\u0670\u0640]/g, '').replace(/[\u200c\u200d]/g, ' ')
    .replace(/[۰-۹]/g, ch => String(faDigits.indexOf(ch)))
    .replace(/[٠-٩]/g, ch => String(arDigits.indexOf(ch)))
    .replace(/[،؛؟?!.,:;'"“”(){}\[\]<>]/g, ' ').replace(/[‐‑‒–—_-]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

/* Common speech-to-text and colloquial variants, applied on whole words. */
const REPAIRS = [
  ['don t|doesn t', 'dont'], ['can t|cannot', 'cant'], ['won t', 'wont'],
  ['ماشینحساب|ماشین حسابه|کلکولیتور|کالکولیتور|کلکیولیتور|calculater|calculater', 'ماشین حساب'],
  ['حل گر', 'حلگر'], ['فول اسکرین|فولسکرین|فول اسکریین|تمامصفحه', 'تمام صفحه'],
  ['میکروفن|میکرفن|میکرفون|میکروفونه|مایک|میک', 'میکروفون'], ['تمش', 'تم'], ['صداتو|صدات', 'صدای دستیار'], ['بلند گو|اسپیکر', 'بلندگو'],
  ['ستینگ|تنظمیات|تنظیمارت|تنضیمات|تنظیم ها', 'تنظیمات'], ['ماتریکس', 'ماتریس'], ['انتگرال گیری', 'انتگرال'], ['مشتق گیری', 'مشتق'],
  ['وا کن|واز کن', 'باز کن'], ['وازش کن|واش کن', 'بازش کن'], ['تاریخچ|تاریخ چه', 'تاریخچه'], ['کانورتر', 'مبدل'],
  ['جست و جو|جست جو', 'جستجو'], ['بی نهایت|بینهایت', 'بی نهایت'], ['زوم کن', 'بزرگنمایی کن'], ['بزرگ نمایی', 'بزرگنمایی'], ['کوچک نمایی', 'کوچکنمایی'],
  ['کوچک تر', 'کوچکتر'], ['بزرگ تر', 'بزرگتر'], ['سانتی متر', 'سانتی متر'], ['ورژن', 'نسخه'], ['fullscreen', 'full screen']
].map(([from, to]) => [new RegExp('(?<![\\p{L}\\p{N}])(?:' + from + ')(?![\\p{L}\\p{N}])', 'gu'), to]);

function repair(value) {
  const raw = String(value == null ? '' : value)
    .replace(/[۰-۹]/g, c => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/(\d)[.٫/](?=\d)/g, '$1 ممیز ').replace(/(^|\s)[-−](?=\s?\d)/g, '$1 منفی ');
  let text = normalizeVoiceCommand(raw);
  for (const [pattern, to] of REPAIRS) text = text.replace(pattern, to);
  return text;
}

function stem(token) {
  let t = token;
  if (t.length > 4 && t.endsWith('هارو')) t = t.slice(0, -4);
  else if (t.length > 4 && t.endsWith('های')) t = t.slice(0, -3);
  else if (t.length > 3 && t.endsWith('ها')) t = t.slice(0, -2);
  if (t.length > 3 && (t.endsWith('ای') || t.endsWith('وی'))) t = t.slice(0, -1);
  return t;
}
const words = text => text.split(' ').filter(t => t && t !== 'ها' && t !== 'های' && t !== 'هارو').map(stem);
const phrase = text => words(repair(text));

/* ---------------- vocabulary ---------------- */
const NEGATION = /(?:^| )(?:ن(?:کن|زن|بند|رو|یار|ده|ذار|گذار|بر)(?:ی|ید|ین|م|ه|ش)?|نمی|نباید|لازم نیست|نیازی نیست|dont|do not|never|not|cant|wont|no need)(?= |$)/u;
const QUESTION = new Set(words('چرا چطور چطوری چجوری چگونه ایا چیه چیست چی چه چند کجا کجاست what why how where when which whether if اگر اگه'));

/* Verb phrases. `x` marks verbs whose object is only implied ("بازش کن"). */
const ACTIONS = new Map();
let actionMax = 1;
function verbs(id, spec) {
  for (const p of list(spec)) {
    const t = phrase(p);
    ACTIONS.set(t.join(' '), { id, ref: /(?:ش)(?: |$)/.test(p) && !/^(?:نشون|روشن)/.test(p) });
    actionMax = Math.max(actionMax, t.length);
  }
}
const light = (head, id, tail = 'کن|کنی|کنید|کنین|بکن|بکنی|بکنید|کنش|بکنش|کنم|شه|بشه') => verbs(id, list(tail).map(v => head + ' ' + v).join('|'));
light('باز', 'open'); light('بازش', 'open');
light('فعال', 'on'); light('فعالش', 'on'); light('روشن', 'on'); light('روشنش', 'on'); light('وصل', 'on'); light('وصلش', 'on');
light('خاموش', 'off'); light('خاموشش', 'off'); light('غیرفعال', 'off'); light('غیر فعال', 'off'); light('غیرفعالش', 'off');
light('قطع', 'off'); light('قطعش', 'off'); light('بی صدا', 'off'); light('ساکت', 'off'); light('ساکتش', 'off');
light('تموم', 'end'); light('تمام', 'end'); light('تمومش', 'end'); light('تمامش', 'end'); light('متوقف', 'end'); light('متوقفش', 'end');
light('بسته', 'close'); light('جمع', 'close'); light('انتخاب', 'set'); light('اعمال', 'set'); light('تنظیم', 'set'); light('عوض', 'set');
light('وارد', 'type'); light('تایپ', 'type'); light('تبدیل', 'convert'); light('کپی', 'copy'); light('کلیک', 'press'); light('لمس', 'press');
light('جستجو', 'search'); light('پیدا', 'search'); light('فیلتر', 'filter'); light('اجرا', 'press'); light('بازنشانی', 'reset'); light('ریست', 'reset');
verbs('open', 'نشان بده|نشانم بده|نشان بدهید|بیار|بیاری|بیارید|بیارین|بیارش|بیار بالا|بیاری بالا|بیارید بالا|نشون بده|نشونم بده|نشون بدید|نشونش بده|نمایش بده|نمایش بدهید|نمایش بدید|نمایش بده به من|برو|بروید|برید|برین|برم|بریم|برو سراغ|ببر|ببرم|منو ببر|وارد شو|وارد بشو|وارد بشم|ببینم|open|open up|show|show me|bring|bring up|bring me|go to|go|goto|take me to|take me|navigate to|navigate|visit|launch|load|display|pull up|see|switch over to|jump to|head to');
verbs('open', 'switch to');
verbs('back', 'برگرد|برگردید|برگردین|go back to|go back|return to');
verbs('restore', 'برگردون|برگردان|برگردونید|restore|bring back');
verbs('close', 'ببند|ببندید|ببندین|ببندی|ببندش|خارج شو|خارج بشو|خارج بشم|بیرون برو|برو بیرون|برو بیرون از|close|hide|exit|leave|collapse|dismiss|get out of');
verbs('on', 'turn on|switch on|enable|activate|unmute|resume');
verbs('off', 'turn off|switch off|disable|deactivate|mute|silence|از کار بنداز');
verbs('end', 'پایان بده|خاتمه بده|خاتمه اش بده|پایانش بده|تمومه|end|finish|stop');
verbs('press', 'بزن|بزنی|بزنید|بزنین|بزنش|فشار بده|فشار بدید|رو بزن|press|click|click on|tap|tap on|hit|push');
verbs('set', 'بذار|بزار|بگذار|بذارش|قرار بده|تغییر بده|تغییرش بده|تغییر کن|کن|بکن|کنید|کنین|set|apply|change|select|choose|use|make|put');
verbs('type', 'بنویس|وارد بشه|type|write|input');
verbs('open', 'enter');
verbs('search', 'بگرد|بگردید|بگردین|دنبالش بگرد|search|search for|find|look for|look up');
verbs('convert', 'convert');
verbs('copy', 'copy');
verbs('reset', 'reset');
verbs('solve', 'solve|calculate|compute|حساب کن|حسابش کن');

const FILLER = new Set(phrase(`
لطفا لطف خواهشا خواهش میکنم ممنون مرسی زحمت بی میشه می شه میتونی میتونید تونی تونید میخوام میخواهم میخام میخواستم میخاستم خوام خواهم خواستم
یه یک را رو و منو من برای برا برام برامن واسه واسم به تو توی داخل در سمت سراغ از روی هم دیگه الان حالا خب خوب اقا خانم جان جون فقط اول برنامه اپ
اپلیکیشن صفحه بخش قسمت تب پنل منو گزینه حالت دکمه کلید ابزار کارت فضای محیط عدد رقم مقدار اصلی برنامه ام خودت سریع زود بالا اون این همین همون ان
please kindly can could would will you i want to wanna need like the a an app application program section panel page tab screen menu tool button key card option mode
into in on my me for of with up now just hey ok okay sure thanks thank it this that number value main let lets us some about your its at is be پنجره window
`));
const TYPE_WORDS = { press: new Set(words('دکمه کلید button key')), tool: new Set(words('ابزار tool')), view: new Set(words('صفحه بخش قسمت تب پنل section page panel tab screen')) };
const THEME_WORDS = new Set(words('تم تمو پوسته theme themes skin appearance ظاهر رنگ بندی'));
const REFERENCE = new Set(words('این اون همین همون اینو اونو انرا it this that'));
const AGAIN = new Set(words('دوباره مجدد مجددا again'));

/* ---------------- target index ---------------- */
const TARGETS = [];
const INDEX = new Map();
const KNOWN_TARGET_TOKENS = new Set();
const PREPARED_MATCH_INDEX = INDEX;
function target(kind, id, aliases, extra) {
  const entry = Object.assign({ kind, id }, extra);
  TARGETS.push(entry);
  const seen = new Set();
  for (const alias of aliases) {
    const t = phrase(alias);
    const key = t.join(' ');
    if (!t.length || seen.has(key)) continue;
    seen.add(key);
    t.forEach(w => KNOWN_TARGET_TOKENS.add(w));
    if (!INDEX.has(t[0])) INDEX.set(t[0], []);
    INDEX.get(t[0]).push({ entry, tokens: t });
  }
  return entry;
}
const panel = (id, spec) => target('panel', id, list(spec));
panel('calc', 'ماشین حساب|ماشین حساب علمی|ماشین حساب مهندسی|محاسبات|حساب|صفحه اصلی|خانه|calculator|scientific calculator|calc|home|home screen');
panel('history', 'تاریخچه|تاریخچه محاسبات|سوابق محاسبات|سوابق|محاسبات قبلی|history|calculation history|recent calculations');
panel('tools', 'ابزارها|ابزار|ابزارهای محاسباتی|ابزارهای سریع|ابزار کاربردی|جعبه ابزار|tools|quick tools|utilities|toolbox');
panel('math', 'حلگر|حلگر ریاضی|حل مسائل|حل مسئله|حل معادلات|بخش ریاضی|math solver|solver|math tools');
panel('themes', 'تم ها|تم|گالری تم|پوسته ها|پوسته|ظاهر برنامه|رنگ بندی|themes|theme|theme gallery|appearance|app theme|skins');
panel('bot', 'بات|چت بات|دستیار|گفتگوی هوشمند|گفتگو با هوش مصنوعی|ربات|هوش مصنوعی|orbit bot|chatbot|assistant|bot|chat');

const tool = (id, spec) => target('tool', id, list(spec));
tool('percent', 'درصد|درصدگیری|درصد گیری|محاسبه درصد|درصد یک عدد|percentage|percent|percentage calculator');
tool('quadratic', 'معادله درجه دو|معادله درجه دوم|حل معادله درجه دو|معادله دوم|معادله مربعی|درجه دو|quadratic|quadratic equation|quadratic solver');
tool('mean', 'میانگین|میانگین اعداد|میانگین گیری|میانگین حسابی|معدل|average|mean|average calculator');
tool('convert', 'تبدیل سرعت|مبدل سرعت|سرعت سنج|سرعت|واحد سرعت|speed|speed conversion|speed converter|speed unit converter');
tool('stats', 'امار|امار توصیفی|امار داده ها|تحلیل اماری|statistics|stats|descriptive statistics');
tool('circle', 'دایره|محاسبه دایره|محاسبات دایره|محیط و مساحت دایره|circle|circle calculator');
for (const [id, fa, en, extra] of [['temperature', 'دما', 'temperature', 'حرارت|درجه حرارت'], ['time', 'زمان', 'time', ''], ['date', 'تاریخ', 'date', 'تقویم|calendar converter'],
  ['length', 'طول', 'length', 'فاصله'], ['area', 'مساحت', 'area', ''], ['pressure', 'فشار', 'pressure', ''], ['volume', 'حجم', 'volume', ''],
  ['energy', 'انرژی', 'energy', ''], ['force', 'نیرو', 'force', ''], ['density', 'چگالی', 'density', 'دانسیته'], ['power', 'توان', 'power', 'قدرت']]) {
  tool(id, [fa, 'تبدیل ' + fa, 'مبدل ' + fa, 'تبدیل واحد ' + fa, 'واحد ' + fa, en, en + ' converter', en + ' conversion', ...list(extra)].join('|'));
}

const solver = (id, element, spec) => target('solver', id, list(spec), { element });
const SOLVER_ELEMENTS = [
  ['equation', 'solveEq', 'معادله خطی|حلگر معادله|معادله خطی و درجه دو|linear equation|equation solver'],
  ['fraction', 'solveFraction', 'کسر|کسرها|محاسبه کسر|محاسبه کسرها|حل کسر|حل کسرها|ماشین حساب کسر|fraction|fractions|fraction calculator|fraction solver'],
  ['inequality', 'solveIneq', 'نامعادله|نامعادله خطی|حل نامعادله|حل نامعادله خطی|معادله نامساوی|inequality|linear inequality|inequality solver'],
  ['system', 'solveSystem', 'دستگاه|دستگاه معادلات|دستگاه دو معادله|دستگاه معادلات خطی|حل دستگاه|حل دستگاه معادلات|system of equations|linear system|equation system'],
  ['matrix', 'solveMatrix', 'ماتریس|ماتریس ها|محاسبات ماتریس|عملیات ماتریس|حل ماتریس|ماتریس حلگر|matrix|matrices|matrix calculator|matrix operations|matrix solver'],
  ['trig', 'trigGraphCard', 'نمودار مثلثاتی|نمودار توابع مثلثاتی|نمودار سینوس|نمودار کسینوس|رسم نمودار مثلثاتی|تابع مثلثاتی|توابع مثلثاتی|مثلثات|trigonometric graph|trig graph|trigonometry graph|trigonometry'],
  ['limit', 'limitCalculatorCard', 'حد|حد تابع|محاسبه حد|ماشین حساب حد|حل حد|حد و پیوستگی|limit|limits|limit calculator'],
  ['derivative', 'calculusDerivativeTab', 'مشتق|مشتق تابع|حل مشتق|مشتق حسابان|derivative|differentiate|differentiation'],
  ['integral', 'calculusIntegralTab', 'انتگرال|انتگرال تابع|حل انتگرال|integral|integrate|integration']
];
SOLVER_ELEMENTS.forEach(([id, element, spec]) => solver(id, element, spec));

const THEME_LIST = [
  ['orbit', 'تاریک|تیره|حالت تاریک|دارک|دارک مود|پیش فرض|پیشفرض|orbit|اوربیت|dark|dark mode|default theme'],
  ['light', 'روشن|حالت روشن|سفید|لایت|light|light mode'], ['midnight', 'نیمه شب|midnight'], ['emerald', 'زمردی|سبز زمردی|سبز|emerald'],
  ['aurora', 'شفق|اورورا|aurora'], ['sunset', 'غروب|خورشیدی غروب|sunset'], ['rose', 'رز|صورتی|rose'], ['graphite', 'گرافیت|گرافیتی|خاکستری|graphite'],
  ['cobalt', 'کبالت|ابی کبالت|cobalt'], ['amethyst', 'امیتیست|امتیست|بنفش|amethyst'], ['citrus', 'مرکبات|لیمو|citrus'], ['copper', 'مسی|مس|copper'],
  ['neonflux', 'نئون|نئونی|neon|neon flux|neonflux'], ['oceandeep', 'اقیانوس عمیق|اقیانوس|ابی اقیانوسی|oceandeep|ocean deep|ocean'],
  ['solarflare', 'شراره خورشیدی|خورشیدی|solar flare|solarflare'], ['cherrypulse', 'ضربان گیلاس|گیلاسی|cherry pulse|cherrypulse'],
  ['obsidian', 'ابسیدین|مشکی|سیاه|obsidian'], ['sakura', 'ساکورا|شکوفه گیلاس|sakura'], ['mintgelato', 'نعنایی|بستنی نعنایی|mint|mint gelato|mintgelato'],
  ['saffron', 'زعفرانی|طلایی زعفرانی|saffron'], ['lavendermist', 'مه اسطوخودوس|اسطوخودوس|یاسی|lavender|lavender mist|lavendermist'],
  ['lapisgold', 'لاجوردی طلایی|لاجوردی|lapis|lapis gold|lapisgold']
];
THEME_LIST.forEach(([id, spec]) => target('theme', id, list(spec)));

const subject = (id, spec) => target('subject', id, list(spec));
subject('mic', 'میکروفون|صدای من|mic|microphone|my mic');
subject('speaker', 'صدا|بلندگو|speaker|sound|audio|voice');
subject('assistant-voice', 'صدای دستیار|صدای برنامه|صدای ربات|بلندگوی دستیار|assistant voice|assistant audio|assistant sound|assistant speaker');
subject('voice-settings', 'تنظیمات صدا|تنظیمات صوت|تنظیمات صدای دستیار|انتخاب صدا|صداهای دستیار|voice settings|assistant voice settings|voice selection|choose voice');
subject('conversation', 'مکالمه|گفتگو|گفت و گو|مکالمه صوتی|چت صوتی|حالت صوتی|voice mode|conversation|voice chat|call');
subject('control', 'کنترل برنامه|کنترل صوتی|کنترل با صدا|کنترل برنامه با صدا|فرمان صوتی|voice control|app control|voice app control|voice commands');
subject('app-settings', 'تنظیمات|تنظیمات کلی|تنظیمات برنامه|تنظیمات اپلیکیشن|settings|app settings|settings panel|preferences');
subject('theme-studio', 'استودیوی تم|استودیوی شخصی سازی تم|شخصی سازی تم|سفارشی سازی تم|theme studio|custom theme studio|theme customizer');
subject('key-studio', 'استودیوی دکمه|استودیوی دکمه ها|استودیوی کلید|استودیوی کلیدها|شخصی سازی دکمه|شخصی سازی کلید|سفارشی سازی دکمه|سفارشی سازی کلید|button studio|key studio|button customizer');
subject('fullscreen', 'تمام صفحه|صفحه کامل|full screen');
subject('language', 'زبان|زبان برنامه|زبان رابط|language|app language');
subject('english', 'انگلیسی|انگلیش|english');
subject('persian', 'فارسی|پارسی|persian|farsi');
subject('motion', 'انیمیشن|انیمیشن ها|حرکت|حرکت برنامه|حرکت رابط|motion|animation|animations');
subject('motion-reduce', 'کاهش حرکت|reduced motion|reduce motion');
subject('auto', 'خودکار|اتوماتیک|automatic|auto');
subject('full', 'کامل|full');
subject('key-sound', 'صدای کلیدها|صدای کلید|صدای دکمه ها|صدای دکمه|صدای صفحه کلید|key sound|key sounds|keyboard sound|keyboard sounds');
subject('vibration', 'ویبره|لرزش|بازخورد لرزشی|vibration|haptic feedback|haptics');
subject('feedback', 'بازخورد کلیدها|تنظیمات بازخورد|feedback settings|key feedback');
subject('sci', 'نماد علمی|نمایش علمی|scientific notation|scientific format');
subject('decimal', 'اعشاری|حالت اعشاری|نمایش اعشاری|decimal notation|decimal display|decimal');
subject('more', 'نمادهای بیشتر|نمادهای ریاضی|ابزارهای بیشتر|پنل نمادها|نمادها|more symbols|more tools|symbol panel|symbols');
subject('memory', 'حافظه|حافظه ماشین حساب|حافظه محاسباتی|حافظه و نمایش|calculator memory|calculation memory|memory panel|memory');
subject('filter-exact', 'دقیق|موارد دقیق|محاسبات دقیق|نتایج دقیق|exact|exact results|exact calculations');
subject('filter-approx', 'تقریبی|تخمینی|محاسبات تقریبی|approximate|approx|approximate results');
subject('filter-all', 'همه موارد|تمام موارد|همه محاسبات|همه|all entries|all history|all');
subject('radians', 'رادیان|رادیانی|radian|radians|rad');
subject('degrees', 'حالت درجه|درجه|degree|degrees|deg');
subject('theme-previous', 'تم قبلی|پوسته قبلی|previous theme|last theme');
subject('converter', 'تبدیل|مبدل|تبدیل واحد|converter|unit converter|conversion');
subject('studio', 'استودیو|studio');
for (const c of CONTROLS) target('control', c.key, c.aliases, { control: c });
for (const f of FIELDS) target('field', f.key, f.aliases, { field: f });
for (const [, bucket] of INDEX) bucket.sort((a, b) => b.tokens.length - a.tokens.length);

const UNIT_INDEX = [];
for (const [toolId, def] of Object.entries(UNITS)) {
  for (const unit of def.units) for (const alias of unit.aliases) UNIT_INDEX.push({ tool: toolId, value: unit.value, tokens: phrase(alias) });
}
UNIT_INDEX.sort((a, b) => b.tokens.length - a.tokens.length);
const UNIT_TOKENS = new Set(UNIT_INDEX.flatMap(u => u.tokens));

/* One-edit typo repair through a deletion index (constant time per unknown word). */
const DELETES = new Map();
const deletions = w => [w, ...Array.from(w, (_, i) => w.slice(0, i) + w.slice(i + 1))];
for (const w of new Set([...KNOWN_TARGET_TOKENS, ...UNIT_TOKENS])) {
  if (w.length < 5) continue;
  for (const d of deletions(w)) { if (!DELETES.has(d)) DELETES.set(d, new Set()); DELETES.get(d).add(w); }
}
const fuzzyCache = new Map();
const ACTION_TOKENS = new Set([...ACTIONS.keys()].flatMap(k => k.split(' ')));
const isKnown = w => KNOWN_TARGET_TOKENS.has(w) || FILLER.has(w) || ACTION_TOKENS.has(w) || UNIT_TOKENS.has(w) || THEME_WORDS.has(w);
function canonical(token) {
  if (isKnown(token)) return token;
  for (const suffix of ['رو', 'و', 'ی', 'ه']) {
    if (token.length > suffix.length + 1 && token.endsWith(suffix) && isKnown(token.slice(0, -suffix.length))) return token.slice(0, -suffix.length);
  }
  if (token.length < 5 || /\d/.test(token)) return token;
  if (fuzzyCache.has(token)) return fuzzyCache.get(token);
  const found = new Set();
  for (const d of deletions(token)) for (const w of DELETES.get(d) || []) if (tokenDistanceOne(token, w)) found.add(w);
  const result = found.size === 1 ? [...found][0] : token;
  if (fuzzyCache.size > 500) fuzzyCache.clear();
  fuzzyCache.set(token, result);
  return result;
}
function tokenDistanceOne(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  }
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/* ---------------- numbers ---------------- */
const NUMBER_WORDS = new Map();
'صفر یک دو سه چهار پنج شش هفت هشت نه ده یازده دوازده سیزده چهارده پانزده شانزده هفده هجده نوزده'.split(' ').forEach((w, i) => NUMBER_WORDS.set(w, i));
'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ').forEach((w, i) => NUMBER_WORDS.set(w, i));
['بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'].forEach((w, i) => NUMBER_WORDS.set(w, (i + 2) * 10));
'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ').forEach((w, i) => NUMBER_WORDS.set(w, (i + 2) * 10));
['صد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'].forEach((w, i) => NUMBER_WORDS.set(w, (i + 1) * 100));
NUMBER_WORDS.set('پونزده', 15).set('شونزده', 16).set('شیش', 6).set('پونصد', 500);

function integerAt(tokens, i) {
  if (/^\d+$/.test(tokens[i] || '')) return { text: tokens[i], next: i + 1 };
  let total = 0, current = 0, j = i, found = false;
  while (j < tokens.length) {
    const t = tokens[j];
    if (NUMBER_WORDS.has(t)) { current += NUMBER_WORDS.get(t); found = true; j++; }
    else if (found && (t === 'hundred')) { current *= 100; j++; }
    else if (t === 'هزار' || t === 'thousand') { total += (current || 1) * 1000; current = 0; found = true; j++; }
    else if (found && (t === 'و' || t === 'and') && NUMBER_WORDS.has(tokens[j + 1])) j++;
    else break;
  }
  return found ? { text: String(total + current), next: j } : null;
}
function numberAt(tokens, i) {
  let sign = '', j = i;
  if (tokens[j] === 'منفی' || tokens[j] === 'minus' || tokens[j] === 'negative') { sign = '-'; j++; }
  const whole = integerAt(tokens, j);
  if (!whole) return null;
  let text = whole.text;
  j = whole.next;
  if ((tokens[j] === 'ممیز' || tokens[j] === 'point')) {
    let fraction = '', k = j + 1, part;
    while (/^\d+$/.test(tokens[k] || '') || NUMBER_WORDS.has(tokens[k])) { part = integerAt(tokens, k); fraction += part.text; k = part.next; }
    if (fraction) { text += '.' + fraction; j = k; }
  }
  return { text: sign + text, start: i, next: j };
}

/* ---------------- analysis ---------------- */
function analyse(tokens) {
  const used = new Array(tokens.length).fill(false);
  const actions = new Set();
  let impliedObject = false;
  let lastActionEnd = -1;
  const takeActions = minLength => {
    for (let i = 0; i < tokens.length; i++) {
      for (let size = Math.min(actionMax, tokens.length - i); size >= minLength; size--) {
        if (used.slice(i, i + size).some(Boolean)) continue;
        const hit = ACTIONS.get(tokens.slice(i, i + size).join(' '));
        if (!hit) continue;
        actions.add(hit.id);
        impliedObject = impliedObject || hit.ref;
        used.fill(true, i, i + size);
        lastActionEnd = Math.max(lastActionEnd, i + size);
        break;
      }
    }
  };
  takeActions(2);
  const spans = [];
  for (let i = 0; i < tokens.length; i++) {
    if (used[i]) continue;
    const candidates = [];
    let length = 0;
    for (const item of INDEX.get(tokens[i]) || []) {
      if (item.tokens.length < length) break;
      let j = i, k = 0;
      while (k < item.tokens.length && j < tokens.length && !used[j]) {
        if (tokens[j] === item.tokens[k]) { j++; k++; }
        else if (k > 0 && (tokens[j] === 'رو' || tokens[j] === 'را' || tokens[j] === 'the')) j++;
        else break;
      }
      if (k !== item.tokens.length) continue;
      length = item.tokens.length;
      candidates.push({ entry: item.entry, end: j });
    }
    if (candidates.length) {
      const end = candidates[0].end;
      spans.push({ start: i, end, entries: candidates.map(c => c.entry) });
      used.fill(true, i, end);
      i = end - 1;
    }
  }
  takeActions(1);
  const rest = tokens.map((t, i) => ({ t, i })).filter(x => !used[x.i] && !FILLER.has(x.t) && !THEME_WORDS.has(x.t) && !REFERENCE.has(x.t) && !AGAIN.has(x.t));
  const has = set => tokens.some(t => set.has(t));
  return {
    tokens, actions, spans, rest, impliedObject,
    trailingVerb: lastActionEnd === tokens.length,
    hint: { press: has(TYPE_WORDS.press), tool: has(TYPE_WORDS.tool), view: has(TYPE_WORDS.view) },
    themeWord: has(THEME_WORDS), reference: has(REFERENCE), again: has(AGAIN)
  };
}

/* ---------------- command builders ---------------- */
const cmd = (type, value, fa, en, extra) => Object.assign(value === undefined ? { type, fa, en } : { type, value, fa, en }, extra);
const onOff = actions => {
  const off = actions.has('off') || actions.has('close') || actions.has('end');
  const on = actions.has('on') || actions.has('open') || (!off && actions.has('set'));
  return off === on ? null : on ? 'on' : 'off';
};
const goes = a => ['open', 'press', 'back', 'on'].some(x => a.has(x));
const changes = a => ['set', 'on', 'open', 'press'].some(x => a.has(x));

function themeCommand(id) { return cmd('theme', id, 'تغییر تم', 'Change theme'); }
function panelCommand(id) { return cmd('navigate', id, 'رفتن به بخش برنامه', 'Navigate to app section'); }
function toolCommand(id) { return cmd('tool', id, 'باز کردن ابزار', 'Open tool'); }
function solverCommand(id) { return cmd('solver-section', id, 'رفتن به بخش حل‌گر: ' + id, 'Opening solver section: ' + id); }

function subjectCommand(id, a, info, ids) {
  const state = onOff(a.actions);
  const act = a.actions;
  switch (id) {
    case 'mic':
      if (act.has('off')) return cmd('mute-mic', undefined, 'میکروفون بی‌صدا شد', 'Microphone muted');
      if (act.has('on') || act.has('open')) return cmd('unmute-mic', undefined, 'میکروفون فعال شد', 'Microphone enabled');
      return null;
    case 'speaker': case 'assistant-voice':
      if (act.has('off') || act.has('close')) return cmd('mute-speaker', undefined, 'صدای دستیار قطع شد', 'Assistant audio muted');
      if (act.has('on') || (id === 'speaker' && act.has('open'))) return cmd('unmute-speaker', undefined, 'صدای دستیار فعال شد', 'Assistant audio enabled');
      if (act.has('open')) return subjectCommand('voice-settings', a, info, ids);
      return null;
    case 'voice-settings': return goes(act) ? cmd('open-settings', undefined, 'تنظیمات صدای دستیار', 'Assistant voice settings') : null;
    case 'conversation':
      return act.has('end') || act.has('close') || act.has('off') ? cmd('stop-conversation', undefined, 'مکالمه پایان یافت', 'Conversation ended') : null;
    case 'control':
      if (act.has('off') || act.has('close')) return cmd('disable-control', undefined, 'کنترل صوتی برنامه خاموش شد', 'Voice app control disabled');
      if (act.has('on')) return cmd('enable-control', undefined, 'کنترل صوتی برنامه روشن شد', 'Voice app control enabled');
      return null;
    case 'app-settings': {
      const closing = act.has('close') || act.has('off');
      if (!closing && !goes(act)) return null;
      return cmd('app-settings', closing ? 'close' : 'open', closing ? 'تنظیمات برنامه بسته شد' : 'تنظیمات برنامه باز شد', closing ? 'App settings closed' : 'App settings opened');
    }
    case 'theme-studio': case 'key-studio': {
      if (!goes(act)) return null;
      return id === 'theme-studio' ? cmd('open-studio', 'theme', 'استودیوی تم باز شد', 'Theme studio opened') : cmd('open-studio', 'keys', 'استودیوی کلیدها باز شد', 'Key studio opened');
    }
    case 'studio': return goes(act) ? clarify('کدام استودیو؟ تم یا کلیدها', 'Which studio: theme or keys?', ['theme-studio', 'key-studio']) : null;
    case 'converter': return goes(act) ? clarify('کدام تبدیل؟ مثلاً دما، طول یا زمان', 'Which converter? For example temperature, length or time', ['temperature', 'time', 'date', 'length', 'area', 'pressure', 'volume', 'energy', 'force', 'density', 'power', 'convert']) : null;
    case 'fullscreen':
      return state ? cmd('fullscreen', state, state === 'on' ? 'حالت تمام‌صفحه فعال شد' : 'از حالت تمام‌صفحه خارج شد', state === 'on' ? 'Fullscreen enabled' : 'Fullscreen disabled') : null;
    case 'language': case 'english': case 'persian': {
      const en = ids.has('english'), fa = ids.has('persian');
      if (!changes(act)) return null;
      if (en === fa) return id === 'language' && !en ? clarify('فارسی یا انگلیسی؟', 'Persian or English?', ['persian', 'english']) : null;
      if (!ids.has('language') && !info.tokens.some(t => t === 'برنامه' || t === 'app') && !(info.tokens.join(' ').startsWith('switch to') && en)) return null;
      return cmd('language', en ? 'en' : 'fa', en ? 'زبان برنامه انگلیسی شد' : 'زبان برنامه فارسی شد', en ? 'App language set to English' : 'App language set to Persian');
    }
    case 'motion': case 'motion-reduce': case 'auto': case 'full': {
      if (!ids.has('motion') && !ids.has('motion-reduce')) return null;
      if (!changes(act) && !act.has('off') && !act.has('close')) return null;
      const off = act.has('off') || act.has('close');
      const motion = ids.has('auto') ? 'auto' : ids.has('motion-reduce') ? (off ? 'full' : 'reduce') : ids.has('full') ? 'full' : off ? 'reduce' : act.has('on') ? 'full' : '';
      if (!motion) return null;
      return cmd('motion', motion, motion === 'auto' ? 'حرکت روی حالت خودکار قرار گرفت' : motion === 'reduce' ? 'کاهش حرکت فعال شد' : 'حرکت کامل فعال شد',
        motion === 'auto' ? 'Motion set to automatic' : motion === 'reduce' ? 'Reduced motion enabled' : 'Full motion enabled');
    }
    case 'key-sound':
      return state ? cmd('key-sound', state, state === 'on' ? 'صدای کلیدها روشن شد' : 'صدای کلیدها خاموش شد', state === 'on' ? 'Key sounds enabled' : 'Key sounds disabled') : null;
    case 'vibration':
      return state ? cmd('vibration', state, state === 'on' ? 'بازخورد لرزشی روشن شد' : 'بازخورد لرزشی خاموش شد', state === 'on' ? 'Vibration enabled' : 'Vibration disabled') : null;
    case 'feedback': return goes(act) ? cmd('open-feedback', undefined, 'تنظیمات بازخورد کلیدها باز شد', 'Key feedback settings opened') : null;
    case 'sci': case 'decimal': {
      if (ids.has('sci') && ids.has('decimal')) return null;
      if (!changes(act) && !act.has('off')) return null;
      const sci = (id === 'sci') !== act.has('off');
      return cmd('scientific', sci ? 'sci' : 'decimal', sci ? 'نمایش نماد علمی فعال شد' : 'نمایش اعشاری فعال شد', sci ? 'Scientific notation enabled' : 'Decimal display enabled');
    }
    case 'more': case 'memory': {
      const closing = act.has('close') || act.has('off');
      if (!closing && !goes(act)) return null;
      if (id === 'memory') return cmd('memory-panel', closing ? 'close' : 'open', closing ? 'پنل حافظه بسته شد' : 'پنل حافظهٔ ماشین‌حساب باز شد', closing ? 'Memory panel closed' : 'Calculator memory panel opened');
      return cmd('more-panel', closing ? 'close' : 'open', closing ? 'پنل نمادهای بیشتر بسته شد' : 'پنل نمادهای بیشتر باز شد', closing ? 'More symbols panel closed' : 'More symbols panel opened');
    }
    case 'filter-exact': case 'filter-approx': case 'filter-all': {
      if (!changes(act) && !act.has('filter')) return null;
      const f = id.slice(7);
      return cmd('history-filter', f, f === 'exact' ? 'فقط محاسبات دقیق نمایش داده می‌شوند' : f === 'approx' ? 'محاسبات تقریبی نمایش داده می‌شوند' : 'همهٔ محاسبات نمایش داده می‌شوند',
        f === 'exact' ? 'Showing exact calculations' : f === 'approx' ? 'Showing approximate calculations' : 'Showing all calculations');
    }
    case 'radians': case 'degrees': {
      if (!changes(act)) return null;
      const rad = id === 'radians';
      return cmd('angle', rad ? 'rad' : 'deg', rad ? 'حالت رادیان فعال شد' : 'حالت درجه فعال شد', rad ? 'Radian mode enabled' : 'Degree mode enabled');
    }
    case 'theme-previous': return changes(act) || act.has('restore') || act.has('back') ? cmd('theme-previous', undefined, 'تم قبلی برگشت', 'Previous theme restored') : null;
    default: return null;
  }
}
function clarify(fa, en, options) { return { type: 'clarify', fa, en, options }; }

function controlCommand(c, a) {
  const act = a.actions;
  const off = act.has('off') || act.has('close');
  const name = { fa: c.label.fa, en: c.label.en };
  if (c.toggle && (off || act.has('on') || act.has('open'))) return cmd('set-control', c.key, name.fa + (off ? ' خاموش شد' : ' روشن شد'), name.en + (off ? ' off' : ' on'), { state: !off });
  const ok = act.has('press') || (act.has('copy') && c.key.startsWith('copy')) || (c.solve && (act.has('press') || act.has('solve') || !act.size)) ||
    (act.has('reset') && /reset|orderReset|resetView/.test(c.key)) || (!c.word && (act.has('open') || act.has('set') || act.has('on'))) || (act.has('close') && /close|cancel/i.test(c.key));
  if (!ok || off && !/close|cancel/i.test(c.key)) return null;
  return cmd('press', c.key, name.fa + ' اجرا شد', name.en + ' done');
}

const CONTAINERS = {
  tools: e => e.kind === 'tool' || (e.control && /^tool/.test(e.control.ctx)) || (e.control && e.control.ctx === 'tools'),
  math: e => e.kind === 'solver' || (e.control && /^solver/.test(e.control.ctx)) || (e.field && /^solver/.test(e.field.ctx)),
  themes: e => e.kind === 'theme' || (e.control && /^theme/.test(e.control.ctx)),
  calc: e => (e.control && /^(calc|memory)/.test(e.control.ctx)) || (e.kind === 'subject' && ['sci', 'decimal', 'radians', 'degrees', 'memory', 'more'].includes(e.id)),
  history: e => (e.control && e.control.ctx === 'history') || (e.kind === 'subject' && e.id.startsWith('filter-')),
  bot: e => e.control && e.control.ctx === 'bot'
};

function contextMatches(entry, context) {
  const ctx = (entry.control || entry.field || {}).ctx;
  if (!ctx || !context) return false;
  const [head, sub] = ctx.split(':');
  if (head === 'tool') return context.panel === 'tools' && (!sub || context.tool === sub);
  if (head === 'solver') return context.panel === 'math' && (context.solver === sub || (context.solver === 'derivative' && sub === 'integral'));
  if (head === 'calc' || head === 'calc-more') return context.panel === 'calc';
  if (head === 'keystudio') return !!context.keystudio;
  if (head === 'feedback' || head === 'settings' || head === 'layout-menu') return !!context.settings;
  if (head === 'themestudio') return context.panel === 'themes';
  return context.panel === head;
}

/* Pick the meaning of one or more heard targets. */
function fromTargets(a, context) {
  let spans = a.spans;
  if (spans.length > 1) {
    const filtered = spans.filter(span => !span.entries.every(e => e.kind === 'panel' && CONTAINERS[e.id] &&
      spans.some(other => other !== span && other.entries.some(CONTAINERS[e.id]))));
    if (filtered.length) spans = filtered;
  }
  const entries = spans.flatMap(s => s.entries);
  const ids = new Set(entries.filter(e => e.kind === 'subject').map(e => e.id));
  const options = [];
  for (const entry of entries) {
    let command = null, rank = 0;
    if (entry.kind === 'subject') { command = subjectCommand(entry.id, a, a, ids); rank = 80; }
    else if (entry.kind === 'theme') {
      if ((a.themeWord || (context && context.panel === 'themes')) && changes(a.actions)) { command = themeCommand(entry.id); rank = 90; }
    } else if (entry.kind === 'panel') { if (goes(a.actions)) { command = panelCommand(entry.id); rank = a.hint.view ? 65 : 60; } }
    else if (entry.kind === 'tool') { if (goes(a.actions)) { command = toolCommand(entry.id); rank = a.hint.tool ? 70 : 55; } }
    else if (entry.kind === 'solver') { if (goes(a.actions)) { command = solverCommand(entry.id); rank = 54; } }
    else if (entry.kind === 'control') {
      command = controlCommand(entry.control, a);
      rank = contextMatches(entry, context) ? 100 : (a.hint.press && a.actions.has('press')) ? 75 : 40;
    }
    if (command) options.push({ command, rank, entry });
  }
  if (!options.length) return null;
  options.sort((x, y) => y.rank - x.rank);
  const same = (x, y) => x.command.type === y.command.type && x.command.value === y.command.value && x.command.state === y.command.state;
  const top = options.filter(o => o.rank === options[0].rank);
  if (top.some(o => !same(o, top[0]))) {
    if (top.every(o => o.entry.kind === 'control')) {
      return clarify('کدام بخش؟ اول آن بخش را باز کنید.', 'Which one? Open that section first.', top.map(o => o.entry.id));
    }
    return null;
  }
  /* A second, unrelated target means we did not understand the sentence. */
  const used = options[0];
  for (const span of spans) {
    const related = span.entries.some(e => e === used.entry || e.kind === 'subject' && ids.size > 1 ||
      (e.kind === 'panel' && CONTAINERS[e.id] && CONTAINERS[e.id](used.entry)) || e.kind === 'panel' && used.entry.kind === 'subject' && CONTAINERS[e.id] && CONTAINERS[e.id](used.entry));
    if (!related) return null;
  }
  return used.command;
}

function historySearchQuery(text) {
  const patterns = [
    /(?:در\s+)?تاریخچه(?:\s+(?:محاسبات|قبلی))?.*?(?:برای|دنبال)\s+(.+)$/u,
    /(?:جستجو|جست\s*وجو|بگرد|پیدا\s+کن).*?تاریخچه.*?(?:برای|دنبال)?\s+(.+)$/u,
    /\b(?:search|find)\s+(?:in\s+)?(?:the\s+)?history\s+(?:for\s+)?(.+)$/u
  ];
  return searchQuery(text, patterns);
}
function toolSearchQuery(text) {
  const patterns = [
    /(?:ابزارها?|ابزارهای\s+(?:محاسباتی|سریع)).*?(?:برای|دنبال)\s+(.+)$/u,
    /(?:جستجو|جست\s*وجو|بگرد|پیدا\s+کن).*?(?:در\s+)?ابزارها?.*?(?:برای|دنبال)?\s+(.+)$/u,
    /\b(?:search|find)\s+(?:the\s+)?tools?\s+(?:for\s+)?(.+)$/u
  ];
  return searchQuery(text, patterns);
}
function searchQuery(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1] && match[1].trim().length >= 2) {
      return match[1].trim().replace(/\s+(?:رو\s+)?(?:بگرد|بگردید|بگردین|پیدا کن|پیدا کنید|جستجو کن|جستجو کنید|search|find)$/u, '').trim();
    }
  }
  return '';
}

/* "from km to m", "5 کیلومتر رو به متر تبدیل کن", "واحد مقصد رو متر بذار" */
function unitCommand(tokens, context) {
  const found = [];
  const consumed = new Array(tokens.length).fill(false);
  for (let i = 0; i < tokens.length; i++) {
    const hits = UNIT_INDEX.filter(u => u.tokens.every((t, k) => tokens[i + k] === t));
    if (!hits.length) continue;
    const size = hits[0].tokens.length;
    found.push({ at: i, hits: hits.filter(h => h.tokens.length === size) });
    consumed.fill(true, i, i + size);
    i += size - 1;
  }
  if (!found.length || found.length > 2) return null;
  let tools = found[0].hits.map(h => h.tool);
  for (const f of found) tools = tools.filter(t => f.hits.some(h => h.tool === t));
  if (context && context.tool && tools.includes(context.tool)) tools = [context.tool];
  for (let i = 0; i < tokens.length; i++) {
    if (consumed[i]) continue;
    for (const item of INDEX.get(tokens[i]) || []) {
      if (item.entry.kind !== 'tool' || !tools.includes(item.entry.id) || !item.tokens.every((t, k) => tokens[i + k] === t && !consumed[i + k])) continue;
      tools = [item.entry.id];
      consumed.fill(true, i, i + item.tokens.length);
      break;
    }
  }
  if (tools.length !== 1) return null;
  const toolId = tools[0];
  let amount = null;
  const actions = new Set();
  for (let i = 0; i < tokens.length; i++) {
    if (consumed[i]) continue;
    const n = numberAt(tokens, i);
    if (n && amount === null) { amount = n.text; consumed.fill(true, i, n.next); i = n.next - 1; continue; }
    for (let size = Math.min(actionMax, tokens.length - i); size > 0; size--) {
      if (consumed.slice(i, i + size).some(Boolean)) continue;
      const hit = ACTIONS.get(tokens.slice(i, i + size).join(' '));
      if (hit) { actions.add(hit.id); consumed.fill(true, i, i + size); break; }
    }
  }
  if (!['convert', 'set', 'on', 'open', 'press'].some(x => actions.has(x))) return null;
  const sideWords = new Set(words('از from به to مبدا مقصد واحد تبدیل into'));
  if (tokens.some((t, i) => !consumed[i] && !FILLER.has(t) && !sideWords.has(t))) return null;
  const command = { type: 'unit', value: toolId, fa: 'واحد تبدیل تنظیم شد', en: 'Conversion units set' };
  if (amount !== null) command.amount = amount;
  const value = f => f.hits.find(h => h.tool === toolId).value;
  const isTarget = (f, index) => {
    for (let i = f.at - 1; i >= 0 && i >= f.at - 3; i--) {
      if (['به', 'to', 'مقصد', 'into'].includes(tokens[i])) return true;
      if (['از', 'from', 'مبدا'].includes(tokens[i])) return false;
    }
    if (tokens.includes('مقصد')) return true;
    return index === 1;
  };
  found.forEach((f, i) => { command[isTarget(f, i) ? 'to' : 'from'] = value(f); });
  return command.from && command.to && command.from === command.to ? null : command;
}

/* Keypad entry: "عدد ۱۲۵ رو وارد کن", "press two plus three equals" */
function keypadCommand(tokens, a) {
  if (!a.actions.has('press') && !a.actions.has('type') && !(a.actions.has('open') && tokens[0] === 'enter')) return null;
  const operators = [['به علاوه', '+'], ['بعلاوه', '+'], ['جمع', '+'], ['plus', '+'], ['منها', '−'], ['minus', '−'], ['ضربدر', '×'], ['ضرب در', '×'], ['ضرب', '×'], ['times', '×'],
    ['تقسیم بر', '÷'], ['تقسیم', '÷'], ['divided by', '÷'], ['ممیز', '.'], ['point', '.'], ['مساوی', '='], ['equals', '=']].map(([p, k]) => [phrase(p), k]);
  let keys = '', digits = false;
  for (let i = 0; i < tokens.length; i++) {
    const op = operators.find(([p]) => p.every((t, k) => tokens[i + k] === t));
    if (op && digits) { keys += op[1]; i += op[0].length - 1; continue; }
    const n = integerAt(tokens, i);
    if (n) { keys += n.text; digits = true; i = n.next - 1; continue; }
    let size = 0;
    for (let s = Math.min(actionMax, tokens.length - i); s > 0 && !size; s--) if (ACTIONS.has(tokens.slice(i, i + s).join(' '))) size = s;
    if (size) { i += size - 1; continue; }
    if (!FILLER.has(tokens[i])) return null;
  }
  if (!digits || keys.length > 30) return null;
  return { type: 'keys', value: keys, fa: 'وارد شد: ' + keys, en: 'Entered ' + keys };
}

function fieldCommand(tokens, context) {
  const a = analyse(tokens);
  if (!['set', 'type', 'press', 'open', 'on'].some(x => a.actions.has(x))) return null;
  const candidates = [];
  for (let i = 0; i < tokens.length; i++) {
    for (const item of INDEX.get(tokens[i]) || []) {
      if (item.entry.kind !== 'field') continue;
      let j = i, k = 0;
      while (k < item.tokens.length && j < tokens.length) {
        if (tokens[j] === item.tokens[k]) { j++; k++; } else if (k && (tokens[j] === 'رو' || tokens[j] === 'را')) j++; else break;
      }
      if (k === item.tokens.length) candidates.push({ entry: item.entry, start: i, end: j, size: k });
    }
  }
  if (!candidates.length) return null;
  const longest = Math.max(...candidates.map(c => c.size));
  let best = candidates.filter(c => c.size === longest);
  const inContext = best.filter(c => contextMatches(c.entry, context));
  if (inContext.length) best = inContext;
  const span = best[0];
  let value = null;
  const used = tokens.map((_, i) => i >= span.start && i < span.end);
  for (let i = 0; i < tokens.length; i++) {
    if (used[i]) continue;
    const n = value === null ? numberAt(tokens, i) : null;
    if (n && !used.slice(i, n.next).some(Boolean)) { value = n.text; used.fill(true, i, n.next); i = n.next - 1; continue; }
    let size = 0;
    for (let s = Math.min(actionMax, tokens.length - i); s > 0 && !size; s--) if (ACTIONS.has(tokens.slice(i, i + s).join(' '))) size = s;
    if (size) { used.fill(true, i, i + size); i += size - 1; continue; }
    if (FILLER.has(tokens[i]) || ['برابر', 'مساوی', 'بشه', 'باشه', 'equal'].includes(tokens[i])) used[i] = true;
  }
  if (value === null || used.includes(false)) return null;
  if (best.length > 1) return clarify('کدام فیلد؟ اول آن بخش را باز کنید.', 'Which field? Open that section first.', best.map(c => c.entry.id));
  const f = span.entry.field;
  return { type: 'input', value: f.key, text: value, fa: f.label.fa + ' = ' + value, en: f.label.en + ' = ' + value };
}

function parseClause(text, context) {
  const tokens = words(text).map(canonical);
  if (!tokens.length) return null;
  if (tokens.some(t => QUESTION.has(t))) return null;

  if (/(?:جستجو|بگرد|پیدا کن|\bsearch\b|\bfind\b|\blook for\b)/u.test(text) && !/پاک کردن|\bclear\b/u.test(text)) {
    for (const [type, extract, fa, en, subjectPattern] of [
      ['history-search', historySearchQuery, 'جست‌وجوی تاریخچه: ', 'History search: ', /تاریخچه|history/u],
      ['tool-search', toolSearchQuery, 'جست‌وجوی ابزارها: ', 'Tool search: ', /ابزار|tools?/u]]) {
      const query = subjectPattern.test(text) ? extract(text) : '';
      if (query) return cmd(type, query, fa + query, en + query);
    }
  }

  const a = analyse(tokens);
  if (a.actions.size || a.spans.length) {
    /* A number that is part of a matched control name is not a value. */
    const inControl = i => a.spans.some(s => i >= s.start && i < s.end && s.entries.some(e => e.kind === 'control') && !s.entries.some(e => e.control && e.control.digit !== undefined));
    const numeric = tokens.some((t, i) => !inControl(i) && numberAt(tokens, i));
    if (numeric) {
      const field = fieldCommand(tokens, context);
      if (field) return field;
      const unit = unitCommand(tokens, context);
      if (unit) return unit;
      const keys = keypadCommand(tokens, a);
      if (keys) return keys;
    } else {
      const unit = unitCommand(tokens, context);
      if (unit && (unit.from || unit.to) && !a.spans.some(s => s.entries.some(e => e.kind === 'theme' || e.kind === 'control'))) return unit;
    }
  }

  /* "تم روشن کن": the colour word was also a verb. */
  if (a.themeWord && !a.spans.some(s => s.entries.some(e => e.kind === 'theme')) && /(?:تم|پوسته) روشن (?:کن|بکن)/u.test(text)) return themeCommand('light');

  if (a.rest.length) return null;
  if (!a.spans.length) return contextCommand(a, context);
  if (!a.actions.size) {
    if (a.spans.length === 1 && a.spans[0].entries.some(e => e.control && e.control.solve && contextMatches(e, context))) return fromTargets(a, context);
    return null;
  }
  if (a.actions.has('filter') && a.spans.every(s => s.entries.some(e => e.id === 'history'))) {
    return clarify('دقیق، تقریبی یا همه؟', 'Exact, approximate or all?', ['filter-exact', 'filter-approx', 'filter-all']);
  }
  return fromTargets(a, context);
}

/* "this", "it", "again": only with a recent, unambiguous referent. */
function contextCommand(a, context) {
  const act = a.actions;
  const last = context && context.last;
  if (a.again && last && (act.has('press') || act.has('open') || act.has('set') || !act.size)) {
    return ['press', 'keys', 'navigate', 'tool', 'theme', 'solver-section'].includes(last.type) ? Object.assign({}, last) : null;
  }
  if (!act.size || !(a.reference || a.impliedObject)) return null;
  const ask = clarify('منظورتان کدام مورد است؟', 'Which item do you mean?', []);
  if (!last) return ask;
  const closing = act.has('close') || act.has('off');
  const opening = act.has('open') || act.has('on') || act.has('press');
  if (!closing && !opening) return ask;
  const state = closing ? 'close' : 'open';
  switch (last.type) {
    case 'app-settings': return Object.assign({}, last, { value: state, fa: 'تنظیمات برنامه', en: 'App settings' });
    case 'more-panel': case 'memory-panel': return Object.assign({}, last, { value: state });
    case 'fullscreen': case 'key-sound': case 'vibration': return Object.assign({}, last, { value: closing ? 'off' : 'on' });
    case 'set-control': return Object.assign({}, last, { state: !closing });
    case 'tool': return closing ? cmd('press', 'tool.close', 'ابزار بسته شد', 'Tool closed') : Object.assign({}, last);
    case 'mute-mic': case 'unmute-mic': return subjectCommand('mic', a, a, new Set());
    case 'mute-speaker': case 'unmute-speaker': return subjectCommand('speaker', a, a, new Set());
    case 'navigate': case 'theme': case 'solver-section': return closing ? ask : Object.assign({}, last);
    default: return ask;
  }
}

/* A bare answer ("دما") right after a clarifying question. */
function answerClarification(text, context) {
  const tokens = words(text).map(canonical);
  const a = analyse(tokens);
  if (a.rest.length || a.spans.length !== 1) return null;
  const entry = a.spans[0].entries.find(e => context.pending.includes(e.id));
  if (!entry) return null;
  const open = Object.assign({}, a, { actions: new Set(['open', 'set']) });
  if (entry.kind === 'tool') return toolCommand(entry.id);
  if (entry.kind === 'subject') return subjectCommand(entry.id, open, open, new Set([entry.id, 'language']));
  return null;
}

const CONNECTOR = /\s+(?:و بعدش|و بعد|بعدش|بعد از ان|و سپس|سپس|and then|after that|then|و|and)\s+/u;

/* context = { panel, tool, solver, settings, keystudio, last, pending } - all optional. */
export function parseVoiceCommand(value, context) {
  const text = repair(value);
  if (!text || text.length > 240 || NEGATION.test(text)) return null;
  if (context && context.pending && context.pending.length) {
    const answer = answerClarification(text, context);
    if (answer) return answer;
  }
  const whole = parseClause(text, context);
  if (whole && whole.type !== 'clarify') return whole;
  const clauses = text.split(CONNECTOR).filter(Boolean);
  if (clauses.length > 1 && clauses.length <= 4) {
    const steps = [];
    let running = context;
    for (const clause of clauses) {
      const step = parseClause(clause, running);
      if (!step || step.type === 'clarify') return whole;
      steps.push(step);
      running = advanceContext(running, step);
    }
    return { type: 'sequence', value: steps.map(s => s.type + ':' + (s.value || '')).join('>'), steps, fa: 'فرمان‌ها اجرا شدند', en: 'Commands completed' };
  }
  return whole;
}

/* How the screen will look after a step, so later steps resolve against it. */
export function advanceContext(context, command) {
  const next = Object.assign({}, context, { last: command });
  if (command.type === 'navigate') next.panel = command.value;
  else if (command.type === 'tool') Object.assign(next, { panel: 'tools', tool: command.value });
  else if (command.type === 'solver-section') Object.assign(next, { panel: 'math', solver: command.value });
  return next;
}

/* Only idempotent commands may run from an unfinished transcript. */
const INTERIM_SAFE = new Set(['navigate', 'tool', 'theme', 'solver-section', 'app-settings', 'fullscreen', 'language', 'motion', 'key-sound', 'vibration',
  'open-feedback', 'open-studio', 'open-settings', 'mute-mic', 'unmute-mic', 'mute-speaker', 'unmute-speaker', 'stop-conversation', 'disable-control', 'enable-control',
  'angle', 'scientific', 'more-panel', 'memory-panel', 'history-filter', 'history-search', 'tool-search']);
export const isInterimSafe = command => !!command && INTERIM_SAFE.has(command.type);
/* A Persian command ending in its verb is complete; no longer phrase can follow. */
export function isComplete(value) {
  const text = repair(value);
  return /[\u0600-\u06ff]/u.test(text) && analyse(words(text).map(canonical)).trailingVerb;
}

export const VOICE_CATALOG = Object.freeze({
  panels: TARGETS.filter(t => t.kind === 'panel').map(t => t.id), tools: TARGETS.filter(t => t.kind === 'tool').map(t => t.id),
  themes: TARGETS.filter(t => t.kind === 'theme').map(t => t.id), solvers: SOLVER_ELEMENTS.map(([id, element]) => ({ id, element })),
  indexedPhrases: [...PREPARED_MATCH_INDEX.values()].reduce((n, b) => n + b.length, 0)
});
