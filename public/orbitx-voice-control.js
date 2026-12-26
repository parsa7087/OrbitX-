const VERSION = '1.1.0';
const CONTROL_KEY = 'orbitx-voice-control-enabled-v1';
const DEDUPE_MS = 1250;
const INTERIM_STABILITY_MS = 135;

const PANELS = [
  ['calc', ['ماشین حساب', 'ماشینحساب', 'حساب', 'ماشین حساب علمی', 'ماشین حساب مهندسی', 'calculator', 'scientific calculator', 'calculator panel']],
  ['history', ['تاریخچه', 'تاریخچه محاسبات', 'سوابق محاسبات', 'محاسبات قبلی', 'history', 'calculation history', 'recent calculations']],
  ['tools', ['ابزارها', 'ابزارهای محاسباتی', 'ابزارهای سریع', 'ابزار کاربردی', 'tools', 'quick tools', 'utilities']],
  ['math', ['حلگر', 'حل گر', 'حل گر ریاضی', 'حلگر ریاضی', 'حل مسائل', 'حل مسئله', 'حل معادلات', 'math solver', 'solver', 'math tools']],
  ['themes', ['تم ها', 'تم', 'گالری تم', 'پوسته ها', 'ظاهر برنامه', 'رنگ بندی', 'themes', 'theme gallery', 'appearance', 'app theme']],
  ['bot', ['بات', 'چت بات', 'دستیار', 'گفتگوی هوشمند', 'گفتگو با هوش مصنوعی', 'ربات', 'orbit bot', 'chatbot', 'assistant', 'bot']]
].map(([id, aliases]) => ({ id, aliases }));

const TOOLS = [
  ['percent', ['درصد', 'درصدگیری', 'محاسبه درصد', 'درصد یک عدد', 'percentage', 'percent', 'percentage calculator']],
  ['quadratic', ['معادله درجه دو', 'معادله درجه دوم', 'حل معادله درجه دو', 'معادله دوم', 'معادله مربعی', 'quadratic', 'quadratic equation', 'quadratic solver']],
  ['mean', ['میانگین', 'میانگین اعداد', 'میانگین گیری', 'میانگین حسابی', 'average', 'mean', 'average calculator']],
  ['convert', ['تبدیل سرعت', 'مبدل سرعت', 'سرعت سنج', 'واحد سرعت', 'speed conversion', 'speed converter', 'speed unit converter']],
  ['stats', ['آمار', 'آمار توصیفی', 'آمار داده ها', 'تحلیل آماری', 'statistics', 'stats', 'descriptive statistics']],
  ['circle', ['دایره', 'محاسبه دایره', 'محاسبات دایره', 'محیط و مساحت دایره', 'circle', 'circle calculator']],
  ['temperature', ['دما', 'تبدیل دما', 'مبدل دما', 'حرارت', 'درجه حرارت', 'temperature', 'temperature converter', 'temperature conversion']],
  ['time', ['زمان', 'تبدیل زمان', 'مبدل زمان', 'واحد زمان', 'time', 'time converter', 'time conversion']],
  ['date', ['تاریخ', 'تبدیل تاریخ', 'مبدل تاریخ', 'تقویم', 'date', 'date converter', 'calendar converter']],
  ['length', ['طول', 'تبدیل طول', 'مبدل طول', 'واحد طول', 'فاصله', 'length', 'length converter', 'length conversion']],
  ['area', ['مساحت', 'تبدیل مساحت', 'مبدل مساحت', 'واحد مساحت', 'area', 'area converter', 'area conversion']],
  ['pressure', ['فشار', 'تبدیل فشار', 'مبدل فشار', 'واحد فشار', 'pressure', 'pressure converter', 'pressure conversion']],
  ['volume', ['حجم', 'تبدیل حجم', 'مبدل حجم', 'واحد حجم', 'volume', 'volume converter', 'volume conversion']],
  ['energy', ['انرژی', 'تبدیل انرژی', 'مبدل انرژی', 'واحد انرژی', 'energy', 'energy converter', 'energy conversion']],
  ['force', ['نیرو', 'تبدیل نیرو', 'مبدل نیرو', 'واحد نیرو', 'force', 'force converter', 'force conversion']],
  ['density', ['چگالی', 'دانسیته', 'تبدیل چگالی', 'واحد چگالی', 'density', 'density converter', 'density conversion']],
  ['power', ['توان', 'تبدیل توان', 'مبدل توان', 'قدرت', 'واحد توان', 'power', 'power converter', 'power conversion']]
].map(([id, aliases]) => ({ id, aliases }));

const THEMES = [
  ['orbit', ['تاریک', 'تیره', 'حالت تاریک', 'پیش فرض', 'پیشفرض', 'orbit', 'dark', 'dark mode', 'default theme']],
  ['light', ['روشن', 'حالت روشن', 'سفید', 'light', 'light mode']],
  ['midnight', ['نیمه شب', 'نیمه‌شب', 'midnight']],
  ['emerald', ['زمردی', 'سبز زمردی', 'emerald']],
  ['aurora', ['شفق', 'آورورا', 'aurora']],
  ['sunset', ['غروب', 'خورشیدی غروب', 'sunset']],
  ['rose', ['رز', 'صورتی', 'rose']],
  ['graphite', ['گرافیت', 'گرافیتی', 'graphite']],
  ['cobalt', ['کبالت', 'آبی کبالت', 'cobalt']],
  ['amethyst', ['آمیتیست', 'بنفش', 'amethyst']],
  ['citrus', ['مرکبات', 'لیمو', 'citrus']],
  ['copper', ['مسی', 'مس', 'copper']],
  ['neonflux', ['نئون', 'نئونی', 'neon flux', 'neonflux']],
  ['oceandeep', ['اقیانوس عمیق', 'اقیانوس', 'آبی اقیانوسی', 'oceandeep', 'ocean deep']],
  ['solarflare', ['شراره خورشیدی', 'خورشیدی', 'solar flare', 'solarflare']],
  ['cherrypulse', ['ضربان گیلاس', 'گیلاسی', 'cherry pulse', 'cherrypulse']],
  ['obsidian', ['ابسیدین', 'مشکی', 'سیاه', 'obsidian']],
  ['sakura', ['ساکورا', 'شکوفه گیلاس', 'sakura']],
  ['mintgelato', ['نعنایی', 'بستنی نعنایی', 'mint gelato', 'mintgelato']],
  ['saffron', ['زعفرانی', 'طلایی زعفرانی', 'saffron']],
  ['lavendermist', ['مه اسطوخودوس', 'اسطوخودوس', 'یاسی', 'lavender mist', 'lavendermist']],
  ['lapisgold', ['لاجوردی طلایی', 'لاجوردی', 'lapis gold', 'lapisgold']]
].map(([id, aliases]) => ({ id, aliases }));


