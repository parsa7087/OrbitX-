const VERSION = '1.0.0';
const CONTROL_KEY = 'orbitx-voice-control-enabled-v1';
const DEDUPE_MS = 2600;

const PANELS = [
  ['calc', ['ماشین حساب', 'ماشینحساب', 'حساب', 'calculator', 'scientific calculator']],
  ['history', ['تاریخچه', 'تاریخچه محاسبات', 'history', 'calculation history']],
  ['tools', ['ابزارها', 'ابزار', 'ابزارهای محاسباتی', 'tools', 'quick tools']],
  ['math', ['حلگر', 'حل گر', 'حل گر ریاضی', 'حلگر ریاضی', 'math solver', 'solver']],
  ['themes', ['تم ها', 'تم', 'گالری تم', 'پوسته ها', 'themes', 'theme gallery']],
  ['bot', ['بات', 'چت بات', 'دستیار', 'orbit bot', 'chatbot', 'assistant', 'bot']]
].map(([id, aliases]) => ({ id, aliases }));

const TOOLS = [
  ['percent', ['درصد', 'درصدگیری', 'محاسبه درصد', 'percentage', 'percent']],
  ['quadratic', ['معادله درجه دو', 'معادله درجه دوم', 'حل معادله درجه دو', 'quadratic', 'quadratic equation']],
  ['mean', ['میانگین', 'میانگین اعداد', 'میانگین گیری', 'average', 'mean']],
  ['convert', ['تبدیل سرعت', 'مبدل سرعت', 'سرعت', 'speed conversion', 'speed converter']],
  ['stats', ['آمار', 'آمار توصیفی', 'آمار داده ها', 'statistics', 'stats']],
  ['circle', ['دایره', 'محاسبه دایره', 'محاسبات دایره', 'circle']],
  ['temperature', ['دما', 'تبدیل دما', 'حرارت', 'temperature', 'temperature converter']],
  ['time', ['زمان', 'تبدیل زمان', 'time', 'time converter']],
  ['date', ['تاریخ', 'تبدیل تاریخ', 'date', 'date converter']],
  ['length', ['طول', 'تبدیل طول', 'length', 'length converter']],
  ['area', ['مساحت', 'تبدیل مساحت', 'area', 'area converter']],
  ['pressure', ['فشار', 'تبدیل فشار', 'pressure', 'pressure converter']],
  ['volume', ['حجم', 'تبدیل حجم', 'volume', 'volume converter']],
  ['energy', ['انرژی', 'تبدیل انرژی', 'energy', 'energy converter']],
  ['force', ['نیرو', 'تبدیل نیرو', 'force', 'force converter']],
  ['density', ['چگالی', 'دانسیته', 'تبدیل چگالی', 'density', 'density converter']],
  ['power', ['توان', 'تبدیل توان', 'قدرت', 'power', 'power converter']]
].map(([id, aliases]) => ({ id, aliases }));

const THEMES = [
  ['orbit', ['تاریک', 'تیره', 'dark', 'dark mode', 'orbit', 'پیش فرض', 'پیشفرض']],
  ['light', ['روشن', 'light', 'light mode']],
  ['midnight', ['نیمه شب', 'midnight']],
  ['emerald', ['زمردی', 'سبز زمردی', 'emerald']],
  ['aurora', ['شفق', 'آورورا', 'aurora']],
  ['sunset', ['غروب', 'sunset']],
  ['rose', ['رز', 'صورتی', 'rose']],
  ['graphite', ['گرافیت', 'گرافیتی', 'graphite']],
  ['cobalt', ['کبالت', 'آبی', 'cobalt']],
  ['amethyst', ['آمیتیست', 'بنفش', 'amethyst']],
  ['citrus', ['مرکبات', 'citrus']],
  ['copper', ['مسی', 'copper']],
  ['neonflux', ['نئون', 'نئونی', 'neon flux', 'neonflux']],
  ['oceandeep', ['اقیانوس عمیق', 'oceandeep', 'ocean deep']],
  ['solarflare', ['شراره خورشیدی', 'solar flare', 'solarflare']],
  ['cherrypulse', ['ضربان گیلاس', 'cherry pulse', 'cherrypulse']],
  ['obsidian', ['ابسیدین', 'مشکی', 'obsidian']],
  ['sakura', ['ساکورا', 'شکوفه گیلاس', 'sakura']],
  ['mintgelato', ['نعنایی', 'بستنی نعنایی', 'mint gelato', 'mintgelato']],
  ['saffron', ['زعفرانی', 'saffron']],
  ['lavendermist', ['مه اسطوخودوس', 'lavender mist', 'lavendermist']],
  ['lapisgold', ['لاجوردی طلایی', 'lapis gold', 'lapisgold']]
].map(([id, aliases]) => ({ id, aliases }));

