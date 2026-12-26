const VERSION = '1.0.2';
const CONTROL_KEY = 'orbitx-voice-control-enabled-v1';
const DEDUPE_MS = 1500;
const INTERIM_STABILITY_MS = 190;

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

const TARGET_STOP_WORDS = new Set((
  'لطفا خواهشا خواهش میکنم میشه میتونی میتونید میخواهم میخوام میخام میخاستم میخواستم یه یک من منو من را برای برام برامن لطفا please kindly can could would you will i want to for me the a an app program section panel page tab screen tool tools go goto into in my bring up open show switch change set apply select enable disable turn on off take navigate enter launch visit برو بروید برم بریم برو تو به داخل تو صفحه بخش قسمت تب پنل منو رو را واسه به سمت سمت بالا باز بازش کن کنید کنی کنین بکن بکنش بیار بیاربالا نشون نمایش بده بدید انتخاب اعمال فعال خاموش قطع وصل ساکت بیصدا mute unmute ممنون زحمت ابزار'
).split(' '));
const NEGATIVE_ACTION = /(?:\b(?:dont|do not|never|not|cannot|can't|won't)\b|نکن(?:م|ی|ید|ه|ین|ش)?|نکنه|انجام نده|اجرا نکن)/u;
const OPEN_COMMAND = /(?:\b(?:open|show(?:\s+me)?|bring(?:\s+me)?(?:\s+up)?|go\s+to|goto|switch\s+to|navigate\s+to|take\s+me\s+to|enter|launch|visit)\b|(?:باز(?:ش)?\s+(?:کن|کنی|کنید|کنین|بکن|بکنید)|بیار(?:ی|ید)?(?:\s+بالا)?|نشون\s+بده|نمایش\s+بده|برو(?:ید)?(?:\s+(?:به|تو|داخل))?|برم\s+(?:به|تو|داخل)|بریم\s+(?:به|تو|داخل)|ببر(?:م)?\s+(?:به|تو|داخل)|وارد\s+شو|بزن\s+به))/u;
const CHANGE_COMMAND = /(?:\b(?:set|apply|change|switch\s+to|select|enable|disable|turn\s+(?:on|off))\b|(?:فعال\s+(?:کن|کنید|کنین|بکن)|اعمال\s+کن|انتخاب\s+کن|بذار|بگذار|عوض\s+کن|تغییر\s+بده|روشن\s+کن|خاموش\s+کن|وصل\s+کن|بزن))/u;
const ENABLE_COMMAND = /(?:\b(?:enable|turn\s+on|switch\s+on)\b|(?:روشن|فعال|وصل)\s+(?:کن|کنید|کنین|بکن|بکنید))/u;
const DISABLE_COMMAND = /(?:\b(?:disable|turn\s+off|switch\s+off)\b|(?:خاموش|غیرفعال|غیر\s+فعال)\s+(?:کن|کنید|کنین|بکن|بکنید))/u;
const MUTE_COMMAND = /(?:\b(?:mute|silence|disable)\b|\bturn\s+off\b|\bstop\s+audio\b|(?:بی\s*صدا|بیصدا|ساکت|قطع|خاموش)(?:ش)?\s+(?:کن|کنید|کنین|بکن|بکنید|بکنش))/u;
const UNMUTE_COMMAND = /(?:\b(?:unmute|enable|resume\s+audio)\b|\bturn\s+on\b|(?:با\s+صدا|از\s+بی\s*صدا\s+خارج|از\s+حالت\s+سکوت\s+خارج|روشن|فعال|وصل)\s+(?:کن|کنید|کنین|بکن|بکنید))/u;
const END_CONVERSATION_COMMAND = /(?:\b(?:end|stop|finish|close|exit)\s+(?:the\s+)?(?:conversation|voice\s+mode|voice\s+chat)\b|(?:تمام(?:ش)?|تموم(?:ش)?|پایان|خاتمه|متوقف|قطع)(?:\s+(?:کن|کنید|کنین|بده|ببند))|ببند\s+(?:کن|کنید)?|خروج\s+کن)/u;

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

function targetTokens(value) {
  const allAliases = [...PANELS, ...TOOLS, ...THEMES].flatMap(entry => entry.aliases);
  const known = new Set(allAliases.flatMap(alias => normalizeVoiceCommand(alias).split(' ')));
  return normalizeVoiceCommand(value).split(' ')
    .filter(Boolean)
    .filter(token => !TARGET_STOP_WORDS.has(token))
    .map(token => canonicalTargetToken(token, known));
}