const SOLVER_SECTIONS = [
  ['fraction', 'solveFraction', ['کسر', 'کسرها', 'محاسبه کسر', 'محاسبه کسرها', 'حل کسر', 'حل کسرها', 'ماشین حساب کسر', 'fraction', 'fractions', 'fraction calculator', 'fraction solver']],
  ['inequality', 'solveIneq', ['نامعادله', 'نامعادله خطی', 'حل نامعادله', 'حل نامعادله خطی', 'معادله نامساوی', 'inequality', 'linear inequality', 'inequality solver']],
  ['system', 'solveSystem', ['دستگاه', 'دستگاه معادلات', 'دستگاه دو معادله', 'دستگاه معادلات خطی', 'حل دستگاه', 'حل دستگاه معادلات', 'system of equations', 'linear system', 'equation system']],
  ['matrix', 'solveMatrix', ['ماتریس', 'ماتریس ها', 'محاسبات ماتریس', 'عملیات ماتریس', 'حل ماتریس', 'matrix', 'matrices', 'matrix calculator', 'matrix operations']],
  ['trig', 'trigGraphCard', ['نمودار مثلثاتی', 'نمودار توابع مثلثاتی', 'نمودار سینوس', 'نمودار کسینوس', 'رسم نمودار مثلثاتی', 'تابع مثلثاتی', 'trigonometric graph', 'trig graph', 'trigonometry graph']],
  ['limit', 'limitCalculatorCard', ['حد', 'حد تابع', 'محاسبه حد', 'ماشین حساب حد', 'حل حد', 'حد و پیوستگی', 'limit', 'limits', 'limit calculator']],
  ['derivative', 'calculusDerivativeTab', ['مشتق', 'مشتق گیری', 'مشتق گیری تابع', 'حل مشتق', 'مشتق تابع', 'مشتق حسابان', 'derivative', 'differentiate', 'differentiation']],
  ['integral', 'calculusIntegralTab', ['انتگرال', 'انتگرال گیری', 'انتگرال گیری تابع', 'حل انتگرال', 'انتگرال تابع', 'integral', 'integrate', 'integration']]
].map(([id, element, aliases]) => ({ id, element, aliases }));

const TARGET_STOP_WORDS = new Set((
  'لطفا خواهشا خواهش میکنم میشه میتونی میتونید میخواهم میخوام میخام میخاستم میخواستم یه یک من منو من را برای برام برامن لطفا please kindly can could would you will i want to for me the a an app program section panel page tab screen tool go goto into in my bring up open show switch change set apply select enable disable turn on off take navigate enter launch visit برو بروید برم بریم برو تو به داخل تو صفحه بخش قسمت تب پنل منو رو را واسه به سمت سمت بالا باز بازش کن کنید کنی کنین بکن بکنش بیار بیاربالا نشون نمایش بده بدید انتخاب اعمال فعال خاموش قطع وصل ساکت بیصدا mute unmute ممنون زحمت ابزار'
).split(' '));

const PREPARED_MATCH_INDEX = new Map();
const KNOWN_TARGET_TOKENS = new Set();
for (const group of [PANELS, TOOLS, THEMES, SOLVER_SECTIONS]) {
  const prepared = [];
  for (const entry of group) {
    for (const alias of entry.aliases) {
      const phrase = normalizeVoiceCommand(alias).split(' ')
        .filter(token => token && !TARGET_STOP_WORDS.has(token));
      if (!phrase.length) continue;
      phrase.forEach(token => KNOWN_TARGET_TOKENS.add(token));
      prepared.push({ entry, phrase, joinedLength: phrase.join('').length });
    }
  }
  PREPARED_MATCH_INDEX.set(group, prepared);
}

const NEGATIVE_ACTION = /(?:\b(?:dont|do not|never|not|cannot|can't|won't)\b|نکن(?:م|ی|ید|ه|ین|ش)?|نکنه|انجام نده|اجرا نکن)/u;
const OPEN_COMMAND = /(?:\b(?:open|show(?:\s+me)?|bring(?:\s+me)?(?:\s+up)?|go\s+to|goto|switch\s+to|navigate\s+to|take\s+me\s+to|enter|launch|visit|display|load|pull\s+up)\b|(?:باز(?:ش)?\s+(?:کن|کنی|کنید|کنین|بکن|بکنید)|بیار(?:ی|ید)?(?:\s+بالا)?|نشون\s+بده|نشونم\s+بده|نمایش\s+بده|نمایش\s+بدهید|برو(?:ید)?(?:\s+(?:به|تو|داخل|سمت))?|برم\s+(?:به|تو|داخل)|بریم\s+(?:به|تو|داخل)|ببر(?:م)?\s+(?:به|تو|داخل)|وارد\s+شو|وارد\s+بشو|بزن\s+به|بیارش|بیار\s+بالا))/u;
const CHANGE_COMMAND = /(?:\b(?:set|apply|change|switch\s+to|select|enable|disable|turn\s+(?:on|off)|choose)\b|(?:فعال\s+(?:کن|کنید|کنین|بکن|بکنید)|غیرفعال\s+(?:کن|کنید|کنین)|اعمال\s+کن|انتخاب\s+کن|بذار|بگذار|عوض\s+کن|تغییر\s+بده|تغییر\s+کن|روشن\s+کن|خاموش\s+کن|وصل\s+کن|بزن|تنظیم\s+کن))/u;
const ENABLE_COMMAND = /(?:\b(?:enable|turn\s+on|switch\s+on|activate)\b|(?:فعال|روشن|وصل)\s+(?:کن|کنید|کنین|بکن|بکنید)|(?:انگلیسی|فارسی)\s+(?:کن|بکن))/u;
const DISABLE_COMMAND = /(?:\b(?:disable|turn\s+off|switch\s+off|deactivate)\b|(?:خاموش|غیرفعال|غیر\s+فعال|قطع)\s+(?:کن|کنید|کنین|بکن|بکنید))/u;
const MUTE_COMMAND = /(?:\b(?:mute|silence|disable)\b|\bturn\s+off\b|\bstop\s+audio\b|(?:بی\s*صدا|بیصدا|ساکت|قطع|خاموش)(?:ش)?\s+(?:کن|کنید|کنین|بکن|بکنید|بکنش))/u;
const UNMUTE_COMMAND = /(?:\b(?:unmute|enable|resume\s+audio)\b|\bturn\s+on\b|(?:با\s+صدا|از\s+بی\s*صدا\s+خارج|از\s+حالت\s+سکوت\s+خارج|روشن|فعال|وصل)\s+(?:کن|کنید|کنین|بکن|بکنید))/u;
const END_CONVERSATION_COMMAND = /(?:\b(?:end|stop|finish|close|exit)\s+(?:the\s+)?(?:conversation|voice\s+mode|voice\s+chat)\b|(?:تمام(?:ش)?|تموم(?:ش)?|پایان|خاتمه|متوقف|قطع)(?:\s+(?:کن|کنید|کنین|بده|ببند))|ببند\s+(?:کن|کنید)?|خروج\s+کن)/u;
const CLOSE_COMMAND = /(?:\b(?:close|hide|exit|leave|collapse|turn\s+off|disable)\b|(?:ببند|ببندش|بسته\s+کن|جمع\s+کن|خارج\s+شو|برگرد|برو\s+بیرون|خاموش\s+کن|غیرفعال\s+کن))/u;
const SEARCH_COMMAND = /(?:\b(?:search|find|look\s+for)\b|(?:جستجو|جست\s*وجو|بگرد|پیدا\s+کن|دنبالش\s+بگرد))/u;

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