const EXACT = [
  ['mute-mic', 'میکروفون بی‌صدا شد', 'Microphone muted', ['میکروفون رو بی صدا کن', 'میکروفون را بی صدا کن', 'میکروفون رو قطع کن', 'میکروفون را قطع کن', 'mute microphone', 'mute the microphone', 'mute mic']],
  ['mute-speaker', 'صدای دستیار قطع شد', 'Assistant audio muted', ['صدای دستیار رو قطع کن', 'صدای دستیار را قطع کن', 'صدای دستیار رو خاموش کن', 'بلندگو رو خاموش کن', 'mute speaker', 'mute assistant audio']],
  ['unmute-speaker', 'صدای دستیار فعال شد', 'Assistant audio enabled', ['صدای دستیار رو روشن کن', 'صدای دستیار را روشن کن', 'صدای دستیار رو فعال کن', 'بلندگو رو روشن کن', 'unmute speaker', 'unmute assistant audio', 'turn on assistant voice']],
  ['stop-conversation', 'مکالمه پایان یافت', 'Conversation ended', ['مکالمه رو تموم کن', 'مکالمه را تموم کن', 'مکالمه رو تمام کن', 'مکالمه رو پایان بده', 'گفتگو رو تموم کن', 'stop conversation', 'end conversation', 'stop voice mode']],
  ['open-settings', 'تنظیمات صدای دستیار', 'Assistant voice settings', ['تنظیمات صدا رو باز کن', 'تنظیمات صدا را باز کن', 'انتخاب صدا رو باز کن', 'open voice settings', 'open assistant voice settings']],
  ['disable-control', 'کنترل صوتی برنامه خاموش شد', 'Voice app control disabled', ['کنترل صوتی رو خاموش کن', 'کنترل صوتی را خاموش کن', 'کنترل برنامه با صدا رو خاموش کن', 'کنترل برنامه با صدا را خاموش کن', 'voice control off', 'disable voice control']]
].map(([type, fa, en, phrases]) => ({ type, fa, en, phrases }));

const ANGLES = [
  ['rad', 'حالت رادیان فعال شد', 'Radian mode enabled', ['رادیان رو فعال کن', 'رادیان را فعال کن', 'حالت رادیان رو فعال کن', 'رادیان رو انتخاب کن', 'set radians', 'switch to radians']],
  ['deg', 'حالت درجه فعال شد', 'Degree mode enabled', ['درجه رو فعال کن', 'درجه را فعال کن', 'حالت درجه رو فعال کن', 'set degrees', 'switch to degrees']]
].map(([value, fa, en, phrases]) => ({ type: 'angle', value, fa, en, phrases }));