function findEntryMatch(value, entries) {
  const heardTokens = targetTokens(value);
  let best = null;
  let bestScore = -1;
  for (const entry of entries) {
    for (const alias of entry.aliases) {
      const phrase = normalizeVoiceCommand(alias).split(' ').filter(Boolean);
      if (!phrase.length || phrase.length > heardTokens.length) continue;
      for (let start = 0; start <= heardTokens.length - phrase.length; start++) {
        let edits = 0, matches = true;
        for (let j = 0; j < phrase.length; j++) {
          const heard = heardTokens[start + j], expected = phrase[j];
          if (heard === expected) continue;
          if (edits === 0 && tokenDistanceOne(heard, expected)) { edits++; continue; }
          matches = false; break;
        }
        if (!matches) continue;
        const score = phrase.length * 100 + phrase.join('').length + (edits ? 0 : 4);
        if (score > bestScore) { best = { entry, score }; bestScore = score; }
        else if (score === bestScore && best && best.entry.id !== entry.id) best = null;
      }
    }
  }
  return best;
}
function hasAction(text, pattern) {
  return pattern.test(text) && !NEGATIVE_ACTION.test(text);
}

export function parseVoiceCommand(value) {
  const text = normalizeVoiceCommand(value);
  if (!text || text.length > 220 || NEGATIVE_ACTION.test(text)) return null;

  const mic = /(?:میکروفون(?:و)?|میکروفن|میک(?:روفون)?\b|mic\b|microphone)/u.test(text);
  const controlSubject = /(?:کنترل برنامه|کنترل صوتی|کنترل با صدا|voice control|app control|voice app control)/u.test(text);
  const speaker = !controlSubject && /(?:صدای دستیار|صدای برنامه|بلندگو|اسپیکر|speaker|assistant audio|assistant voice|صدا)/u.test(text);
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

  const settingsSubject = /(?:تنظیمات صدا|تنظیمات صوت|انتخاب صدا|صدای دستیار|صداهای دستیار|voice settings|assistant voice settings|voice selection|choose voice)/u.test(text);
  if (settingsSubject && hasAction(text, OPEN_COMMAND)) {
    return { type: 'open-settings', fa: 'تنظیمات صدای دستیار', en: 'Assistant voice settings' };
  }

  if (controlSubject && CHANGE_COMMAND.test(text)) {
    if (DISABLE_COMMAND.test(text)) {
      return { type: 'disable-control', fa: 'کنترل صوتی برنامه خاموش شد', en: 'Voice app control disabled' };
    }
    if (ENABLE_COMMAND.test(text)) {
      return { type: 'enable-control', fa: 'کنترل صوتی برنامه روشن شد', en: 'Voice app control enabled' };
    }
  }

  const radians = /(?:رادیان|رادیانی|radians?|rad mode)/u.test(text);
  const degrees = /(?:حالت درجه|درجه ها|درجه‌ها|degree mode|degrees?)/u.test(text);
  if (radians && CHANGE_COMMAND.test(text)) return { type: 'angle', value: 'rad', fa: 'حالت رادیان فعال شد', en: 'Radian mode enabled' };
  if (degrees && CHANGE_COMMAND.test(text) && !/درجه (?:دو|دوم)/u.test(text)) return { type: 'angle', value: 'deg', fa: 'حالت درجه فعال شد', en: 'Degree mode enabled' };

  const themeSubject = /(?:تم|پوسته|رنگ بندی|ظاهر برنامه|theme|appearance)/u.test(text);
  if (themeSubject && CHANGE_COMMAND.test(text)) {
    const theme = findEntryMatch(text, THEMES)?.entry;
    if (theme) return { type: 'theme', value: theme.id, fa: 'تغییر تم', en: 'Change theme' };
  }

  if (!hasAction(text, OPEN_COMMAND)) return null;
  const panelMatch = findEntryMatch(text, PANELS);
  const toolMatch = findEntryMatch(text, TOOLS);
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

  function execute(command) {
    const conversation = window.OrbitConversation;
    switch (command.type) {
      case 'navigate': return activatePanel(command.value);
      case 'tool': return openTool(command.value);
      case 'theme': return applyTheme(command.value);
      case 'angle': {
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