function tokenDistanceOne(a, b) {
  if (a === b) return true;
  if (!a || !b || Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  if (i < a.length || j < b.length) edits++;
  return edits <= 1;
}

function canonicalTargetToken(token, aliasTokens) {
  if (aliasTokens.has(token)) return token;
  if (token.length > 4 && token.endsWith('و') && aliasTokens.has(token.slice(0, -1))) return token.slice(0, -1);
  if (token.length > 5 && token.endsWith('رو') && aliasTokens.has(token.slice(0, -2))) return token.slice(0, -2);
  return token;
}


function targetTokens(value, alreadyNormalized = false) {
  const normalized = alreadyNormalized ? String(value || '') : normalizeVoiceCommand(value);
  return normalized.split(' ')
    .filter(Boolean)
    .filter(token => !TARGET_STOP_WORDS.has(token))
    .map(token => canonicalTargetToken(token, KNOWN_TARGET_TOKENS));
}

function findEntryMatch(value, entries, sharedTokens) {
  const heardTokens = sharedTokens || targetTokens(value);
  const prepared = PREPARED_MATCH_INDEX.get(entries) || [];
  let best = null;
  let bestScore = -1;
  for (const item of prepared) {
    const phrase = item.phrase;
    if (phrase.length > heardTokens.length) continue;
    for (let start = 0; start <= heardTokens.length - phrase.length; start++) {
      let edits = 0, matches = true;
      for (let j = 0; j < phrase.length; j++) {
        const heard = heardTokens[start + j], expected = phrase[j];
        if (heard === expected) continue;
        if (edits === 0 && tokenDistanceOne(heard, expected)) { edits++; continue; }
        matches = false;
        break;
      }
      if (!matches) continue;
      const score = phrase.length * 100 + item.joinedLength + (edits ? 0 : 4);
      if (score > bestScore) {
        best = { entry: item.entry, score };
        bestScore = score;
      } else if (score === bestScore && best && best.entry.id !== item.entry.id) {
        best = null;
      }
    }
  }
  return best;
}

function hasAction(text, pattern) {
  return pattern.test(text) && !NEGATIVE_ACTION.test(text);
}

function requestedOnOff(text) {
  const off = DISABLE_COMMAND.test(text) || MUTE_COMMAND.test(text) || CLOSE_COMMAND.test(text);
  const on = ENABLE_COMMAND.test(text) || UNMUTE_COMMAND.test(text) || OPEN_COMMAND.test(text);
  if (off === on) return null;
  return on ? 'on' : 'off';
}

function historySearchQuery(text) {
  const patterns = [
    /(?:در\s+)?تاریخچه(?:\s+(?:محاسبات|قبلی))?.*?(?:برای|دنبال)\s+(.+)$/u,
    /(?:جستجو|جست\s*وجو|بگرد|پیدا\s+کن).*?تاریخچه.*?(?:برای|دنبال)?\s+(.+)$/u,
    /\b(?:search|find)\s+(?:in\s+)?(?:the\s+)?history\s+(?:for\s+)?(.+)$/u
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1] && match[1].trim().length >= 2) return match[1].trim().replace(/\s+(?:بگرد|بگردید|بگردین|پیدا کن|پیدا کنید|جستجو کن|جستجو کنید|search|find)$/u, '').trim();
  }
  return '';
}

function toolSearchQuery(text) {
  const patterns = [
    /(?:ابزارها?|ابزارهای\s+(?:محاسباتی|سریع)).*?(?:برای|دنبال)\s+(.+)$/u,
    /(?:جستجو|جست\s*وجو|بگرد|پیدا\s+کن).*?(?:در\s+)?ابزارها?.*?(?:برای|دنبال)?\s+(.+)$/u,
    /\b(?:search|find)\s+(?:the\s+)?tools?\s+(?:for\s+)?(.+)$/u
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1] && match[1].trim().length >= 2) return match[1].trim();
  }
  return '';
}