export function normalizeVoiceCommand(value) {
  const faDigits = '۰۱۲۳۴۵۶۷۸۹';
  const arDigits = '٠١٢٣٤٥٦٧٨٩';
  return String(value == null ? '' : value).normalize('NFKC').toLowerCase()
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه')
    .replace(/[\u064b-\u065f\u0670\u0640]/g, '').replace(/\u200c/g, ' ')
    .replace(/[۰-۹]/g, ch => String(faDigits.indexOf(ch)))
    .replace(/[٠-٩]/g, ch => String(arDigits.indexOf(ch)))
    .replace(/[،؛؟?!.,:;'"(){}\[\]]/g, ' ').replace(/[‐‑‒–—_-]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function cleanPrefix(value) {
  let text = normalizeVoiceCommand(value);
  const re = /^(?:لطفا|خواهشا|please|kindly|میشه|می شه|میتونی|می تونی|می توانید|می توانی)\s+/;
  for (let i = 0; i < 3; i++) {
    const next = text.replace(re, '');
    if (next === text) break;
    text = next;
  }
  return text;
}

function resolveAlias(value, entries) {
  const target = normalizeVoiceCommand(value);
  return entries.find(entry => entry.aliases.some(alias => normalizeVoiceCommand(alias) === target)) || null;
}

function extractOpenTarget(text) {
  const patterns = [
    /^(?:برو|بروید)\s+(?:به|داخل)\s+(.+)$/,
    /^(?:برو|بروید)\s+(.+)$/,
    /^(?:به|داخل)\s+(.+)\s+برو$/,
    /^(?:open|show|go to|switch to|navigate to)\s+(?:the\s+)?(.+)$/,
    /^(?:باز کن|بازش کن)\s+(.+)$/,
    /^(.+?)\s+(?:(?:رو|را)\s+)?(?:باز کن|باز کنی|بازش کن|نمایش بده|نشون بده|open|show)$/
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    return normalizeVoiceCommand(match[1])
      .replace(/^(?:صفحه|بخش|قسمت|the|tab|panel|page|tool)\s+/, '')
      .replace(/\s+(?:صفحه|بخش|قسمت|the|tab|panel|page|tool)$/, '').trim();
  }
  return '';
}

export function parseVoiceCommand(value) {
  const text = cleanPrefix(value);
  if (!text || text.length > 140) return null;
  const exact = EXACT.find(item => item.phrases.some(phrase => normalizeVoiceCommand(phrase) === text));
  if (exact) return { type: exact.type, fa: exact.fa, en: exact.en };
  const angle = ANGLES.find(item => item.phrases.some(phrase => normalizeVoiceCommand(phrase) === text));
  if (angle) return { type: angle.type, value: angle.value, fa: angle.fa, en: angle.en };

  let match = text.match(/^(?:تم|پوسته)\s+(.+?)\s+(?:(?:رو|را)\s+)?(?:فعال کن|اعمال کن|انتخاب کن|بذار|بگذار)$/);
  if (!match) match = text.match(/^(?:set|apply)\s+(?:the\s+)?theme\s+(?:to\s+)?(.+)$/);
  if (!match) match = text.match(/^switch to\s+(.+?)\s+theme$/);
  if (match) {
    const theme = resolveAlias(match[1], THEMES);
    if (theme) return { type: 'theme', value: theme.id, fa: 'تغییر تم', en: 'Change theme' };
  }

  const target = extractOpenTarget(text);
  if (!target) return null;
  const panel = resolveAlias(target, PANELS);
  if (panel) return { type: 'navigate', value: panel.id, fa: 'رفتن به بخش برنامه', en: 'Navigate to app section' };
  const toolTarget = target.replace(/^(?:ابزارها|ابزار|the tool|tool)\s+/, '');
  const tool = resolveAlias(target, TOOLS) || resolveAlias(toolTarget, TOOLS);
  if (tool) return { type: 'tool', value: tool.id, fa: 'باز کردن ابزار', en: 'Open tool' };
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
      default: return false;
    }
  }

  const recentCommands = new Map();
  window.addEventListener('orbitvoice:message', event => {
    const detail = event && event.detail;
    if (!enabled || !detail || detail.role !== 'user' || !sessionIsActive()) return;
    const heard = String(detail.text || '').trim();
    if (!heard || heard.length > 140) return;
    const command = parseVoiceCommand(heard);
    if (!command) return;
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
  });

  window.OrbitXVoiceControl = Object.freeze({ version: VERSION, isEnabled: () => enabled });
  updateToggle();
  new MutationObserver(updateToggle).observe(root, { attributes: true, attributeFilter: ['lang'] });
  try { doc.dispatchEvent(new CustomEvent('orbitx:voice-control-state', { detail: { enabled } })); } catch (_) {}
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') installVoiceControl();
