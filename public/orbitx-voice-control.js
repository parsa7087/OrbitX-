import { parseVoiceCommand, normalizeVoiceCommand, advanceContext, isInterimSafe, isComplete, VOICE_CATALOG } from './orbitx-voice-nlu.js?v=2.0.0';
import { CONTROLS, FIELDS, UNITS, SOLVER_TABS } from './orbitx-voice-registry.js?v=2.0.0';

export { parseVoiceCommand, normalizeVoiceCommand };

const VERSION = '2.0.0';
const CONTROL_KEY = 'orbitx-voice-control-enabled-v1';
const DEDUPE_MS = 1250;
const INTERIM_STABILITY_MS = 135;
const INTERIM_COMPLETE_MS = 70;
const REFERENCE_TTL_MS = 30000;
const CLARIFY_TTL_MS = 12000;
const TURN_TTL_MS = 15000;

const CONTROL_BY_KEY = new Map(CONTROLS.map(c => [c.key, c]));
const FIELD_BY_KEY = new Map(FIELDS.map(f => [f.key, f]));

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
    /* The app animates theme changes and queues clicks made mid-animation: confirm the real result. */
    for (let attempt = 0; attempt < 60; attempt++) {
      if (root.getAttribute('data-theme') === id) return true;
      await wait(50);
    }
    return false;
  }

  async function openFeedback() {
    if (!await ensureAppSettingsOpen()) return false;
    const popover = doc.getElementById('feedbackPopover');
    const keyPanel = doc.getElementById('orbitKeySettingsPanel');
    if (keyPanel && keyPanel.hidden && popover && keyPanel.contains(popover)) {
      if (!await execute({ type: 'open-studio', value: 'keys' })) return false;
      await wait(60);
    }
    const trigger = doc.getElementById('feedbackTrigger');
    if (!trigger || !popover) return false;
    if (popover.hidden) trigger.click();
    return !popover.hidden;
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
    const entry = VOICE_CATALOG.solvers.find(item => item.id === id);
    if (!entry || !await activatePanel('math')) return false;
    await wait(35);
    const tabButton = doc.getElementById('orbit-solver-tab-v338-' + SOLVER_TABS[id]);
    if (tabButton) { tabButton.click(); await wait(30); }
    const target = doc.getElementById(entry.element);
    if (!target) return false;
    if (id === 'derivative' || id === 'integral') {
      if (!target.classList.contains('active') && target.getAttribute('aria-selected') !== 'true') target.click();
    }
    const anchor = (id === 'derivative' || id === 'integral')
      ? doc.getElementById('orbit-solver-card-v338-7')
      : (target.closest('[id^="orbit-solver-card-v338-"]') || target);
    if (!anchor) return false;
    try {
      anchor.scrollIntoView({ behavior: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    } catch (_) {
      anchor.scrollIntoView();
    }
    return true;
  }

  const shown = el => !!el && el.getClientRects().length > 0 && !el.closest('[hidden]');
  const isOpen = id => { const el = doc.getElementById(id); return !!el && !el.hidden; };
  const activeToolId = () => {
    const workspace = doc.getElementById('toolWorkspace');
    if (!workspace || workspace.hidden) return '';
    const card = doc.querySelector('#toolsPanel .tool-grid [data-tool].active');
    return card ? card.dataset.tool : openedTool;
  };
  let openedTool = '';
  doc.addEventListener('click', event => {
    const card = event.target && event.target.closest ? event.target.closest('#toolsPanel .tool-grid [data-tool]') : null;
    if (card) openedTool = card.dataset.tool;
  }, true);

  /* What is on screen now; used to resolve "this" and same-named controls. */
  function readContext() {
    const tab = doc.querySelector('.tab.active[data-panel]');
    const panel = tab ? tab.dataset.panel : '';
    let solver = '';
    if (panel === 'math') {
      const index = [0, 1, 2, 3, 4, 5, 6, 7].find(i => doc.getElementById('orbit-solver-tab-v338-' + i)?.getAttribute('aria-selected') === 'true' ||
        doc.getElementById('orbit-solver-tab-v338-' + i)?.classList.contains('active'));
      solver = index === 7
        ? (doc.getElementById('calculusIntegralTab')?.getAttribute('aria-selected') === 'true' ? 'integral' : 'derivative')
        : Object.keys(SOLVER_TABS).find(key => SOLVER_TABS[key] === index) || '';
    }
    const now = Date.now();
    return {
      panel, solver, tool: panel === 'tools' ? activeToolId() : '',
      settings: isOpen('orbitSettingsPanel'), keystudio: isOpen('orbitKeySettingsPanel'),
      last: lastCommand && now - lastCommandAt < REFERENCE_TTL_MS ? lastCommand : null,
      pending: pendingOptions && now - pendingAt < CLARIFY_TTL_MS ? pendingOptions : null
    };
  }

  /* Bring the screen that owns a registry entry into view. */
  async function openContext(ctx) {
    const [head, sub] = ctx.split(':');
    if (head === 'calc') return activatePanel('calc');
    if (head === 'calc-more') return execute({ type: 'more-panel', value: 'open' });
    if (head === 'memory') return execute({ type: 'memory-panel', value: 'open' });
    if (head === 'history' || head === 'tools' || head === 'themes' || head === 'bot') return activatePanel(head);
    if (head === 'tool') return sub ? (activeToolId() === sub && doc.querySelector('.tab.active[data-panel="tools"]') ? true : openTool(sub)) : !!activeToolId();
    if (head === 'solver') {
      const current = readContext().solver;
      return current === sub ? true : openSolverSection(sub);
    }
    if (head === 'settings') return ensureAppSettingsOpen();
    if (head === 'layout-menu') {
      if (!await openContext('keystudio')) return false;
      const trigger = doc.getElementById('keyLayoutTrigger');
      if (!trigger) return false;
      if (trigger.getAttribute('aria-expanded') !== 'true') { trigger.click(); await wait(40); }
      return true;
    }
    if (head === 'feedback') return openFeedback();
    if (head === 'keystudio') return isOpen('orbitKeySettingsPanel') ? true : execute({ type: 'open-studio', value: 'keys' });
    if (head === 'themestudio') {
      if (!await activatePanel('themes')) return false;
      const trigger = doc.getElementById('ctsStudioToggle');
      if (!trigger) return false;
      if (trigger.getAttribute('aria-expanded') !== 'true') { trigger.click(); await wait(80); }
      return trigger.getAttribute('aria-expanded') === 'true';
    }
    return false;
  }

  /* Only selectors written in the registry are ever queried; heard text never becomes a selector. */
  async function findControl(entry) {
    if (!entry || !await openContext(entry.ctx)) return null;
    for (let attempt = 0; attempt < 6; attempt++) {
      const usable = Array.from(doc.querySelectorAll(entry.selector)).filter(node => shown(node) || node.matches('select,input[type=checkbox]'));
      const el = usable[entry.nth || 0];
      if (!el && entry.reveal && attempt === 1) {
        const trigger = doc.querySelector(entry.reveal);
        if (trigger && !trigger.disabled) trigger.click();
      }
      if (el) return el.disabled ? null : el;
      await wait(40);
    }
    return null;
  }

  function writeValue(el, value) {
    if (el.tagName === 'SELECT' && !Array.from(el.options).some(option => option.value === value)) return false;
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return el.tagName === 'SELECT' || el.type === 'range' ? true : el.value !== '' && Number(el.value) === Number(value);
  }

  async function pressControl(key) {
    const entry = CONTROL_BY_KEY.get(key);
    const el = await findControl(entry);
    if (!el) return false;
    if (entry.selectValue) return writeValue(el, entry.selectValue);
    if (entry.choice && (el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-checked') === 'true')) return true;
    /* SVG chips have no click() method. */
    if (typeof el.click === 'function') el.click();
    else el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    return true;
  }

  async function setControl(key, wanted) {
    const entry = CONTROL_BY_KEY.get(key);
    const el = entry && entry.toggle ? await findControl(entry) : null;
    if (!el) return false;
    const read = () => entry.toggle === 'checked' ? !!el.checked : el.getAttribute(entry.toggle) === 'true';
    if (read() !== wanted) el.click();
    await wait(0);
    return read() === wanted;
  }

  async function typeKeys(keys) {
    if (!await openContext('calc')) return false;
    const names = { '+': 'calc.plus', '−': 'calc.minus', '×': 'calc.multiply', '÷': 'calc.divide', '.': 'calc.decimal', '=': 'calc.equals' };
    for (const key of keys) {
      const name = /\d/.test(key) ? 'calc.digit' + key : names[key];
      if (!name || !await pressControl(name)) return false;
    }
    return true;
  }

  async function setField(key, value) {
    const el = await findControl(FIELD_BY_KEY.get(key));
    return !!el && /^-?\d+(\.\d+)?$/.test(value) && writeValue(el, value);
  }

  async function setUnits(command) {
    const def = UNITS[command.value];
    if (!def || !await openContext('tool:' + command.value)) return false;
    await wait(40);
    const el = selector => doc.querySelector('#toolWorkspace ' + selector);
    if (def.buttons) {
      const groups = new Map();
      for (const button of doc.querySelectorAll('#toolWorkspace [data-unit]')) {
        if (!groups.has(button.parentElement)) groups.set(button.parentElement, []);
        groups.get(button.parentElement).push(button);
      }
      const [from, to] = Array.from(groups.values());
      for (const [group, unit] of [[from, command.from], [to, command.to]]) {
        if (!unit) continue;
        const button = group && group.find(node => node.dataset.unit === unit);
        if (!button) return false;
        button.click();
      }
    } else if (def.pair) {
      const select = el(def.from);
      if (!select) return false;
      const [currentFrom, currentTo] = select.value.split('-');
      let from = command.from || currentFrom, to = command.to || currentTo;
      if (from === to) { if (command.from) to = currentFrom; else from = currentTo; }
      if (!writeValue(select, from + '-' + to)) return false;
    } else {
      if (command.from && !(el(def.from) && writeValue(el(def.from), command.from))) return false;
      if (command.to && command.to !== command.from) {
        if (def.to === def.from && command.from) return false;
        if (!(el(def.to) && writeValue(el(def.to), command.to))) return false;
      }
    }
    if (command.amount !== undefined) {
      const field = FIELD_BY_KEY.get(command.value + '.value');
      if (!field || !await setField(field.key, command.amount)) return false;
    }
    return true;
  }

  async function execute(command) {
    const conversation = window.OrbitConversation;
    switch (command.type) {
      case 'navigate': return activatePanel(command.value);
      case 'tool': return openTool(command.value);
      case 'theme': {
        const before = root.getAttribute('data-theme') || doc.querySelector('.theme-card.active[data-theme]')?.dataset.theme || 'orbit';
        const ok = await applyTheme(command.value);
        if (ok && before !== command.value) previousTheme = before;
        return ok;
      }
      case 'theme-previous':
        return previousTheme ? execute({ type: 'theme', value: previousTheme }) : false;
      case 'press': return pressControl(command.value);
      case 'set-control': return setControl(command.value, command.state);
      case 'keys': return typeKeys(command.value);
      case 'input': return setField(command.value, command.text);
      case 'unit': return setUnits(command);
      case 'sequence': {
        for (const step of command.steps) {
          if (!await execute(step)) return false;
          remember(step);
          if (step.type === 'stop-conversation') break;
          await wait(60);
        }
        return true;
      }
      case 'solver-section': return openSolverSection(command.value);
      case 'app-settings': {
        const panel = doc.getElementById('orbitSettingsPanel');
        if (!panel) return false;
        if (command.value === 'close') {
          if (!panel.hidden) doc.getElementById('settingsClose')?.click();
          for (let attempt = 0; attempt < 20 && !panel.hidden; attempt++) await wait(40);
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
      case 'open-feedback': return openFeedback();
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
        const wanted = command.value !== 'close';
        if (button.getAttribute('aria-expanded') !== String(wanted)) button.click();
        return button.getAttribute('aria-expanded') === String(wanted);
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
  const turnExecuted = new Map();
  const samples = [];
  let interimTimer = 0;
  let interimCommandKey = '';
  let interimCommand = null;
  let interimText = '';
  let lastCommand = null;
  let lastCommandAt = 0;
  let pendingOptions = null;
  let pendingAt = 0;
  let previousTheme = '';
  let queue = Promise.resolve();

  function timedParse(heard) {
    const clock = window.performance && window.performance.now ? () => window.performance.now() : () => Date.now();
    const started = clock();
    const command = parseVoiceCommand(heard, readContext());
    samples.push(clock() - started);
    if (samples.length > 500) samples.shift();
    return command;
  }

  function metrics() {
    const sorted = samples.slice().sort((a, b) => a - b);
    const at = p => sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] * 1000) / 1000 : 0;
    return { samples: sorted.length, p50: at(0.5), p95: at(0.95), unit: 'ms' };
  }

  const commandKey = command => [command.type, command.value || '', command.state, command.text, command.from, command.to, command.amount].join('|');

  function clearInterimCandidate() {
    if (interimTimer) window.clearTimeout(interimTimer);
    interimTimer = 0;
    interimCommandKey = '';
    interimCommand = null;
  }

  function remember(command) {
    if (command.type === 'sequence' || command.type === 'clarify') return;
    lastCommand = command;
    lastCommandAt = Date.now();
  }

  function runParsedCommand(command) {
    if (command.type === 'clarify') {
      pendingOptions = command.options;
      pendingAt = Date.now();
      showFeedback(langIsEnglish() ? command.en : command.fa);
      return;
    }
    const now = Date.now();
    const key = commandKey(command);
    if (now - (recentCommands.get(key) || 0) < DEDUPE_MS) return;
    recentCommands.set(key, now);
    for (const [oldKey, time] of recentCommands) if (now - time > 8000) recentCommands.delete(oldKey);
    while (recentCommands.size > 30) recentCommands.delete(recentCommands.keys().next().value);
    pendingOptions = null;

    /* One command at a time, so a later correction cannot be overtaken by an earlier one. */
    queue = queue.then(() => execute(command)).then(ok => {
      if (ok) {
        remember(command);
        showFeedback(command.type === 'navigate' || command.type === 'tool' || command.type === 'theme'
          ? (langIsEnglish() ? 'Command completed' : 'فرمان اجرا شد')
          : (langIsEnglish() ? command.en : command.fa));
      } else showFeedback(langIsEnglish() ? 'That command could not be completed.' : 'اجرای این فرمان ممکن نشد.');
      doc.dispatchEvent(new CustomEvent('orbitx:voice-command', { detail: { type: command.type, value: command.value || '', ok: !!ok } }));
    }).catch(() => showFeedback(langIsEnglish() ? 'That command could not be completed.' : 'اجرای این فرمان ممکن نشد.'));
  }

  function commandAllowedWhileDisabled(command) {
    return command && command.type === 'enable-control';
  }

  function assistantOutputIsActive() {
    try {
      const engine = window.OrbitConversationEngine;
      return !!(engine && typeof engine.isAssistantSpeaking === 'function' && engine.isAssistantSpeaking());
    } catch (_) { return false; }
  }

  function canProcess(detail, command) {
    return !!detail && detail.role === 'user' && sessionIsActive() && !assistantOutputIsActive() &&
      (enabled || commandAllowedWhileDisabled(command));
  }

  window.addEventListener('orbitvoice:interim-message', event => {
    const detail = event && event.detail;
    if (!detail || detail.role !== 'user' || !sessionIsActive()) return;
    const heard = String(detail.text || '').trim();
    if (!heard || heard.length > 220) { clearInterimCandidate(); interimText = ''; return; }
    if (heard === interimText) return;
    interimText = heard;
    const command = timedParse(heard);
    if (!isInterimSafe(command) || !canProcess(detail, command)) { clearInterimCandidate(); return; }
    const key = commandKey(command);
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
      if (!ready || !readyKey || !canProcess(detail, ready)) return;
      turnExecuted.set(readyKey, Date.now());
      runParsedCommand(ready);
    }, isComplete(heard) ? INTERIM_COMPLETE_MS : INTERIM_STABILITY_MS);
  });

  window.addEventListener('orbitvoice:message', event => {
    const detail = event && event.detail;
    if (!detail || detail.role !== 'user') return;
    const heard = String(detail.text || '').trim();
    clearInterimCandidate();
    interimText = '';
    const executed = new Map(turnExecuted);
    turnExecuted.clear();
    if (!heard || heard.length > 220) return;
    const command = timedParse(heard);
    if (!command || !canProcess(detail, command)) return;
    /* The final transcript decides; a step already run from this turn's interim text is not repeated. */
    if (Date.now() - (executed.get(commandKey(command)) || 0) < TURN_TTL_MS) return;
    runParsedCommand(command);
  });

  /* probe() only reports whether a registry entry resolves to a usable element; it never presses anything. */
  const probe = async key => !!await findControl(CONTROL_BY_KEY.get(key) || FIELD_BY_KEY.get(key));
  window.OrbitXVoiceControl = Object.freeze({ version: VERSION, isEnabled: () => enabled, metrics, probe });
  updateToggle();
  new MutationObserver(updateToggle).observe(root, { attributes: true, attributeFilter: ['lang'] });
  try { doc.dispatchEvent(new CustomEvent('orbitx:voice-control-state', { detail: { enabled } })); } catch (_) {}
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') installVoiceControl();