export function parseVoiceCommand(value) {
  const text = normalizeVoiceCommand(value);
  if (!text || text.length > 240 || NEGATIVE_ACTION.test(text)) return null;
  const heardTokens = targetTokens(text, true);

  const mic = /(?:میکروفون(?:و)?|میکروفن|میک(?:روفون)?\b|mic\b|microphone)/u.test(text);
  const controlSubject = /(?:کنترل برنامه|کنترل صوتی|کنترل با صدا|voice control|app control|voice app control)/u.test(text);
  const keySoundSubject = /(?:صدای کلیدها|صدای دکمه ها|صدای دکمه|صدای صفحه کلید|key sounds?|keyboard sounds?)/u.test(text);
  const speaker = !controlSubject && !keySoundSubject &&
    /(?:صدای دستیار|صدای برنامه|بلندگو|اسپیکر|speaker|assistant audio|assistant voice|صدا)/u.test(text);
  const mutedAction = MUTE_COMMAND.test(text);
  const unmutedAction = UNMUTE_COMMAND.test(text);

  if (mic && mutedAction) return { type: 'mute-mic', fa: 'میکروفون بی‌صدا شد', en: 'Microphone muted' };
  if (mic && unmutedAction) return { type: 'unmute-mic', fa: 'میکروفون فعال شد', en: 'Microphone enabled' };
  if (speaker && mutedAction && !unmutedAction) return { type: 'mute-speaker', fa: 'صدای دستیار قطع شد', en: 'Assistant audio muted' };
  if (speaker && unmutedAction) return { type: 'unmute-speaker', fa: 'صدای دستیار فعال شد', en: 'Assistant audio enabled' };

  const conversationSubject = /(?:مکالمه|گفتگو|گفت و گو|چت صوتی|حالت صوتی|voice mode|conversation|voice chat)/u.test(text);
  if (conversationSubject && hasAction(text, END_CONVERSATION_COMMAND)) {
    return { type: 'stop-conversation', fa: 'مکالمه پایان یافت', en: 'Conversation ended' };
  }

  const voiceSettingsSubject = /(?:تنظیمات صدا|تنظیمات صوت|انتخاب صدا|صدای دستیار|صداهای دستیار|voice settings|assistant voice settings|voice selection|choose voice)/u.test(text);
  if (voiceSettingsSubject && hasAction(text, OPEN_COMMAND)) {
    return { type: 'open-settings', fa: 'تنظیمات صدای دستیار', en: 'Assistant voice settings' };
  }

  if (controlSubject && CHANGE_COMMAND.test(text)) {
    if (DISABLE_COMMAND.test(text)) return { type: 'disable-control', fa: 'کنترل صوتی برنامه خاموش شد', en: 'Voice app control disabled' };
    if (ENABLE_COMMAND.test(text)) return { type: 'enable-control', fa: 'کنترل صوتی برنامه روشن شد', en: 'Voice app control enabled' };
  }

  const state = requestedOnOff(text);
  const settingsSubject = /(?:تنظیمات(?: کلی| برنامه| اپلیکیشن)?|preferences|app settings|settings panel)/u.test(text);
  if (settingsSubject && (hasAction(text, OPEN_COMMAND) || hasAction(text, CLOSE_COMMAND))) {
    return { type: 'app-settings', value: CLOSE_COMMAND.test(text) ? 'close' : 'open',
      fa: CLOSE_COMMAND.test(text) ? 'تنظیمات برنامه بسته شد' : 'تنظیمات برنامه باز شد',
      en: CLOSE_COMMAND.test(text) ? 'App settings closed' : 'App settings opened' };
  }

  const themeStudioSubject = /(?:استودیو(?:ی)? تم|استودیوی شخصی سازی تم|شخصی سازی تم|سفارشی سازی تم|theme studio|custom theme studio|theme customizer)/u.test(text);
  if (themeStudioSubject && hasAction(text, OPEN_COMMAND)) {
    return { type: 'open-studio', value: 'theme', fa: 'استودیوی تم باز شد', en: 'Theme studio opened' };
  }
  const keyStudioSubject = /(?:استودیو(?:ی)? (?:دکمه|کلید)|استودیوی دکمه ها|شخصی سازی (?:دکمه|کلید)|سفارشی سازی (?:دکمه|کلید)|button studio|key studio|button customizer)/u.test(text);
  if (keyStudioSubject && hasAction(text, OPEN_COMMAND)) {
    return { type: 'open-studio', value: 'keys', fa: 'استودیوی کلیدها باز شد', en: 'Key studio opened' };
  }

  const fullscreenSubject = /(?:تمام صفحه|تمام‌صفحه|صفحه کامل|full screen|fullscreen)/u.test(text);
  const fullscreenState = state || (/(?:تمام صفحه|تمام‌صفحه|صفحه کامل)\s+(?:کن|بکن|فعال کن)/u.test(text) ? 'on' : null);
  if (fullscreenSubject && fullscreenState) {
    return { type: 'fullscreen', value: fullscreenState, fa: fullscreenState === 'on' ? 'حالت تمام‌صفحه فعال شد' : 'از حالت تمام‌صفحه خارج شد',
      en: fullscreenState === 'on' ? 'Fullscreen enabled' : 'Fullscreen disabled' };
  }

  const languageSubject = /(?:زبان برنامه|زبان رابط|زبان|language|app language)/u.test(text);
  const wantsEnglish = /(?:انگلیسی|english|انگلیش)/u.test(text);
  const wantsPersian = /(?:فارسی|پارسی|persian|farsi)/u.test(text);
  if (languageSubject && (CHANGE_COMMAND.test(text) || /(?:انگلیسی|فارسی)\s+(?:کن|بکن)/u.test(text)) && wantsEnglish !== wantsPersian) {
    return { type: 'language', value: wantsEnglish ? 'en' : 'fa',
      fa: wantsEnglish ? 'زبان برنامه انگلیسی شد' : 'زبان برنامه فارسی شد',
      en: wantsEnglish ? 'App language set to English' : 'App language set to Persian' };
  }
  if (!languageSubject && (wantsEnglish || wantsPersian) && /(?:زبان برنامه را|برنامه را|برنامه رو).*(?:کن|بکن)/u.test(text)) {
    return { type: 'language', value: wantsEnglish ? 'en' : 'fa',
      fa: wantsEnglish ? 'زبان برنامه انگلیسی شد' : 'زبان برنامه فارسی شد',
      en: wantsEnglish ? 'App language set to English' : 'App language set to Persian' };
  }

  const motionSubject = /(?:کاهش حرکت|حرکت(?: برنامه| رابط)?|انیمیشن ها|انیمیشن|motion|animations?)/u.test(text);
  if (motionSubject && (CHANGE_COMMAND.test(text) || OPEN_COMMAND.test(text) || /(?:خودکار|اتوماتیک|کامل)\s+کن/u.test(text))) {
    let motion = '';
    if (/(?:خودکار|اتوماتیک|automatic|auto)/u.test(text)) motion = 'auto';
    else if (/(?:کاهش|کم|روان تر? و ساده|غیرفعال کردن انیمیشن|خاموش|reduce|reduced|off|disable|turn off)/u.test(text)) motion = 'reduce';
    else if (/(?:کامل|عادی|همه حرکت|فعال کردن انیمیشن|روشن|full motion|full|normal|on|enable|turn on)/u.test(text)) motion = 'full';
    if (motion) return { type: 'motion', value: motion,
      fa: motion === 'auto' ? 'حرکت روی حالت خودکار قرار گرفت' : motion === 'reduce' ? 'کاهش حرکت فعال شد' : 'حرکت کامل فعال شد',
      en: motion === 'auto' ? 'Motion set to automatic' : motion === 'reduce' ? 'Reduced motion enabled' : 'Full motion enabled' };
  }

  if (keySoundSubject && state) {
    return { type: 'key-sound', value: state, fa: state === 'on' ? 'صدای کلیدها روشن شد' : 'صدای کلیدها خاموش شد',
      en: state === 'on' ? 'Key sounds enabled' : 'Key sounds disabled' };
  }
  const vibrationSubject = /(?:ویبره|لرزش|بازخورد لرزشی|vibration|haptic feedback|haptics)/u.test(text);
  if (vibrationSubject && state) {
    return { type: 'vibration', value: state, fa: state === 'on' ? 'بازخورد لرزشی روشن شد' : 'بازخورد لرزشی خاموش شد',
      en: state === 'on' ? 'Vibration enabled' : 'Vibration disabled' };
  }
  const feedbackSubject = /(?:بازخورد کلیدها|تنظیمات بازخورد|feedback settings|key feedback)/u.test(text);
  if (feedbackSubject && hasAction(text, OPEN_COMMAND)) {
    return { type: 'open-feedback', fa: 'تنظیمات بازخورد کلیدها باز شد', en: 'Key feedback settings opened' };
  }

  const scientificSubject = /(?:نماد علمی|نمایش علمی|حالت اعشاری|نمایش اعشاری|scientific notation|decimal notation|scientific format)/u.test(text);
  if (scientificSubject && (CHANGE_COMMAND.test(text) || OPEN_COMMAND.test(text))) {
    const sci = /(?:نماد علمی|نمایش علمی|scientific)/u.test(text);
    const decimal = /(?:اعشاری|decimal)/u.test(text);
    if (sci !== decimal) return { type: 'scientific', value: sci ? 'sci' : 'decimal',
      fa: sci ? 'نمایش نماد علمی فعال شد' : 'نمایش اعشاری فعال شد',
      en: sci ? 'Scientific notation enabled' : 'Decimal display enabled' };
  }

  const moreSubject = /(?:نمادهای بیشتر|نمادهای ریاضی|ابزارهای بیشتر|پنل نمادها|more symbols|more tools|symbol panel)/u.test(text);
  if (moreSubject && (hasAction(text, OPEN_COMMAND) || hasAction(text, CLOSE_COMMAND))) {
    const closing = CLOSE_COMMAND.test(text);
    return { type: 'more-panel', value: closing ? 'close' : 'open',
      fa: closing ? 'پنل نمادهای بیشتر بسته شد' : 'پنل نمادهای بیشتر باز شد',
      en: closing ? 'More symbols panel closed' : 'More symbols panel opened' };
  }

  const memorySubject = /(?:حافظه ماشین حساب|حافظه محاسباتی|حافظه و نمایش|calculator memory|calculation memory|memory panel)/u.test(text);
  if (memorySubject && hasAction(text, OPEN_COMMAND)) {
    return { type: 'memory-panel', fa: 'پنل حافظهٔ ماشین‌حساب باز شد', en: 'Calculator memory panel opened' };
  }

  const historySubject = /(?:تاریخچه|محاسبات قبلی|calculation history|history)/u.test(text);
  const filterExact = /(?:دقیق|موارد دقیق|exact)/u.test(text);
  const filterApprox = /(?:تقریبی|تخمینی|approximate|approx)/u.test(text);
  const filterAll = /(?:همه|تمام موارد|all entries|all history)/u.test(text);
  if (historySubject && (filterExact || filterApprox || filterAll) && hasAction(text, OPEN_COMMAND)) {
    const filter = filterExact ? 'exact' : filterApprox ? 'approx' : 'all';
    return { type: 'history-filter', value: filter,
      fa: filter === 'exact' ? 'فقط محاسبات دقیق نمایش داده می‌شوند' : filter === 'approx' ? 'محاسبات تقریبی نمایش داده می‌شوند' : 'همهٔ محاسبات نمایش داده می‌شوند',
      en: filter === 'exact' ? 'Showing exact calculations' : filter === 'approx' ? 'Showing approximate calculations' : 'Showing all calculations' };
  }
  if (historySubject && SEARCH_COMMAND.test(text)) {
    const query = historySearchQuery(text);
    if (query) return { type: 'history-search', value: query, fa: 'جست‌وجوی تاریخچه: ' + query, en: 'History search: ' + query };
  }

  const toolSearchSubject = /(?:ابزارها|ابزارهای محاسباتی|quick tools|tools? panel|tools?)/u.test(text);
  if (toolSearchSubject && SEARCH_COMMAND.test(text)) {
    const query = toolSearchQuery(text);
    if (query) return { type: 'tool-search', value: query, fa: 'جست‌وجوی ابزارها: ' + query, en: 'Tool search: ' + query };
  }

  const solverMatch = findEntryMatch(text, SOLVER_SECTIONS, heardTokens);
  if (solverMatch && hasAction(text, OPEN_COMMAND)) {
    return { type: 'solver-section', value: solverMatch.entry.id, fa: 'رفتن به بخش حل‌گر: ' + solverMatch.entry.id,
      en: 'Opening solver section: ' + solverMatch.entry.id };
  }

  const radians = /(?:رادیان|رادیانی|radians?|rad mode)/u.test(text);
  const degrees = /(?:حالت درجه|درجه ها|درجه‌ها|degree mode|degrees?)/u.test(text);
  if (radians && CHANGE_COMMAND.test(text)) return { type: 'angle', value: 'rad', fa: 'حالت رادیان فعال شد', en: 'Radian mode enabled' };
  if (degrees && CHANGE_COMMAND.test(text) && !/درجه (?:دو|دوم)/u.test(text)) return { type: 'angle', value: 'deg', fa: 'حالت درجه فعال شد', en: 'Degree mode enabled' };

  const themeSubject = /(?:تم|پوسته|رنگ بندی|ظاهر برنامه|theme|appearance)/u.test(text);
  if (themeSubject && CHANGE_COMMAND.test(text)) {
    const theme = findEntryMatch(text, THEMES, heardTokens)?.entry;
    if (theme) return { type: 'theme', value: theme.id, fa: 'تغییر تم', en: 'Change theme' };
  }

  if (!hasAction(text, OPEN_COMMAND)) return null;
  const panelMatch = findEntryMatch(text, PANELS, heardTokens);
  const toolMatch = findEntryMatch(text, TOOLS, heardTokens);
  if (panelMatch && toolMatch) {
    if (toolMatch.score > panelMatch.score) return { type: 'tool', value: toolMatch.entry.id, fa: 'باز کردن ابزار', en: 'Open tool' };
    if (panelMatch.score > toolMatch.score) return { type: 'navigate', value: panelMatch.entry.id, fa: 'رفتن به بخش برنامه', en: 'Navigate to app section' };
    return null;
  }
  if (toolMatch) return { type: 'tool', value: toolMatch.entry.id, fa: 'باز کردن ابزار', en: 'Open tool' };
  if (panelMatch) return { type: 'navigate', value: panelMatch.entry.id, fa: 'رفتن به بخش برنامه', en: 'Navigate to app section' };
  return null;
}

