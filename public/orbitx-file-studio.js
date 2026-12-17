/* ORBIT X file studio: files written by the AI become cards (preview, save, share, copy).
 * The file lives inside the reply text, so chat history restores it with no extra storage.
 * The card is a SIBLING after the bot message, so the formatter cannot remove it. */
(() => {
  'use strict';
  const panel = document.getElementById('botPanel');
  const log = panel && panel.querySelector('.obot-log');
  if (!log || window.OrbitFiles) return;

  const EXT = { txt: 'text/plain', md: 'text/markdown', json: 'application/json', csv: 'text/csv', html: 'text/html',
    xml: 'application/xml', svg: 'image/svg+xml', js: 'text/javascript', mjs: 'text/javascript', ts: 'text/plain',
    css: 'text/css', py: 'text/x-python', sql: 'application/sql', yaml: 'text/yaml', yml: 'text/yaml', tex: 'text/x-tex', srt: 'text/plain' };
  /* Four backticks, so ``` blocks inside a file do not end it early. */
  const BLOCK = /````(?:orbitfile|orbit)[ \t]+([^\n`]{1,100})\n([\s\S]*?)\n````(?!`)/gi;
  const t = (a, b) => (document.documentElement.lang !== 'en' ? a : b);

  const cleanName = value => String(value).trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 100);
  const parse = raw => [...String(raw || '').replace(/\r\n/g, '\n').matchAll(BLOCK)]
    .map(m => ({ name: cleanName(m[1]), text: m[2] }))
    .filter(f => Object.hasOwn(EXT, f.name.split('.').pop().toLowerCase()));

  const WANT = /(فایل|خروجی\s+(?:csv|json|html)|\.(?:txt|md|json|csv|html|xml|svg|js|mjs|ts|css|py|sql|yaml|yml|tex|srt)\b|\b(?:file|txt|csv|json|html|svg|xml|yaml|srt)\b)/i;
  const VERB = /(بساز|بده|بدی|تولید|درست کن|بنویس|ارسال کن|بفرست|تحویل|دانلود|می[\s\u200c]?خوا|create|make|generate|write|send|export|give|need|want)/i;
  const wants = text => WANT.test(text) && VERB.test(text);
  const RULE = '\n\n[ORBIT X FILE DELIVERY — IMPORTANT]\n' +
    'When the user requests a downloadable file, put the complete file content in its own block using exactly this syntax:\n' +
    '````orbitfile name.ext\n(full content)\n````\n' +
    'The chat automatically turns this block into a real file attachment with Preview and Save controls. This is already handled by the app. ' +
    'If you provide a valid file block, NEVER say that you cannot create, attach, send, or provide a downloadable file; NEVER say that you cannot activate a download button; NEVER ask the user to copy/paste the content manually. ' +
    'After the block, give one brief, direct confirmation in the user’s language that the file is attached and ready. Do not describe internal implementation details. ' +
    'Only if you cannot produce the complete file content, do not emit a file block and clearly explain the real limitation. ' +
    'Allowed extensions: ' + Object.keys(EXT).join(', ') + '. No placeholders.]';

  const style = document.createElement('style');
  style.textContent = '.oxf-status{flex:none;align-self:flex-start;width:min(92%,460px);font-size:12px;line-height:1.7;opacity:.82;margin:5px 0 2px;padding:0 4px}' +    '.oxf{flex:none;align-self:flex-start;width:min(92%,460px);margin:4px 0 8px;padding:10px;border-radius:16px;background:rgba(127,127,127,.1);border:1px solid rgba(127,127,127,.25)}' +
    '.oxf-name{direction:ltr;text-align:left;font-weight:700;font-size:13px;word-break:break-all}.oxf-meta{font-size:11px;opacity:.65;margin:2px 0 8px}' +
    '.oxf-bar{display:flex;flex-wrap:wrap;gap:6px}.oxf-bar button{min-height:40px;padding:0 14px;border:0;border-radius:12px;background:rgba(127,127,127,.18);color:inherit;font:inherit;cursor:pointer}' +
    '.oxf-view{margin-top:8px;width:100%;height:320px;border:0;border-radius:10px;overflow:auto}pre.oxf-view{direction:ltr;text-align:left;white-space:pre-wrap;font-size:12px;background:rgba(0,0,0,.25);padding:8px;box-sizing:border-box}iframe.oxf-view{background:#fff}';
  document.head.append(style);

  const el = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls; if (text != null) n.textContent = text; return n; };

  function card(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    /* BOM keeps Persian text readable when Excel opens a CSV. */
    const blob = new Blob([ext === 'csv' ? '\ufeff' + file.text : file.text], { type: EXT[ext] + ';charset=utf-8' });
    const root = el('div', 'oxf'), bar = el('div', 'oxf-bar');
    const add = (label, action) => { const b = el('button', '', label); b.type = 'button'; b.onclick = () => action(b); bar.append(b); };
    add(t('نمایش', 'Preview'), () => {
      const open = root.querySelector('.oxf-view');
      if (open) return open.remove();
      const html = ext === 'html' || ext === 'svg';
      const view = el(html ? 'iframe' : 'pre', 'oxf-view', html ? null : file.text);
      /* No allow-same-origin: AI code can never reach the app's data. */
      if (html) { view.setAttribute('sandbox', 'allow-scripts'); view.srcdoc = file.text; }
      root.append(view);
    });
    add(t('ذخیره', 'Save'), () => {
      const a = el('a', ''), url = URL.createObjectURL(blob);
      a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
    const share = new File([blob], file.name, { type: blob.type });
    if (navigator.canShare?.({ files: [share] })) add(t('اشتراک', 'Share'), () => navigator.share({ files: [share] }).catch(() => {}));
    add(t('کپی', 'Copy'), b => navigator.clipboard?.writeText(file.text).then(() => { b.textContent = t('کپی شد', 'Copied'); }).catch(() => {}));
    root.append(el('div', 'oxf-name', file.name), el('div', 'oxf-meta', (blob.size / 1024).toFixed(1) + ' KB'), bar);
    return root;
  }

  function sweep() {
    log.querySelectorAll('.oxf-group').forEach(g => {
      if (!g._owner.isConnected) { g._owner._oxf = null; g.remove(); return; }
      const hidden = g._owner.classList.contains('obu-gone') || g._owner.classList.contains('ocx-leave');
      if (g.hidden !== hidden) g.hidden = hidden;
    });
    log.querySelectorAll('.obot-msg.bot').forEach(message => {
      const files = parse(message.dataset.orbitRaw ?? message.dataset.orbitxRenderedRaw ?? message.dataset.src ?? message.textContent);
      const key = JSON.stringify(files);
      if (message._oxf?.isConnected && message._oxfKey === key) return;
      message._oxf?.remove(); message._oxf = null;
      if (!files.length) return;
      /* A few models still prepend a stale "I cannot attach files" disclaimer even though
         they emitted a valid file block. Correct only that contradictory prose; never touch
         code/preformatted file contents or unrelated parts of the answer. */
      if (message.dataset.oxfResponseRepaired !== '1') {
        const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT);
        const nodes = []; let current;
        while ((current = walker.nextNode())) {
          if (current.parentElement?.closest('pre,code,script,style,textarea')) continue;
          nodes.push(current);
        }
        const unable = /نمی‌توانم|نمیتونم|نمی\s+توانم|قادر\s+نیستم|امکان\s+ندارم|ناتوان\s+از|cannot|can't|unable\s+to|not\s+able\s+to|can't\s+directly/i;
        const fileTopic = /فایل|دانلود|پیوست|ضمیمه|ارسال\s+فایل|file|download|attach|attachment/i;
        for (const node of nodes) {
          const chunks = node.nodeValue.split(/(?<=[.!؟۔])\s+|\n+/u);
          const kept = chunks.filter(part => !(unable.test(part) && fileTopic.test(part)));
          if (kept.length !== chunks.length) node.nodeValue = kept.join(' ');
        }
        message.dataset.oxfResponseRepaired = '1';
      }
      const group = el('div', 'oxf-group'); group.style.display = 'contents';
      group._owner = message;
      group.append(el('div', 'oxf-status', t('فایل' + (files.length > 1 ? '‌ها' : '') + ' ساخته شد و به پاسخ پیوست شده است.', 'The file' + (files.length > 1 ? 's are' : ' is') + ' attached and ready to save.')));
      group.append(...files.map(card));
      message._oxf = group; message._oxfKey = key; message.after(group);
    });
  }
  let queued = false;
  new MutationObserver(() => { if (!queued) { queued = true; setTimeout(() => { queued = false; sweep(); }, 120); } })
    .observe(log, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-src'] });
  sweep();

  /* Tell the model how to send a file, only when the user asks for one. */
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input?.url || '';
    if (/^\/api\/chat(\/|$)/.test(url) && typeof init?.body === 'string') {
      try {
        const payload = JSON.parse(init.body);
        if (typeof payload.message === 'string' && payload.message.length < 4000 && wants(payload.message)) {
          init = { ...init, body: JSON.stringify({ ...payload, message: payload.message + RULE }) };
        }
      } catch (_) {}
    }
    return nativeFetch(input, init);
  };
  window.OrbitFiles = { parse, wants };
})();
