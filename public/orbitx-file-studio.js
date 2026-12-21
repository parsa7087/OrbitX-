/* ORBIT X file studio v2: files written by the AI become Claude-style file cards.
 * Card: type icon, file name, "Type · EXT", download button. Tap the card for a preview panel
 * (Preview / Code tabs, copy, download, share, close).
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
  /* kind = the grey label Claude shows before the extension; hue = icon tile colour. */
  const KIND = {
    md: ['Document', 'سند', 210], txt: ['Document', 'سند', 210], tex: ['Document', 'سند', 210], srt: ['Subtitles', 'زیرنویس', 210],
    json: ['Data', 'داده', 38], csv: ['Spreadsheet', 'جدول', 145], xml: ['Data', 'داده', 38], yaml: ['Data', 'داده', 38], yml: ['Data', 'داده', 38],
    html: ['Web page', 'صفحه وب', 18], svg: ['Image', 'تصویر', 285], css: ['Code', 'کد', 265],
    js: ['Code', 'کد', 50], mjs: ['Code', 'کد', 50], ts: ['Code', 'کد', 215], py: ['Code', 'کد', 205], sql: ['Code', 'کد', 190]
  };
  /* Which line-icon (see ICON below) each extension uses. This helper was missing, which made every card throw. */
  const ICON_KEY = {
    md: 'doc', txt: 'doc', tex: 'doc', srt: 'sub',
    json: 'data', xml: 'data', yaml: 'data', yml: 'data',
    csv: 'sheet', html: 'web', svg: 'image',
    css: 'code', js: 'code', mjs: 'code', ts: 'code', py: 'code', sql: 'code'
  };
  const iconKey = ext => ICON_KEY[String(ext || '').toLowerCase()] || 'code';
  /* Accept the dedicated file transport block and fall back to ordinary code fences
     only when the preceding user message explicitly requested a file. */
  const BLOCK = /\x60{4}orbitfile[ \t]+([^\n\x60]{1,100})\r?\n([\s\S]*?)\r?\n\x60{4}(?!\x60)/gi;
  const FENCED_BLOCK = /(^|\n)(\x60{3,})([^\n\x60]*)\r?\n([\s\S]*?)\r?\n\2[ \t]*(?=\n|$)/g;
  const LANG_EXT = {
    javascript: 'js', jsx: 'js', typescript: 'ts', tsx: 'ts', python: 'py',
    markdown: 'md', text: 'txt', plaintext: 'txt', plain: 'txt',
    html: 'html', htm: 'html', json: 'json', csv: 'csv', xml: 'xml',
    svg: 'svg', css: 'css', js: 'js', mjs: 'mjs', ts: 'ts', py: 'py',
    sql: 'sql', yaml: 'yaml', yml: 'yml', tex: 'tex', srt: 'srt', txt: 'txt', md: 'md'
  };
  const fa = () => document.documentElement.lang !== 'en';
  const t = (a, b) => (fa() ? a : b);

  const cleanName = value => String(value).trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 100);
  const fileRecord = (name, text) => {
    const safeName = cleanName(name);
    const ext = safeName.split('.').pop().toLowerCase();
    return Object.hasOwn(EXT, ext) ? { name: safeName, text: String(text ?? '') } : null;
  };
  const parse = (raw, allowPlainFences = false) => {
    const source = String(raw || '').replace(/\r\n/g, '\n');
    const explicit = [...source.matchAll(BLOCK)].map(m => fileRecord(m[1], m[2])).filter(Boolean);
    if (explicit.length || !allowPlainFences) return explicit;
    return [...source.matchAll(FENCED_BLOCK)].map(m => {
      const tokens = String(m[3] || '').trim().split(/\s+/).filter(Boolean);
      let name = tokens.find(token => {
        const ext = token.split('.').pop().toLowerCase();
        return /\.[a-z0-9]{1,8}$/i.test(token) && Object.hasOwn(EXT, ext);
      });
      if (!name && /^orbitfile$/i.test(tokens[0] || '') && tokens[1]) name = tokens[1];
      if (!name) {
        const language = String(tokens[0] || '').toLowerCase().replace(/^language-/, '');
        const ext = LANG_EXT[language] || (Object.hasOwn(EXT, language) ? language : '');
        if (ext) name = 'index.' + ext;
      }
      return name ? fileRecord(name, m[4]) : null;
    }).filter(Boolean);
  };

  const WANT = /(فایل|خروجی|دانلودی|قابل\s+دانلود|\bfile\b|\.(?:txt|md|json|csv|html?|xml|svg|js|mjs|ts|jsx|tsx|css|py|sql|ya?ml|tex|srt)\b|\b(?:txt|md|json|csv|html?|xml|svg|js|mjs|ts|jsx|tsx|css|py|sql|ya?ml|tex|srt)\b)/i;
  const VERB = /(بساز(?:م|ی|ید)?|بده|بدی|بدید|تولید|درست(?:ش)?\s*کن|ایجاد(?:ش)?\s*کن|ساخت(?:ن|ه)?|بنویس|ارسال(?:ش)?\s*کن|بفرست|تحویل|دانلود|ذخیره|تبدیل(?:ش)?\s*کن|create|make|generate|write|send|export|download|save|convert|turn\s+into|give)/i;
  const CONVERT_TO_FILE = /(?:فایل|خروجی)(?:ش)?\s*(?:(?:html?|txt|md|json|csv|xml|svg|js|mjs|ts|jsx|tsx|css|py|sql|ya?ml|tex|srt)\s*)?(?:مستقل(?:ش)?\s*)?(?:کن|بکن|درست\s*کن)|\b(?:html?|txt|md|json|csv|xml|svg|js|mjs|ts|jsx|tsx|css|py|sql|ya?ml|tex|srt)\s*(?:مستقل\s*)?(?:کن|بکن)\b/i;
  const wants = text => {
    const value = String(text || '');
    return WANT.test(value) && (VERB.test(value) || CONVERT_TO_FILE.test(value));
  };
  const RULE_FENCE = String.fromCharCode(96).repeat(4);
  const RULE = '\n\n[ORBIT X file delivery: when a downloadable file is requested, put each complete file in its own block, exactly as\n' +
    RULE_FENCE + 'orbitfile filename.ext\n(full file content)\n' + RULE_FENCE + '\n' +
    'Allowed extensions: ' + Object.keys(EXT).join(', ') + '. Use a real filename and never use placeholders.]';

  /* Locate a JSON string property without parsing/re-serializing the whole chat body.
     Chat requests may contain several megabytes of base64 attachments. */
  function findJSONStringField(source, name) {
    const text = String(source || ''), token = JSON.stringify(name);
    let at = text.indexOf(token);
    while (at >= 0) {
      const previous = text.slice(0, at).trimEnd().slice(-1);
      if (previous !== '{' && previous !== ',') {
        at = text.indexOf(token, at + token.length);
        continue;
      }
      let pos = at + token.length;
      while (pos < text.length && /\s/.test(text[pos])) pos++;
      if (text[pos++] !== ':') {
        at = text.indexOf(token, at + token.length);
        continue;
      }
      while (pos < text.length && /\s/.test(text[pos])) pos++;
      if (text[pos] !== '"') {
        at = text.indexOf(token, at + token.length);
        continue;
      }
      const start = pos++;
      let escaped = false;
      for (; pos < text.length; pos++) {
        const ch = text[pos];
        if (escaped) { escaped = false; continue; }
        if (ch === '\\') { escaped = true; continue; }
        if (ch === '"') break;
      }
      if (pos >= text.length) return null;
      try {
        return { start, end: pos + 1, value: JSON.parse(text.slice(start, pos + 1)) };
      } catch (_) { return null; }
    }
    return null;
  }

  function rewriteJSONStringField(source, name, transform) {
    const text = String(source || ''), field = findJSONStringField(text, name);
    if (!field || typeof field.value !== 'string') return source;
    const updated = transform(field.value);
    if (typeof updated !== 'string' || updated === field.value) return source;
    return text.slice(0, field.start) + JSON.stringify(updated) + text.slice(field.end);
  }

  const css = `
.oxf{flex:none;align-self:flex-start;width:min(92%,440px);margin:6px 0 8px;display:flex;align-items:center;gap:12px;padding:10px 12px;box-sizing:border-box;
 border-radius:14px;background:var(--panel,rgba(127,127,127,.1));border:1px solid var(--line,rgba(127,127,127,.28));color:var(--text,inherit);cursor:pointer;
 text-align:start;font:inherit;-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:border-color .18s,background .18s,transform .15s}
.oxf:hover{border-color:color-mix(in srgb,var(--a,#65eadb) 45%,var(--line,#2a3a50))}
.oxf:active{transform:scale(.985)}
.oxf:focus-visible{outline:2px solid var(--a,#65eadb);outline-offset:2px}
.oxf-ic{flex:none;width:44px;height:44px;border-radius:11px;display:grid;place-items:center;position:relative;
 background:color-mix(in srgb,hsl(var(--h) 80% 60%) 16%,transparent);color:hsl(var(--h) 85% 68%);border:1px solid color-mix(in srgb,hsl(var(--h) 80% 60%) 30%,transparent)}
.oxf-ic svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.oxf-tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.oxf-name{direction:ltr;text-align:start;unicode-bidi:plaintext;font-weight:700;font-size:13px;line-height:1.5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.oxf-meta{font-size:11px;line-height:1.5;color:var(--muted,inherit);opacity:.9;display:flex;gap:6px;align-items:center;min-width:0}
.oxf-meta bdi{unicode-bidi:isolate}
.oxf-dl{flex:none;width:38px;height:38px;border-radius:10px;border:1px solid var(--line,rgba(127,127,127,.28));background:transparent;color:inherit;display:grid;place-items:center;cursor:pointer;padding:0;transition:background .18s,border-color .18s}
.oxf-dl:hover{background:color-mix(in srgb,var(--a,#65eadb) 14%,transparent);border-color:color-mix(in srgb,var(--a,#65eadb) 45%,var(--line,#2a3a50))}
.oxf-dl svg,.oxv-btn svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.oxv{position:fixed;inset:0;z-index:2147483000;display:flex;justify-content:flex-end;align-items:flex-end;overscroll-behavior:contain}
.oxv-scrim{position:absolute;inset:0;background:rgba(0,0,0,.5);will-change:opacity}
.oxv[data-closing]{pointer-events:none}
.oxv-box{position:relative;width:100%;height:min(88dvh,100%);max-height:100%;display:flex;flex-direction:column;background:var(--bg2,#0e1522);color:var(--text,#f5f8ff);border:1px solid var(--line,#2a3a50);
 border-radius:20px 20px 0 0;overflow:hidden;will-change:transform;box-shadow:0 -12px 40px rgba(0,0,0,.45)}
.oxv-grab{flex:none;display:flex;justify-content:center;padding:8px 0 2px;background:var(--panel,#111b2a);touch-action:none;cursor:grab}
.oxv-grab i{width:38px;height:4px;border-radius:99px;background:var(--muted,#8fa1bb);opacity:.45}
.oxv-head{touch-action:none}
@media(min-width:900px){.oxv{align-items:stretch}.oxv-box{width:min(46vw,680px);height:100%;border-radius:0;border-width:0;border-inline-start-width:1px}
 html[dir=rtl] .oxv{justify-content:flex-start}.oxv-grab{display:none}}
.oxv-head{flex:none;display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid var(--line,#2a3a50);background:var(--panel,#111b2a)}
.oxv-head .oxf-ic{width:36px;height:36px;border-radius:9px}.oxv-head .oxf-ic svg{width:18px;height:18px}
.oxv-ttl{flex:1;min-width:0;display:flex;flex-direction:column}
.oxv-btn{flex:none;min-width:36px;height:36px;padding:0 10px;border-radius:10px;border:1px solid transparent;background:transparent;color:inherit;font:inherit;font-size:12px;font-weight:700;
 display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:background .18s}
.oxv-btn:hover{background:color-mix(in srgb,var(--text,#fff) 10%,transparent)}
.oxv-btn.ok{color:var(--a,#65eadb)}
.oxv-tabs{flex:none;display:flex;gap:4px;padding:8px 12px 0;direction:ltr}
.oxv-tab{padding:6px 14px;border-radius:9px 9px 0 0;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--muted,#8fa1bb);font:inherit;font-size:12px;font-weight:700;cursor:pointer}
.oxv-tab[aria-selected=true]{color:var(--text,#fff);border-bottom-color:var(--a,#65eadb)}
.oxv-body{flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;position:relative}
.oxv-code{margin:0;padding:12px 0;direction:ltr;text-align:left;font:12px/1.7 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;tab-size:2;min-width:max-content}
.oxv-code div{display:flex;padding:0 14px 0 0}.oxv-code i{flex:none;width:44px;padding-right:12px;text-align:right;font-style:normal;color:var(--muted,#8fa1bb);opacity:.55;user-select:none;-webkit-user-select:none}
.oxv-code span{white-space:pre}
.oxv-doc{padding:16px 18px 28px;font-size:13.5px;line-height:1.95;overflow-wrap:anywhere;unicode-bidi:plaintext}
.oxv-doc h1,.oxv-doc h2,.oxv-doc h3{margin:1.1em 0 .4em;line-height:1.5}.oxv-doc h1{font-size:1.5em}.oxv-doc h2{font-size:1.25em}.oxv-doc h3{font-size:1.1em}
.oxv-doc p{margin:.5em 0}.oxv-doc ul,.oxv-doc ol{margin:.5em 0;padding-inline-start:1.5em}.oxv-doc code{direction:ltr;unicode-bidi:isolate;padding:1px 5px;border-radius:5px;background:color-mix(in srgb,var(--text,#fff) 10%,transparent);font:12px ui-monospace,Menlo,Consolas,monospace}
.oxv-doc pre{direction:ltr;text-align:left;margin:.7em 0;padding:10px 12px;border-radius:10px;background:color-mix(in srgb,#000 30%,transparent);overflow:auto;font:12px/1.7 ui-monospace,Menlo,Consolas,monospace}
.oxv-doc blockquote{margin:.6em 0;padding:2px 12px;border-inline-start:3px solid var(--a,#65eadb);color:var(--muted,#8fa1bb)}.oxv-doc hr{border:0;border-top:1px solid var(--line,#2a3a50);margin:1em 0}
.oxv-doc a{color:var(--a,#65eadb)}
.oxv-tbl{padding:12px;overflow:auto}.oxv-tbl table{border-collapse:collapse;font-size:12px;min-width:100%}
.oxv-tbl th,.oxv-tbl td{border:1px solid var(--line,#2a3a50);padding:6px 10px;text-align:start;white-space:nowrap;unicode-bidi:plaintext}.oxv-tbl th{background:var(--panel,#111b2a);position:sticky;top:0}
.oxv-frame{display:block;width:100%;height:100%;min-height:60dvh;border:0;background:#fff}
.oxv-img{display:grid;place-items:center;padding:16px;min-height:100%;box-sizing:border-box;background:repeating-conic-gradient(rgba(127,127,127,.18) 0 25%,transparent 0 50%) 0 0/20px 20px}.oxv-img img{max-width:100%;max-height:70dvh}
.oxv-foot{flex:none;padding:6px 14px;font-size:11px;color:var(--muted,#8fa1bb);border-top:1px solid var(--line,#2a3a50);display:flex;justify-content:space-between;gap:8px;direction:ltr}
@media(prefers-reduced-motion:reduce){.oxf{transition:none}}`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const ICON = {
    doc: [
      ['path', { d: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z' }],
      ['path', { d: 'M14 3v5h5M9 13h6M9 17h4' }]
    ],
    code: [
      ['path', { d: 'm8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14' }]
    ],
    data: [
      ['path', { d: 'M8 4C6.5 4 6 5 6 6.5v2.2C6 10 5.2 11 4 12c1.2 1 2 2 2 3.3v2.2C6 19 6.5 20 8 20M16 4c1.5 0 2 1 2 2.5v2.2c0 1.3.8 2.3 2 3.3-1.2 1-2 2-2 3.3v2.2c0 1.5-.5 2.5-2 2.5' }]
    ],
    sheet: [
      ['rect', { x: '4', y: '4', width: '16', height: '16', rx: '2' }],
      ['path', { d: 'M4 10h16M4 15h16M10 4v16' }]
    ],
    web: [
      ['circle', { cx: '12', cy: '12', r: '9' }],
      ['path', { d: 'M3 12h18M12 3c2.6 2.7 2.6 15.3 0 18M12 3c-2.6 2.7-2.6 15.3 0 18' }]
    ],
    image: [
      ['rect', { x: '3.5', y: '4.5', width: '17', height: '15', rx: '2' }],
      ['circle', { cx: '9', cy: '10', r: '1.6' }],
      ['path', { d: 'm4 18 5-5 4 4 2.5-2.5L20 18' }]
    ],
    sub: [
      ['rect', { x: '3.5', y: '5', width: '17', height: '14', rx: '2.5' }],
      ['path', { d: 'M7 11h4M13 11h4M7 15h2M11 15h6' }]
    ]
  };
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const svg = key => {
    const s = document.createElementNS(SVG_NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    for (const [tag, attributes] of (ICON[key] || ICON.code)) {
      const child = document.createElementNS(SVG_NS, tag);
      for (const [name, value] of Object.entries(attributes)) child.setAttribute(name, value);
      s.append(child);
    }
    return s;
  };
  /* Plain SVG path data only: icon() assigns these to a path's "d" attribute. */
  const DL = 'M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19.5h14';
  const CP = 'M10.5 8.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM5.5 15.5v-9a2 2 0 0 1 2-2h9';
  const OK = 'm5 12.5 4.5 4.5L19 7.5';
  const SH = 'M12 15V4m0 0L8 8m4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5';
  const X = 'M6 6l12 12M18 6 6 18';
  const icon = d => {
    const s = document.createElementNS(SVG_NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    const child = document.createElementNS(SVG_NS, 'path');
    child.setAttribute('d', d);
    s.append(child);
    return s;
  };
  const iconBtn = (cls, path, label) => { const b = el('button', cls); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; b.append(icon(path)); return b; };

  const sizeText = n => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
  function info(file) {
    const ext = file.name.split('.').pop().toLowerCase(), k = KIND[ext] || ['File', 'فایل', 210];
    /* BOM keeps Persian text readable when Excel opens a CSV. */
    const blob = new Blob([ext === 'csv' ? '\ufeff' + file.text : file.text], { type: EXT[ext] + ';charset=utf-8' });
    return { ext, kind: fa() ? k[1] : k[0], hue: k[2], blob };
  }
  const iconTile = d => { const n = el('div', 'oxf-ic'); n.style.setProperty('--h', d.hue); n.append(svg(iconKey(d.ext))); return n; };

  function save(file, d) {
    const a = el('a'), url = URL.createObjectURL(d.blob);
    a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  const canShare = (file, d) => { try { const f = new File([d.blob], file.name, { type: d.blob.type }); return navigator.canShare?.({ files: [f] }) ? f : null; } catch (_) { return null; } };
  const flash = (btn, ok) => { btn.classList.add('ok'); const old = btn.firstChild; btn.replaceChildren(icon(OK)); setTimeout(() => { btn.classList.remove('ok'); btn.replaceChildren(old); }, 1400); };

  /* Parse and validate absolute HTTP(S) links before assigning an href. */
  function safeHttpHref(value) {
    try {
      const url = new URL(String(value));
      if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) return null;
      return url.href;
    } catch (_) { return null; }
  }

  /* Small, safe markdown: every piece of text goes through textContent, never innerHTML. */
  function inline(parent, s) {
    const re = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*)|(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g;
    let last = 0, m;
    while ((m = re.exec(s))) {
      if (m.index > last) parent.append(s.slice(last, m.index));
      const x = m[0];
      if (m[1]) parent.append(el('code', '', x.slice(1, -1)));
      else if (m[2]) parent.append(el('strong', '', x.slice(2, -2)));
      else if (m[3]) parent.append(el('em', '', x.slice(1, -1)));
      else {
        const i = x.indexOf(']('), href = safeHttpHref(x.slice(i + 2, -1));
        if (!href) parent.append(x);
        else { const a = el('a', '', x.slice(1, i)); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.referrerPolicy = 'no-referrer'; parent.append(a); }
      }
      last = m.index + x.length;
    }
    if (last < s.length) parent.append(s.slice(last));
  }
  function markdown(src) {
    const root = el('div', 'oxv-doc'), lines = src.replace(/\r\n/g, '\n').split('\n');
    let i = 0, list = null, para = [];
    const flushP = () => { if (para.length) { const p = el('p'); inline(p, para.join(' ')); root.append(p); para = []; } };
    const flushL = () => { list = null; };
    while (i < lines.length) {
      const line = lines[i];
      let m;
      if (/^\s*```/.test(line)) {
        flushP(); flushL(); const buf = []; i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
        root.append(el('pre', '', buf.join('\n'))); i++; continue;
      }
      if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) { flushP(); flushL(); const h = el('h' + m[1].length); inline(h, m[2]); root.append(h); }
      else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flushP(); flushL(); root.append(el('hr')); }
      else if ((m = /^\s*>\s?(.*)$/.exec(line))) { flushP(); flushL(); const q = el('blockquote'); inline(q, m[1]); root.append(q); }
      else if ((m = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(line))) {
        flushP(); const tag = /\d/.test(m[1]) ? 'ol' : 'ul';
        if (!list || list.tagName.toLowerCase() !== tag) { list = el(tag); root.append(list); }
        const li = el('li'); inline(li, m[2]); list.append(li);
      } else if (!line.trim()) { flushP(); flushL(); }
      else { flushL(); para.push(line.trim()); }
      i++;
    }
    flushP();
    return root;
  }
  function csvRows(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (c !== '\r') cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.slice(0, 500);
  }
  function table(text) {
    const rows = csvRows(text), wrap = el('div', 'oxv-tbl'), tb = el('table');
    rows.forEach((r, ri) => { const tr = el('tr'); r.forEach(c => tr.append(el(ri ? 'td' : 'th', '', c))); tb.append(tr); });
    wrap.append(tb); return wrap;
  }
  function codeView(text, owner) {
    const pre = el('div', 'oxv-code'), lines = text.split('\n').slice(0, 5000);
    const row = (l, n) => { const r = el('div'); r.append(el('i', '', String(n + 1)), el('span', '', l || ' ')); return r; };
    const FIRST = 160;
    lines.slice(0, FIRST).forEach((l, n) => pre.append(row(l, n)));
    if (lines.length > FIRST) {
      let at = FIRST;
      const more = () => {
        if (!pre.isConnected || (owner && owner._gone)) return;
        const frag = document.createDocumentFragment();
        for (const end = Math.min(lines.length, at + 400); at < end; at++) frag.append(row(lines[at], at));
        pre.append(frag);
        if (at < lines.length) setTimeout(more, 16);
      };
      setTimeout(more, still() ? 0 : 520);
    }
    return pre;
  }

  /* Motion: the panel rises from the bottom like Claude's file view (side panel on wide screens),
     a scrim fades in, the content follows a beat later; close reverses it, and a swipe down on the
     handle or header dismisses it. Everything is transform/opacity on the compositor. */
  const EASE_OUT = 'cubic-bezier(.32,.72,0,1)', EASE_IN = 'cubic-bezier(.4,0,.2,1)';
  const still = () => document.documentElement.classList.contains('orbitx-reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wide = () => matchMedia('(min-width:900px)').matches;
  const offscreen = () => (wide() ? 'translateX(' + (document.documentElement.dir === 'rtl' ? -100 : 100) + '%)' : 'translateY(100%)');

  let openView = null;
  /* Always ends with the layer removed, whatever happened to the animation, so it can never block taps. */
  function removeView(v, restoreFocus) {
    if (!v || v._gone) return;
    v._gone = true; clearTimeout(v._t);
    document.removeEventListener('keydown', v._key, true);
    v._revokePreview?.();
    v.remove();
    if (openView === v) openView = null;
    if (restoreFocus) v._back?.focus?.({ preventScroll: true });
  }
  function closeView() {
    const v = openView; if (!v || v._gone || v._closing) return;
    v._closing = true; v.setAttribute('data-closing', '');
    const box = v._box, scrim = v._scrim;
    if (still() || !box?.animate) return removeView(v, true);
    const dur = wide() ? 260 : 300, dy = v._dy || 0;
    const from = dy ? 'translateY(' + dy + 'px)' : 'none';
    const op = Math.max(0, Math.min(1, parseFloat(scrim.style.opacity || '1')));
    try {
      box.getAnimations().forEach(x => x.cancel());
      const a = box.animate([{ transform: from }, { transform: offscreen() }], { duration: dur, easing: EASE_IN, fill: 'forwards' });
      scrim.animate([{ opacity: op }, { opacity: 0 }], { duration: dur, easing: 'ease-out', fill: 'forwards' });
      a.onfinish = a.oncancel = () => removeView(v, true);
      v._t = setTimeout(() => removeView(v, true), dur + 400);
    } catch (_) { removeView(v, true); }
  }

  function dragToDismiss(v, box, scrim, zones) {
    let id = null, y0 = 0, lastY = 0, lastT = 0, vel = 0, dy = 0;
    const down = e => {
      if (wide() || v._closing || id !== null || e.target.closest('button') || (e.pointerType === 'mouse' && e.button !== 0)) return;
      id = e.pointerId; y0 = lastY = e.clientY; lastT = performance.now(); vel = 0; dy = 0;
      try { e.currentTarget.setPointerCapture(id); } catch (_) {}
      box.getAnimations().forEach(x => x.cancel());
    };
    const move = e => {
      if (e.pointerId !== id) return;
      const now = performance.now(); vel = (e.clientY - lastY) / Math.max(1, now - lastT); lastY = e.clientY; lastT = now;
      dy = Math.max(0, e.clientY - y0); v._dy = dy;
      box.style.transform = 'translateY(' + dy + 'px)';
      scrim.style.opacity = String(Math.max(0, 1 - dy / (box.offsetHeight || 600)));
    };
    const up = e => {
      if (e.pointerId !== id) return;
      id = null;
      if (e.type !== 'pointercancel' && (dy > 110 || (vel > .55 && dy > 16))) return closeView();
      const was = dy, op = parseFloat(scrim.style.opacity || '1'); dy = 0; v._dy = 0;
      box.style.transform = ''; scrim.style.opacity = '';
      if (was > 0 && !still()) {
        box.animate([{ transform: 'translateY(' + was + 'px)' }, { transform: 'none' }], { duration: 360, easing: EASE_OUT });
        scrim.animate([{ opacity: op }, { opacity: 1 }], { duration: 360, easing: 'ease-out' });
      }
    };
    zones.forEach(z => { z.addEventListener('pointerdown', down); z.addEventListener('pointermove', move); z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up); });
  }

  function view(file, d, back) {
    if (openView) removeView(openView, false);
    const rich = ['md', 'html', 'svg', 'csv'].includes(d.ext);
    const root = el('div', 'oxv'), scrim = el('div', 'oxv-scrim'), box = el('div', 'oxv-box'), grab = el('div', 'oxv-grab'), head = el('div', 'oxv-head'), ttl = el('div', 'oxv-ttl');
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', file.name);
    const name = el('div', 'oxf-name', file.name), meta = el('div', 'oxf-meta');
    meta.append(el('bdi', '', d.kind + ' · ' + d.ext.toUpperCase()));
    ttl.append(name, meta);
    const bCopy = iconBtn('oxv-btn', CP, t('کپی', 'Copy')), bDl = iconBtn('oxv-btn', DL, t('ذخیره', 'Save')), bClose = iconBtn('oxv-btn', X, t('بستن', 'Close'));
    const shareFile = canShare(file, d), bShare = shareFile ? iconBtn('oxv-btn', SH, t('اشتراک', 'Share')) : null;
    head.append(iconTile(d), ttl, bCopy, ...(bShare ? [bShare] : []), bDl, bClose);
    const body = el('div', 'oxv-body'), foot = el('div', 'oxv-foot');
    foot.append(el('span', '', sizeText(d.blob.size)), el('span', '', file.text.split('\n').length + ' lines'));
    let previewBlobUrl = null;
    const revokePreviewBlob = () => {
      if (!previewBlobUrl) return;
      URL.revokeObjectURL(previewBlobUrl);
      previewBlobUrl = null;
    };

    const show = (mode, animate) => {
      revokePreviewBlob();
      body.replaceChildren();
      if (mode === 'code' || !rich) body.append(codeView(file.text, root));
      else if (d.ext === 'md') body.append(markdown(file.text));
      else if (d.ext === 'csv') body.append(table(file.text));
      else if (d.ext === 'svg') { const w = el('div', 'oxv-img'), im = el('img'); im.alt = file.name; im.src = URL.createObjectURL(new Blob([file.text], { type: 'image/svg+xml' })); im.onload = () => URL.revokeObjectURL(im.src); w.append(im); body.append(w); }
      else {
        /* A sandboxed Blob URL avoids assigning untrusted source text to an HTML parser sink. */
        const f = el('iframe', 'oxv-frame');
        const previewCsp = "default-src 'none'; script-src 'none'; connect-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; media-src data: blob:; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";
        const previewDocument = '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + previewCsp + '">' + file.text;
        f.setAttribute('sandbox', '');
        f.setAttribute('referrerpolicy', 'no-referrer');
        f.title = file.name;
        previewBlobUrl = URL.createObjectURL(new Blob([previewDocument], { type: 'text/html;charset=utf-8' }));
        f.src = previewBlobUrl;
        body.append(f);
      }
      body.scrollTop = 0;
      if (animate && !still() && body.animate) body.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
    };
    grab.append(el('i'));
    box.append(grab, head);
    if (rich) {
      const tabs = el('div', 'oxv-tabs'); tabs.setAttribute('role', 'tablist');
      const mk = (id, label) => { const b = el('button', 'oxv-tab', label); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.m = id; tabs.append(b); return b; };
      const bs = [mk('preview', t('پیش‌نمایش', 'Preview')), mk('code', t('کد', 'Code'))];
      const pick = id => { bs.forEach(b => b.setAttribute('aria-selected', String(b.dataset.m === id))); show(id, true); };
      bs.forEach(b => { b.onclick = () => pick(b.dataset.m); });
      box.append(tabs); bs.forEach(b => b.setAttribute('aria-selected', String(b.dataset.m === 'preview'))); show('preview');
    } else show('code');
    box.append(body, foot); root.append(scrim, box);
    root._box = box; root._scrim = scrim; root._dy = 0;
    root._revokePreview = revokePreviewBlob;

    bCopy.onclick = () => navigator.clipboard?.writeText(file.text).then(() => flash(bCopy, true)).catch(() => {});
    bDl.onclick = () => save(file, d);
    if (bShare) bShare.onclick = () => navigator.share({ files: [shareFile] }).catch(() => {});
    bClose.onclick = closeView;
    root.onclick = e => { if (e.target === root || e.target === scrim) closeView(); };
    root._key = e => { if (e.key === 'Escape') { e.stopPropagation(); closeView(); } };
    root._back = back; document.addEventListener('keydown', root._key, true);
    document.body.append(root); openView = root;
    bClose.focus({ preventScroll: true });
    dragToDismiss(root, box, scrim, [grab, head]);
    if (!still() && box.animate) {
      box.animate([{ transform: offscreen() }, { transform: 'none' }], { duration: wide() ? 380 : 440, easing: EASE_OUT });
      scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
      body.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: 140, easing: 'ease-out', fill: 'backwards' });
    }
  }

  function card(file) {
    const d = info(file), root = el('div', 'oxf');
    root.tabIndex = 0; root.setAttribute('role', 'button'); root.setAttribute('aria-label', file.name);
    const tx = el('div', 'oxf-tx'), meta = el('div', 'oxf-meta');
    meta.append(el('bdi', '', d.kind + ' · ' + d.ext.toUpperCase()), el('span', '', '·'), el('bdi', '', sizeText(d.blob.size)));
    tx.append(el('div', 'oxf-name', file.name), meta);
    const dl = iconBtn('oxf-dl', DL, t('ذخیره', 'Save'));
    dl.onclick = e => { e.stopPropagation(); save(file, d); };
    root.append(iconTile(d), tx, dl);
    const open = () => view(file, d, root);
    root.onclick = open;
    root.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === root) { e.preventDefault(); open(); } };
    return root;
  }

  function previousUserText(message) {
    let node = message.previousElementSibling;
    while (node) {
      if (node.matches?.('.obot-msg.me')) {
        return node.dataset.orbitRaw || node.dataset.src || node.textContent || '';
      }
      node = node.previousElementSibling;
    }
    return '';
  }

  function sweep() {
    log.querySelectorAll('.oxf-group').forEach(g => {
      if (!g._owner.isConnected) { g._owner._oxf = null; g.remove(); return; }
      const hidden = g._owner.classList.contains('obu-gone') || g._owner.classList.contains('ocx-leave');
      if (g.hidden !== hidden) g.hidden = hidden;
    });
    log.querySelectorAll('.obot-msg.bot').forEach(message => {
      /* One broken message must never stop the cards of the other messages. */
      try {
        const raw = message.dataset.orbitRaw || message.dataset.orbitxRenderedRaw || message.dataset.src || message.textContent || '';
        const files = parse(raw, wants(previousUserText(message)));
        const key = JSON.stringify(files);
        if (message._oxf?.isConnected && message._oxfKey === key) return;
        message._oxf?.remove(); message._oxf = null;
        if (!files.length) return;
        const group = el('div', 'oxf-group'); group.style.display = 'contents';
        group._owner = message;
        for (const file of files) {
          try { group.append(card(file)); } catch (err) { console.error('[OrbitFiles] card failed:', file.name, err); }
        }
        if (!group.childNodes.length) return;
        message._oxf = group; message._oxfKey = key; message.after(group);
      } catch (err) { console.error('[OrbitFiles] sweep failed:', err); }
    });
  }
  let queued = false;
  new MutationObserver(() => { if (!queued) { queued = true; setTimeout(() => { queued = false; sweep(); }, 120); } })
    .observe(log, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-src', 'data-orbit-raw', 'data-orbitx-rendered-raw'] });
  sweep();

  /* Tell the model how to send a file, only when the user asks for one. */
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const rawUrl = typeof input === 'string' ? input : input?.url || '';
    let pathname = rawUrl;
    try { pathname = new URL(rawUrl, document.baseURI).pathname; } catch (_) {}
    const method = String(init?.method || input?.method || 'GET').toUpperCase();
    if (method === 'POST' && /^\/api\/chat(?:\/|$)/.test(pathname) &&
        typeof init?.body === 'string' && init.body.length <= 24 * 1024 * 1024) {
      const message = findJSONStringField(init.body, 'message')?.value;
      if (typeof message === 'string' && message.length <= 6000 &&
          wants(message) && !message.includes('[ORBIT X file delivery:')) {
        const body = rewriteJSONStringField(init.body, 'message', value => value + RULE);
        if (body !== init.body) init = { ...init, body };
      }
    }
    return nativeFetch(input, init);
  };
  window.OrbitFiles = { parse, wants, close: closeView };
})();