function installVoiceControl() {
  const doc = document;
  const root = doc.documentElement;
  let enabled = false;
  try { enabled = window.localStorage.getItem(CONTROL_KEY) === '1'; } catch (_) {}

  const langIsEnglish = () => root.lang === 'en';
  const wait = ms => new Promise(resolve => window.setTimeout(resolve, ms));
  const findTab = id => Array.from(doc.querySelectorAll('.tab[data-panel]')).find(el => el.dataset.panel === id) || null;

  function setEnabled(next) {
    enabled = !!next;
    try {
      if (enabled) window.localStorage.setItem(CONTROL_KEY, '1');
      else window.localStorage.removeItem(CONTROL_KEY);
    } catch (_) {}
    updateToggle();
    doc.dispatchEvent(new CustomEvent('orbitx:voice-control-state', { detail: { enabled } }));
  }

  const style = doc.createElement('style');
  style.id = 'orbitx-voice-control-style';
  style.textContent = '.ox-vc-row{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 2px 11px;padding:10px 12px;border:1px solid color-mix(in srgb,var(--text,#f4f7ff) 12%,transparent);border-radius:16px;background:color-mix(in srgb,var(--bg2,#0b1220) 84%,transparent);flex:0 0 auto}.ox-vc-copy{display:flex;min-width:0;flex:1;flex-direction:column;gap:3px}.ox-vc-copy b{font-size:13px;line-height:1.4;font-weight:750;color:var(--text,#f4f7ff)}.ox-vc-copy small{font-size:10px;line-height:1.55;color:var(--muted,#9aa8bf)}.ox-vc-switch-button{display:grid;place-items:center;flex:0 0 48px;width:48px;height:30px;padding:3px;border:1px solid color-mix(in srgb,var(--text,#f4f7ff) 16%,transparent);border-radius:999px;background:color-mix(in srgb,var(--muted,#8896ad) 28%,var(--bg2,#101827));cursor:pointer;touch-action:manipulation}.ox-vc-switch-track{display:block;position:relative;width:100%;height:100%;direction:ltr}.ox-vc-switch-track i{position:absolute;left:0;top:50%;width:22px;height:22px;border-radius:50%;background:var(--text,#f4f7ff);box-shadow:0 1px 5px #0005;transform:translate(0,-50%);transition:transform .18s ease,background .18s ease}.ox-vc-switch-button[aria-checked=true]{border-color:color-mix(in srgb,var(--a,#5fe3dc) 72%,transparent);background:color-mix(in srgb,var(--a,#5fe3dc) 42%,var(--bg2,#101827))}.ox-vc-switch-button[aria-checked=true] .ox-vc-switch-track i{transform:translate(18px,-50%);background:var(--bg,#080c14)}.ox-vc-feedback{position:fixed;z-index:9200;left:50%;bottom:calc(116px + env(safe-area-inset-bottom,0px));max-width:min(90vw,360px);padding:9px 14px;border:1px solid color-mix(in srgb,var(--text,#f4f7ff) 14%,transparent);border-radius:14px;background:color-mix(in srgb,var(--bg2,#101827) 94%,transparent);color:var(--text,#f4f7ff);font:600 12px/1.5 system-ui,sans-serif;text-align:center;box-shadow:0 8px 26px #0005;opacity:0;transform:translate(-50%,8px);pointer-events:none;transition:opacity .16s ease,transform .16s ease}.ox-vc-feedback.show{opacity:1;transform:translate(-50%,0)}.ox-vc-feedback[hidden]{display:none!important}@media(prefers-reduced-motion:reduce){.ox-vc-switch-track i,.ox-vc-feedback{transition:none!important}}';
  (doc.head || doc.documentElement).append(style);

  const row = doc.createElement('div');
  row.className = 'ox-vc-row';
  const copy = doc.createElement('div');
  copy.className = 'ox-vc-copy';
  const title = doc.createElement('b');
  const hint = doc.createElement('small');
  hint.id = 'orbitx-voice-control-hint';
  copy.append(title, hint);
  const toggle = doc.createElement('button');
  toggle.type = 'button';
  toggle.className = 'ox-vc-switch-button';
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-describedby', hint.id);
  const track = doc.createElement('span');
  track.className = 'ox-vc-switch-track';
  track.setAttribute('aria-hidden', 'true');
  track.append(doc.createElement('i'));
  toggle.append(track);
  row.append(copy, toggle);

  let rowAttached = false;
  function attachControlRow() {
    const sheet = doc.querySelector('body .ob-vwrap .ob-vsheet');
    if (!sheet) return false;
    if (sheet.contains(row)) { rowAttached = true; return true; }
    const list = sheet.querySelector('.ob-vlist');
    const heading = sheet.querySelector('.ob-vhead');
    if (list) list.before(row);
    else if (heading) heading.after(row);
    else sheet.append(row);
    rowAttached = row.isConnected;
    if (rowAttached) {
      updateToggle();
      return true;
    }
    return false;
  }
  if (!attachControlRow()) {
    const attachObserver = new MutationObserver(() => {
      if (attachControlRow()) attachObserver.disconnect();
    });
    attachObserver.observe(doc.documentElement, { childList: true, subtree: true });
    if (doc.readyState === 'loading') {
      doc.addEventListener('DOMContentLoaded', attachControlRow, { once: true });
    }
  }

  toggle.addEventListener('click', () => setEnabled(!enabled));
  function updateToggle() {
    const english = langIsEnglish();
    title.textContent = english ? 'Voice app control' : 'کنترل برنامه با صدا';
    hint.textContent = english
      ? 'Optional. Only explicit app commands run; normal conversation stays unchanged.'
      : 'اختیاری؛ فقط فرمان‌های مشخص اجرا می‌شوند و گفت‌وگوی عادی دست‌نخورده می‌ماند.';
    toggle.setAttribute('aria-checked', String(enabled));
    toggle.setAttribute('aria-label', english
      ? (enabled ? 'Disable voice app control' : 'Enable voice app control')
      : (enabled ? 'خاموش کردن کنترل برنامه با صدا' : 'روشن کردن کنترل برنامه با صدا'));
    toggle.title = english ? (enabled ? 'Enabled' : 'Disabled') : (enabled ? 'روشن' : 'خاموش');
  }

  const feedback = doc.createElement('div');
  feedback.className = 'ox-vc-feedback';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');
  feedback.hidden = true;
  doc.body.append(feedback);
  let feedbackTimer = 0;
  let hideTimer = 0;
  function showFeedback(message) {
    window.clearTimeout(feedbackTimer);
    window.clearTimeout(hideTimer);
    feedback.textContent = message;
    feedback.hidden = false;
    feedback.classList.remove('show');
    window.requestAnimationFrame(() => feedback.classList.add('show'));
    feedbackTimer = window.setTimeout(() => {
      feedback.classList.remove('show');
      hideTimer = window.setTimeout(() => { feedback.hidden = true; }, 190);
    }, 1900);
  }

  function sessionIsActive() {
    try {
      const conversation = window.OrbitConversation;
      if (!conversation || typeof conversation.isActive !== 'function' || !conversation.isActive()) return false;
      const engine = window.OrbitConversationEngine;
      if (engine && typeof engine.isRunning === 'function' && !engine.isRunning()) return false;
      return true;
    } catch (_) { return false; }
  }

  async function activatePanel(id) {
    const tab = findTab(id);
    if (!tab) return false;
    if (!tab.classList.contains('active')) tab.click();
    await wait(60);
    const panel = doc.getElementById(id === 'calc' ? 'calcPanel' : id + 'Panel');
    if (!panel) return false;
    return id === 'calc' ? panel.style.display === 'block' : panel.classList.contains('active');
  }

  async function openTool(id) {
    if (!await activatePanel('tools')) return false;
    await wait(100);
    const card = Array.from(doc.querySelectorAll('#toolsPanel .tool-grid [data-tool]'))
      .find(el => el.dataset.tool === id);
    if (!card || card.disabled) return false;
    card.hidden = false;
    card.click();
    await wait(180);
    const workspace = doc.getElementById('toolWorkspace');
    return !!workspace && !workspace.hidden;
  }

  async function applyTheme(id) {
    if (!await activatePanel('themes')) return false;
    await wait(80);
    const card = Array.from(doc.querySelectorAll('#themesPanel .theme-card[data-theme]'))
      .find(el => el.dataset.theme === id);
    if (!card || card.disabled) return false;
    card.hidden = false;
    card.click();
    return true;
  }


  async function ensureAppSettingsOpen() {
    const panel = doc.getElementById('orbitSettingsPanel');
    if (!panel) return false;
    if (panel.hidden) {
      const button = doc.getElementById('settingsToggle');
      if (!button || button.disabled) return false;
      button.click();
      await wait(35);
    }
    return !panel.hidden;
  }

  function setPressedState(id, wanted) {
    const button = doc.getElementById(id);
    if (!button || button.disabled) return false;
    if (button.getAttribute('aria-pressed') !== String(wanted)) button.click();
    return button.getAttribute('aria-pressed') === String(wanted);
  }

  async function setFeedbackState(id, wanted) {
    const trigger = doc.getElementById('feedbackTrigger');
    const popover = doc.getElementById('feedbackPopover');
    const wasHidden = !!(popover && popover.hidden);
    if (wasHidden) {
      if (!trigger || trigger.disabled) return false;
      trigger.click();
      await wait(20);
    }
    const button = doc.getElementById(id);
    if (!button || button.disabled) {
      if (wasHidden && trigger) trigger.click();
      return false;
    }
    if (button.getAttribute('aria-pressed') !== String(wanted)) button.click();
    await wait(0);
    const ok = button.getAttribute('aria-pressed') === String(wanted);
    if (wasHidden && trigger) trigger.click();
    return ok;
  }

  async function openSolverSection(id) {
    const entry = SOLVER_SECTIONS.find(item => item.id === id);
    if (!entry || !await activatePanel('math')) return false;
    await wait(35);
    const target = doc.getElementById(entry.element);
    if (!target) return false;
    if (id === 'derivative' || id === 'integral') {
      const tab = target;
      if (!tab.classList.contains('active') && tab.getAttribute('aria-selected') !== 'true') tab.click();
    }
    const anchor = (id === 'derivative' || id === 'integral')
      ? doc.getElementById('solveCalculusCard')
      : (target.closest('.solver-card') || target.closest('section') || target);
    if (!anchor) return false;
    try {
      anchor.scrollIntoView({ behavior: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    } catch (_) {
      anchor.scrollIntoView();
    }
    return true;
  }

  async function execute(command) {
    const conversation = window.OrbitConversation;
    switch (command.type) {
      case 'navigate': return activatePanel(command.value);
      case 'tool': return openTool(command.value);
      case 'theme': return applyTheme(command.value);
      case 'solver-section': return openSolverSection(command.value);
      case 'app-settings': {
        const panel = doc.getElementById('orbitSettingsPanel');
        if (!panel) return false;
        if (command.value === 'close') {
          if (!panel.hidden) doc.getElementById('settingsClose')?.click();
          await wait(0);
          return panel.hidden;
        }
        return ensureAppSettingsOpen();
      }
      case 'fullscreen': {
        const button = doc.getElementById('fullscreenToggle');
        if (!button || button.disabled) return false;
        const wanted = command.value === 'on';
        if (button.getAttribute('aria-pressed') !== String(wanted)) button.click();
        return button.getAttribute('aria-pressed') === String(wanted);
      }
      case 'language': {
        if (!await ensureAppSettingsOpen()) return false;
        const button = doc.getElementById('languageToggle');
        if (!button || button.disabled) return false;
        const wanted = command.value === 'en' ? 'en' : 'fa';
        const current = String(root.lang || 'fa').toLowerCase().startsWith('en') ? 'en' : 'fa';
        if (current !== wanted) button.click();
        await wait(0);
        const after = String(root.lang || 'fa').toLowerCase().startsWith('en') ? 'en' : 'fa';
        return after === wanted;
      }
      case 'open-studio': {
        if (!await ensureAppSettingsOpen()) return false;
        const button = doc.getElementById(command.value === 'theme' ? 'orbitSettingsThemeStudio' : 'orbitSettingsKeyStudio');
        if (!button || button.disabled) return false;
        button.click();
        await wait(50);
        return command.value === 'keys'
          ? button.getAttribute('aria-expanded') === 'true' || !!(doc.getElementById('orbitKeySettingsPanel') && !doc.getElementById('orbitKeySettingsPanel').hidden)
          : true;
      }
      case 'motion': {
        if (!await ensureAppSettingsOpen()) return false;
        const button = doc.querySelector('[data-motion-mode="' + command.value + '"]');
        if (!button || button.disabled) return false;
        if (button.getAttribute('aria-checked') !== 'true') button.click();
        return button.getAttribute('aria-checked') === 'true';
      }
      case 'key-sound': return setFeedbackState('soundToggle', command.value === 'on');
      case 'vibration': return setFeedbackState('vibrationToggle', command.value === 'on');
      case 'open-feedback': {
        const trigger = doc.getElementById('feedbackTrigger');
        const popover = doc.getElementById('feedbackPopover');
        if (!trigger || !popover) return false;
        if (popover.hidden) trigger.click();
        return !popover.hidden;
      }
      case 'scientific': {
        if (!await activatePanel('calc')) return false;
        return setPressedState('sciToggle', command.value === 'sci');
      }
      case 'more-panel': {
        if (!await activatePanel('calc')) return false;
        const button = doc.getElementById('moreToggle');
        if (!button || button.disabled) return false;
        const wanted = command.value === 'open';
        if (button.getAttribute('aria-expanded') !== String(wanted)) button.click();
        return button.getAttribute('aria-expanded') === String(wanted);
      }
      case 'memory-panel': {
        if (!await activatePanel('calc')) return false;
        const button = doc.getElementById('memoryHubToggle');
        if (!button || button.disabled) return false;
        if (button.getAttribute('aria-expanded') !== 'true') button.click();
        return button.getAttribute('aria-expanded') === 'true';
      }
      case 'history-filter': {
        if (!await activatePanel('history')) return false;
        const button = doc.querySelector('[data-history-filter="' + command.value + '"]');
        if (!button || button.disabled) return false;
        if (button.getAttribute('aria-pressed') !== 'true') button.click();
        return button.getAttribute('aria-pressed') === 'true';
      }
      case 'history-search': {
        if (!await activatePanel('history')) return false;
        const input = doc.getElementById('historySearch');
        if (!input) return false;
        input.value = command.value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return input.value === command.value;
      }
      case 'tool-search': {
        if (!await activatePanel('tools')) return false;
        const input = doc.getElementById('toolSearch');
        if (!input) return false;
        input.value = command.value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return input.value === command.value;
      }
      case 'angle': {
        if (!await activatePanel('calc')) return false;
        const button = doc.getElementById(command.value === 'rad' ? 'rad' : 'deg');
        if (!button || button.disabled) return false;
        if (button.getAttribute('aria-pressed') !== 'true') button.click();
        return button.getAttribute('aria-pressed') === 'true';
      }
      case 'mute-mic':
        if (!conversation || typeof conversation.setMuted !== 'function') return false;
        conversation.setMuted(true);
        return conversation.isMuted();
      case 'unmute-mic':
        if (!conversation || typeof conversation.setMuted !== 'function') return false;
        conversation.setMuted(false);
        return !conversation.isMuted();
      case 'mute-speaker':
        if (!conversation || typeof conversation.setSpeaker !== 'function') return false;
        conversation.setSpeaker(false);
        return !conversation.isSpeakerOn();
      case 'unmute-speaker':
        if (!conversation || typeof conversation.setSpeaker !== 'function') return false;
        conversation.setSpeaker(true);
        return conversation.isSpeakerOn();
      case 'stop-conversation':
        if (!conversation || typeof conversation.stop !== 'function') return false;
        conversation.stop();
        return !conversation.isActive();
      case 'open-settings':
        if (!conversation || typeof conversation.openSettings !== 'function') return false;
        conversation.openSettings();
        return true;
      case 'disable-control':
        setEnabled(false);
        return true;
      case 'enable-control':
        setEnabled(true);
        return true;
      default: return false;
    }
  }

  const recentCommands = new Map();
  let interimTimer = 0;
  let interimCommandKey = '';
  let interimCommand = null;

  function clearInterimCandidate() {
    if (interimTimer) window.clearTimeout(interimTimer);
    interimTimer = 0;
    interimCommandKey = '';
    interimCommand = null;
  }

  function runParsedCommand(command) {
    const now = Date.now();
    const key = command.type + '|' + String(command.value || '');
    if (now - (recentCommands.get(key) || 0) < DEDUPE_MS) return;
    recentCommands.set(key, now);
    for (const [oldKey, time] of recentCommands) if (now - time > 8000) recentCommands.delete(oldKey);
    while (recentCommands.size > 30) recentCommands.delete(recentCommands.keys().next().value);

    Promise.resolve(execute(command)).then(ok => {
      if (ok) showFeedback(command.type === 'navigate' || command.type === 'tool' || command.type === 'theme'
        ? (langIsEnglish() ? 'Command completed' : 'فرمان اجرا شد')
        : (langIsEnglish() ? command.en : command.fa));
      else showFeedback(langIsEnglish() ? 'That command could not be completed.' : 'اجرای این فرمان ممکن نشد.');
    }).catch(() => showFeedback(langIsEnglish() ? 'That command could not be completed.' : 'اجرای این فرمان ممکن نشد.'));
  }

  function commandAllowedWhileDisabled(command) {
    return command && command.type === 'enable-control';
  }

  function canProcess(detail, command) {
    return !!detail && detail.role === 'user' && sessionIsActive() &&
      (enabled || commandAllowedWhileDisabled(command));
  }

  window.addEventListener('orbitvoice:interim-message', event => {
    const detail = event && event.detail;
    if (!detail || detail.role !== 'user' || !sessionIsActive()) return;
    const heard = String(detail.text || '').trim();
    if (!heard || heard.length > 220) { clearInterimCandidate(); return; }
    const command = parseVoiceCommand(heard);
    if (!command || !canProcess(detail, command)) { clearInterimCandidate(); return; }
    const key = command.type + '|' + String(command.value || '');
    if (interimCommandKey === key && interimTimer) {
      window.clearTimeout(interimTimer);
    } else {
      clearInterimCandidate();
      interimCommandKey = key;
      interimCommand = command;
    }
    interimTimer = window.setTimeout(() => {
      const ready = interimCommand;
      const readyKey = interimCommandKey;
      clearInterimCandidate();
      if (!ready || !readyKey || !sessionIsActive() ||
          (!enabled && !commandAllowedWhileDisabled(ready))) return;
      runParsedCommand(ready);
    }, INTERIM_STABILITY_MS);
  });

  window.addEventListener('orbitvoice:message', event => {
    const detail = event && event.detail;
    if (!detail || detail.role !== 'user') return;
    const heard = String(detail.text || '').trim();
    if (!heard || heard.length > 220) { clearInterimCandidate(); return; }
    clearInterimCandidate();
    const command = parseVoiceCommand(heard);
    if (!command || !canProcess(detail, command)) return;
    runParsedCommand(command);
  });

  window.OrbitXVoiceControl = Object.freeze({ version: VERSION, isEnabled: () => enabled });
  updateToggle();
  new MutationObserver(updateToggle).observe(root, { attributes: true, attributeFilter: ['lang'] });
  try { doc.dispatchEvent(new CustomEvent('orbitx:voice-control-state', { detail: { enabled } })); } catch (_) {}
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') installVoiceControl();
