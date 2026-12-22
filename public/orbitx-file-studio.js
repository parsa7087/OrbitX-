/* ORBIT X file studio v3 (rich previews: syntax colours, markdown, table, JSON tree, SVG zoom, HTML devices): files written by the AI become Claude-style file cards.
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
.oxv{--x-bg:var(--bg2,#0e1522);--x-panel:var(--panel,#111b2a);--x-line:var(--line,#2a3a50);--x-text:var(--text,#f5f8ff);--x-muted:var(--muted,#8fa1bb);--x-a:var(--a,#65eadb);
 --tk-k:#c4a1ff;--tk-s:#9fdc8a;--tk-c:#7f8fa6;--tk-n:#ffb27a;--tk-f:#7cc4ff;--tk-t:#5fe0cf;--tk-a:#f2cf7a;--tk-v:#8fd0ff;--tk-l:#ff9ec0;
 position:fixed;inset:0;z-index:2147483000;display:flex;justify-content:flex-end;align-items:flex-end;overscroll-behavior:contain}
.oxv[data-tone=light]{--tk-k:#7c3aed;--tk-s:#2e7d32;--tk-c:#6b7a90;--tk-n:#c2410c;--tk-f:#0b6bcb;--tk-t:#0f766e;--tk-a:#a16207;--tk-v:#0369a1;--tk-l:#be185d}
.oxv-scrim{position:absolute;inset:0;background:rgba(0,0,0,.5);will-change:opacity}
.oxv[data-closing]{pointer-events:none}
.oxv-box{position:relative;width:100%;height:min(88dvh,100%);max-height:100%;display:flex;flex-direction:column;background:var(--x-bg);color:var(--x-text);border:1px solid var(--x-line);
 border-radius:20px 20px 0 0;overflow:hidden;will-change:transform;box-shadow:0 -12px 40px rgba(0,0,0,.45)}
.oxv-grab{flex:none;display:flex;justify-content:center;padding:8px 0 2px;background:var(--x-panel);touch-action:none;cursor:grab}
.oxv-grab i{width:38px;height:4px;border-radius:99px;background:var(--x-muted);opacity:.45}
.oxv-head{touch-action:none}
.oxv-only-wide{display:none!important}
@media(min-width:900px){.oxv{align-items:stretch}.oxv-box{width:min(46vw,680px);height:100%;border-radius:0;border-width:0;border-inline-start-width:1px;transition:width .42s cubic-bezier(.32,.72,0,1)}
 .oxv[data-ex] .oxv-box{width:min(100vw,1180px)}
 html[dir=rtl] .oxv{justify-content:flex-start}.oxv-grab{display:none}.oxv-only-wide{display:inline-flex!important}}
.oxv-head{flex:none;display:flex;align-items:center;gap:6px;padding:10px 12px;background:var(--x-panel)}
.oxv-head .oxf-ic{width:36px;height:36px;border-radius:9px;margin-inline-end:4px}.oxv-head .oxf-ic svg{width:18px;height:18px}
.oxv-ttl{flex:1;min-width:0;display:flex;flex-direction:column}
.oxv-btn{flex:none;min-width:36px;height:36px;padding:0 10px;border-radius:10px;border:1px solid transparent;background:transparent;color:inherit;font:inherit;font-size:12px;font-weight:700;
 display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:background .18s,color .18s,transform .15s}
.oxv-btn:hover{background:color-mix(in srgb,var(--x-text) 10%,transparent)}
.oxv-btn:active{transform:scale(.92)}
.oxv-btn.ok{color:var(--x-a)}
.oxv-btn:focus-visible,.oxv-tool:focus-visible,.oxv-tab:focus-visible,.oxv-cb-c:focus-visible,.oxv-zoom button:focus-visible{outline:2px solid var(--x-a);outline-offset:1px}

/* tab / tool bar */
.oxv-bar{flex:none;display:flex;align-items:center;gap:10px;padding:0 12px;min-height:44px;min-width:0;border-bottom:1px solid var(--x-line);background:var(--x-panel);direction:ltr;overflow:hidden}
.oxv-tabs{position:relative;display:flex;align-self:stretch;flex:none}
.oxv-tab{position:relative;padding:0 14px;border:0;background:transparent;color:var(--x-muted);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;transition:color .2s;-webkit-tap-highlight-color:transparent}
.oxv-tab:hover{color:var(--x-text)}
.oxv-tab[aria-selected=true]{color:var(--x-text)}
.oxv-ind{position:absolute;left:0;bottom:0;height:2px;border-radius:2px;background:var(--x-a);transition:transform .34s cubic-bezier(.32,.72,0,1),width .34s cubic-bezier(.32,.72,0,1)}
.oxv-lang{flex:none;display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:700;color:var(--x-muted)}
.oxv-lang i{width:8px;height:8px;border-radius:50%;background:hsl(var(--h) 80% 62%);box-shadow:0 0 0 3px hsl(var(--h) 80% 62% / .18)}
.oxv-tools{margin-inline-start:auto;margin-left:auto;display:flex;align-items:center;gap:6px;min-width:0;padding:7px 0;overflow-x:auto;scrollbar-width:none}
.oxv-tools::-webkit-scrollbar{display:none}
.oxv-tool{flex:none;height:30px;min-width:30px;padding:0 9px;border-radius:9px;border:1px solid var(--x-line);background:transparent;color:var(--x-text);font:inherit;font-size:11.5px;font-weight:700;
 display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;transition:background .18s,border-color .18s,color .18s,transform .15s;-webkit-tap-highlight-color:transparent;touch-action:manipulation;white-space:nowrap}
.oxv-tool svg,.oxv-zoom svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.oxv-tool:hover{background:color-mix(in srgb,var(--x-text) 8%,transparent)}
.oxv-tool:active{transform:scale(.94)}
.oxv-tool[aria-pressed=true]{color:var(--x-a);border-color:color-mix(in srgb,var(--x-a) 55%,var(--x-line));background:color-mix(in srgb,var(--x-a) 12%,transparent)}
.oxv-seg{flex:none;display:inline-flex;gap:2px;padding:2px;border:1px solid var(--x-line);border-radius:11px}
.oxv-seg .oxv-tool{border-color:transparent;height:24px;min-width:28px;padding:0 6px;border-radius:8px}
.oxv-fw{position:relative;flex:none;display:inline-flex;align-items:center}
.oxv-fw svg{position:absolute;left:9px;width:14px;height:14px;stroke:var(--x-muted);fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
.oxv-find{height:30px;width:150px;max-width:34vw;box-sizing:border-box;padding:0 10px 0 30px;border-radius:9px;border:1px solid var(--x-line);background:transparent;color:var(--x-text);font:inherit;font-size:12px;transition:border-color .18s,width .25s}
.oxv-find:focus{outline:none;border-color:var(--x-a);width:190px}
.oxv-find::placeholder{color:var(--x-muted)}

.oxv-body{flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;position:relative}
.oxv-foot{flex:none;padding:6px 14px;font-size:11px;color:var(--x-muted);border-top:1px solid var(--x-line);background:var(--x-panel);display:flex;justify-content:space-between;gap:12px;direction:ltr;font-variant-numeric:tabular-nums}
.oxv-foot span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.oxv-foot span:last-child{unicode-bidi:plaintext}
.oxv-toast{position:absolute;left:50%;bottom:46px;transform:translateX(-50%);z-index:20;padding:8px 16px;border-radius:999px;background:var(--x-text);color:var(--x-bg);font-size:12px;font-weight:800;box-shadow:0 8px 28px rgba(0,0,0,.4);pointer-events:none;white-space:nowrap}
.oxv-note{margin:14px;padding:10px 14px;border-radius:12px;border:1px solid color-mix(in srgb,#ff6b6b 55%,var(--x-line));background:color-mix(in srgb,#ff6b6b 10%,transparent);font-size:12.5px;line-height:1.8;unicode-bidi:plaintext}
.oxv-empty{display:grid;place-items:center;min-height:50%;padding:40px;color:var(--x-muted);font-size:13px;text-align:center}

/* syntax tokens */
.tk-k{color:var(--tk-k)}.tk-s{color:var(--tk-s)}.tk-c{color:var(--tk-c);font-style:italic}.tk-n{color:var(--tk-n)}.tk-f{color:var(--tk-f)}
.tk-t{color:var(--tk-t)}.tk-a{color:var(--tk-a)}.tk-v{color:var(--tk-v)}.tk-l{color:var(--tk-l)}.tk-p{color:var(--x-muted)}

/* code */
.oxv-code{margin:0;padding:10px 0 28px;direction:ltr;text-align:left;font:12.5px/1.75 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;tab-size:2;min-width:max-content}
.oxv-code.wrap{min-width:0}
.oxv-code .l{display:flex;padding-right:16px}
.oxv-code .l>i{flex:none;position:sticky;left:0;z-index:1;width:48px;box-sizing:border-box;padding-right:14px;margin-right:2px;text-align:right;font-style:normal;color:color-mix(in srgb,var(--x-muted) 65%,transparent);
 background:var(--x-bg);user-select:none;-webkit-user-select:none;cursor:pointer;transition:color .15s}
.oxv-code .l:hover>i{color:var(--x-text)}
.oxv-code .l>span{white-space:pre}
.oxv-code.wrap .l>span{white-space:pre-wrap;overflow-wrap:anywhere;min-width:0}
.oxv-code .l.sel{background:color-mix(in srgb,var(--x-a) 11%,transparent)}
.oxv-code .l.sel>i{color:var(--x-a);background:color-mix(in srgb,var(--x-a) 11%,var(--x-bg))}

/* document (markdown / text) */
.oxv-md,.oxv-txt{max-width:760px;margin:0 auto;padding:24px 22px 64px;font-size:14.5px;line-height:1.9;overflow-wrap:anywhere}
.oxv-md>:first-child{margin-top:0}
.oxv-md h1,.oxv-md h2,.oxv-md h3,.oxv-md h4,.oxv-md h5,.oxv-md h6{margin:1.6em 0 .55em;line-height:1.5;font-weight:800;letter-spacing:-.005em}
.oxv-md h1{font-size:1.75em;padding-bottom:.35em;border-bottom:1px solid var(--x-line)}.oxv-md h2{font-size:1.4em}.oxv-md h3{font-size:1.2em}.oxv-md h4{font-size:1.06em}
.oxv-md h5,.oxv-md h6{font-size:.95em;color:var(--x-muted)}
.oxv-md p{margin:.75em 0}
.oxv-md ul,.oxv-md ol{margin:.6em 0;padding-inline-start:1.7em}.oxv-md li{margin:.28em 0}.oxv-md li>ul,.oxv-md li>ol{margin:.2em 0}
.oxv-md li::marker{color:var(--x-muted)}
.oxv-md li.task{list-style:none;display:flex;gap:9px;align-items:flex-start;margin-inline-start:-1.7em}
.oxv-md .cb{flex:none;width:17px;height:17px;margin-top:.5em;border-radius:5px;border:1.6px solid var(--x-muted);display:grid;place-items:center;box-sizing:border-box}
.oxv-md .cb.on{background:var(--x-a);border-color:var(--x-a);color:#04201c}
.oxv-md .cb svg{width:12px;height:12px;stroke:currentColor;fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
.oxv-md .tt{min-width:0;flex:1}.oxv-md .tt.done{color:var(--x-muted);text-decoration:line-through}
.oxv-md :not(pre)>code{direction:ltr;unicode-bidi:isolate;padding:.12em .42em;border-radius:6px;background:color-mix(in srgb,var(--x-text) 10%,transparent);font:.86em ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.oxv-md blockquote{margin:1em 0;padding:.15em 1.1em;border-inline-start:3px solid var(--x-a);color:var(--x-muted);background:color-mix(in srgb,var(--x-a) 6%,transparent);border-start-end-radius:10px;border-end-end-radius:10px}
.oxv-md blockquote>:first-child{margin-top:.5em}.oxv-md blockquote>:last-child{margin-bottom:.5em}
.oxv-md hr{border:0;border-top:1px solid var(--x-line);margin:1.6em 0}
.oxv-md a{color:var(--x-a);text-underline-offset:3px;text-decoration-thickness:1px}
.oxv-md .im{color:var(--x-muted);font-style:italic}
.oxv-md del{opacity:.7}
.oxv-md-tw{overflow-x:auto;margin:1.1em 0;border:1px solid var(--x-line);border-radius:12px}
.oxv-md-tw table{border-collapse:collapse;width:100%;font-size:.92em;line-height:1.7}
.oxv-md-tw th,.oxv-md-tw td{padding:.55em .9em;text-align:start;border-top:1px solid var(--x-line);vertical-align:top}
.oxv-md-tw thead th{border-top:0;background:var(--x-panel);font-weight:800;white-space:nowrap}
.oxv-md-tw tbody tr:nth-child(even) td{background:color-mix(in srgb,var(--x-text) 3%,transparent)}
.oxv-cb{margin:1.1em 0;border:1px solid var(--x-line);border-radius:12px;overflow:hidden;background:color-mix(in srgb,var(--x-text) 5%,var(--x-bg));direction:ltr;text-align:left}
.oxv-cb-h{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:5px 8px 5px 14px;font:700 11px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--x-muted);border-bottom:1px solid var(--x-line);background:color-mix(in srgb,var(--x-text) 4%,transparent)}
.oxv-cb-c{border:0;border-radius:7px;padding:4px 9px;background:transparent;color:inherit;font:inherit;cursor:pointer;transition:background .15s,color .15s}
.oxv-cb-c:hover{background:color-mix(in srgb,var(--x-text) 12%,transparent);color:var(--x-text)}
.oxv-cb pre{margin:0;padding:12px 14px;overflow:auto;font:12.5px/1.7 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;tab-size:2}
.oxv-txt p{margin:0 0 1em;white-space:pre-wrap}

/* table (csv) */
.oxv-tbl{direction:ltr;min-height:100%}
.oxv-tbl table{border-collapse:separate;border-spacing:0;font-size:12.5px;min-width:100%}
.oxv-tbl th,.oxv-tbl td{padding:7px 13px;border-bottom:1px solid var(--x-line);border-right:1px solid color-mix(in srgb,var(--x-line) 55%,transparent);max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:start;line-height:1.5}
.oxv-tbl th{position:sticky;top:0;z-index:3;background:var(--x-panel);font-weight:800;cursor:pointer;user-select:none;-webkit-user-select:none;transition:color .15s}
.oxv-tbl th:hover{color:var(--x-a)}
.oxv-tbl th .sa{display:inline-block;margin-inline-start:6px;font-size:9px;color:var(--x-a)}
.oxv-tbl .num{text-align:right;font-variant-numeric:tabular-nums}
.oxv-tbl .rn{position:sticky;left:0;z-index:2;width:1%;min-width:46px;background:var(--x-panel);color:var(--x-muted);text-align:right;font-variant-numeric:tabular-nums;cursor:default;font-weight:600}
.oxv-tbl th.rn{z-index:4}
.oxv-tbl tbody tr:nth-child(even) td:not(.rn){background:color-mix(in srgb,var(--x-text) 3.5%,transparent)}
.oxv-tbl tbody tr:hover td:not(.rn){background:color-mix(in srgb,var(--x-a) 9%,transparent)}

/* json tree */
.oxv-tree{padding:12px 10px 48px 10px;direction:ltr;text-align:left;font:12.5px/1.8 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.oxv-tree .th{display:flex;align-items:flex-start;min-height:22px;padding-right:8px;border-radius:6px;cursor:default}
.oxv-tree .tr[data-br] >.th{cursor:pointer}
.oxv-tree .th:hover{background:color-mix(in srgb,var(--x-text) 6%,transparent)}
.oxv-tree .tc,.oxv-tree .tsp{flex:none;width:20px;height:22px}
.oxv-tree .tc{border:0;background:transparent;color:var(--x-muted);display:grid;place-items:center;cursor:pointer;padding:0}
.oxv-tree .tc svg{width:12px;height:12px;stroke:currentColor;fill:none;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;transition:transform .2s cubic-bezier(.32,.72,0,1)}
.oxv-tree .tr[data-open="1"]>.th .tc svg{transform:rotate(90deg)}
.oxv-tree .tk{margin-left:9px;padding-left:12px;border-left:1px solid color-mix(in srgb,var(--x-line) 85%,transparent)}
.oxv-tree .tkey{color:var(--tk-v);cursor:pointer;margin-right:6px}.oxv-tree .tkey:hover{text-decoration:underline}
.oxv-tree .tkey.ix{color:var(--x-muted)}
.oxv-tree .tv-s{color:var(--tk-s);overflow-wrap:anywhere;white-space:pre-wrap}.oxv-tree .tv-n{color:var(--tk-n)}.oxv-tree .tv-b{color:var(--tk-l)}.oxv-tree .tv-z{color:var(--x-muted);font-style:italic}
.oxv-tree .ts,.oxv-tree .te,.oxv-tree .tb,.oxv-tree .tcl{color:var(--x-muted)}
.oxv-tree .ts{margin:0 6px;font-size:11px}
.oxv-tree .tr[data-open="1"]>.th .ts,.oxv-tree .tr[data-open="1"]>.th .te{display:none}
.oxv-tree .tr:not([data-open="1"])>.tk,.oxv-tree .tr:not([data-open="1"])>.tcl{display:none}
.oxv-tree .tcl{padding-left:20px}

/* subtitles */
.oxv-subs{max-width:760px;margin:0 auto;padding:16px 14px 48px;display:flex;flex-direction:column;gap:8px}
.oxv-cue{display:flex;gap:12px;padding:10px 14px;border:1px solid var(--x-line);border-radius:12px;background:color-mix(in srgb,var(--x-text) 3%,transparent)}
.oxv-cue .no{flex:none;min-width:26px;color:var(--x-muted);font:600 11px/2.2 ui-monospace,Menlo,Consolas,monospace;text-align:right;direction:ltr}
.oxv-cue .tm{font:700 11px ui-monospace,Menlo,Consolas,monospace;color:var(--x-a);direction:ltr;unicode-bidi:isolate;margin-bottom:2px}
.oxv-cue .tx{font-size:13.5px;line-height:1.85;white-space:pre-line;unicode-bidi:plaintext}
.oxv-cue>div{min-width:0;flex:1}

/* svg viewer */
.oxv-sv{position:absolute;inset:0;overflow:hidden;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}
.oxv-sv[data-bg=checker]{background:repeating-conic-gradient(rgba(127,127,127,.22) 0 25%,transparent 0 50%) 0 0/20px 20px}
.oxv-sv[data-bg=light]{background:#fff}.oxv-sv[data-bg=dark]{background:#0a0e15}
.oxv-sv.drag{cursor:grabbing}
.oxv-sv-in{position:absolute;left:0;top:0;width:100%;height:100%;transform-origin:0 0;will-change:transform;padding:24px;box-sizing:border-box}
.oxv-sv-in img{display:block;width:100%;height:100%;object-fit:contain;pointer-events:none;-webkit-user-drag:none}
.oxv-zoom{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;align-items:center;gap:2px;padding:4px;border-radius:13px;background:color-mix(in srgb,var(--x-panel) 88%,transparent);
 -webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);border:1px solid var(--x-line);box-shadow:0 8px 28px rgba(0,0,0,.35);cursor:default}
.oxv-zoom button{width:32px;height:32px;border:0;border-radius:9px;background:transparent;color:var(--x-text);display:grid;place-items:center;cursor:pointer;padding:0;transition:background .15s}
.oxv-zoom button:hover{background:color-mix(in srgb,var(--x-text) 12%,transparent)}
.oxv-zoom output{min-width:52px;text-align:center;font:800 11.5px ui-monospace,Menlo,Consolas,monospace;color:var(--x-text)}

/* html preview */
.oxv-stage{position:absolute;inset:0;display:flex;justify-content:center;align-items:stretch;overflow:auto;transition:background .3s}
.oxv-stage:not([data-dev=full]){align-items:center;padding:18px;box-sizing:border-box;background:radial-gradient(color-mix(in srgb,var(--x-text) 16%,transparent) 1px,transparent 1.4px) 0 0/16px 16px}
.oxv-dev{position:relative;width:100%;height:100%;background:#fff;overflow:hidden;flex:none;transition:width .4s cubic-bezier(.32,.72,0,1),height .4s cubic-bezier(.32,.72,0,1),border-radius .4s,box-shadow .4s}
.oxv-stage[data-dev=phone] .oxv-dev{width:390px;height:min(100%,844px);border-radius:30px;box-shadow:0 0 0 8px color-mix(in srgb,var(--x-text) 16%,var(--x-bg)),0 22px 60px rgba(0,0,0,.4)}
.oxv-stage[data-dev=tablet] .oxv-dev{width:768px;height:min(100%,1024px);border-radius:20px;box-shadow:0 0 0 7px color-mix(in srgb,var(--x-text) 16%,var(--x-bg)),0 22px 60px rgba(0,0,0,.4)}
.oxv-stage[data-dev] .oxv-dev{max-width:100%}
.oxv-frame{display:block;width:100%;height:100%;border:0;background:#fff}
.oxv-load{position:absolute;inset:0;pointer-events:none;background:linear-gradient(100deg,transparent 30%,rgba(127,127,127,.22) 50%,transparent 70%) 0 0/250% 100%,var(--x-bg);animation:oxvsh 1.2s linear infinite;transition:opacity .3s}
@keyframes oxvsh{from{background-position:150% 0}to{background-position:-100% 0}}
@media(prefers-reduced-motion:reduce){.oxf,.oxv-ind,.oxv-box,.oxv-dev,.oxv-tree .tc svg{transition:none!important}.oxv-load{animation:none}}
html.orbitx-reduce-motion .oxv-ind,html.orbitx-reduce-motion .oxv-box,html.orbitx-reduce-motion .oxv-dev,html.orbitx-reduce-motion .oxv-tree .tc svg{transition:none!important}
html.orbitx-reduce-motion .oxv-load{animation:none}
`;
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
  /* Single-path 24px line icons. icon() assigns these to a path's "d" attribute, so they must be plain path data. */
  const P = {
    dl: 'M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19.5h14',
    cp: 'M10.5 8.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM5.5 15.5v-9a2 2 0 0 1 2-2h9',
    ok: 'm5 12.5 4.5 4.5L19 7.5',
    sh: 'M12 15V4m0 0L8 8m4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5',
    x: 'M6 6l12 12M18 6 6 18',
    wrap: 'M4 6h16M4 12h12.5a3 3 0 0 1 0 6H12m0 0 2.2-2.2M12 18l2.2 2.2M4 18h4',
    phone: 'M8.5 3h7A1.5 1.5 0 0 1 17 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19.5v-15A1.5 1.5 0 0 1 8.5 3zM11 18h2',
    tablet: 'M6.5 3h11A1.5 1.5 0 0 1 19 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3zM11 18h2',
    desktop: 'M4.5 5h15A1.5 1.5 0 0 1 21 6.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15.5v-9A1.5 1.5 0 0 1 4.5 5zM8.5 20.5h7M12 17v3.5',
    reload: 'M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5',
    play: 'M8 5.5v13l10.5-6.5z',
    search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.8-4.8',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    chev: 'm9 6 6 6-6 6',
    exp: 'M14.5 4H20v5.5M9.5 20H4v-5.5M20 4l-6.5 6.5M4 20l6.5-6.5',
    col: 'M20 9.5h-5.5V4M4 14.5h5.5V20M14.5 9.5 21 3M9.5 14.5 3 21',
    expAll: 'M7 9.5 12 4.5l5 5M7 14.5l5 5 5-5',
    colAll: 'M7 4.5l5 5 5-5M7 19.5l5-5 5 5',
    bg: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18'
  };
  const DL = P.dl, CP = P.cp, OK = P.ok, SH = P.sh, X = P.x;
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
  /* Small pill button for the tool row; optional visible text label. */
  const toolBtn = (path, label, text) => {
    const b = el('button', 'oxv-tool'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label);
    b.append(icon(path)); if (text) b.append(el('span', '', text));
    return b;
  };

  const sizeText = n => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
  const LANG_NAME = {
    js: 'JavaScript', mjs: 'JavaScript', ts: 'TypeScript', py: 'Python', css: 'CSS', sql: 'SQL', json: 'JSON', html: 'HTML', xml: 'XML',
    svg: 'SVG', yaml: 'YAML', yml: 'YAML', md: 'Markdown', csv: 'CSV', tex: 'LaTeX', srt: 'SubRip'
  };
  const langName = ext => LANG_NAME[ext] || t('متن ساده', 'Plain text');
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

  /* Clipboard with a textarea fallback for webviews that block the async API. */
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) {}
    try {
      const ta = el('textarea'); ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
      document.body.append(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return !!ok;
    } catch (_) { return false; }
  }
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  /* Light or dark: decides which syntax palette the viewer uses. */
  function toneOf(node) {
    const raw = getComputedStyle(node).backgroundColor || '', nums = raw.match(/-?[\d.]+/g);
    if (!nums || nums.length < 3 || (nums.length > 3 && Number(nums[3]) === 0)) return 'dark';
    const k = /^color\(/.test(raw) ? 255 : 1;
    const [r, g, b] = nums.slice(0, 3).map(n => Number(n) * k);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.6 ? 'light' : 'dark';
  }

  /* Parse and validate absolute HTTP(S) links before assigning an href. */
  function safeHttpHref(value) {
    try {
      const url = new URL(String(value));
      if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) return null;
      return url.href;
    } catch (_) { return null; }
  }

  /* ───────── syntax highlighting: a small dependency-free tokenizer ───────── */
  const RX = {
    cBlock: /\/\*[\s\S]*?(?:\*\/|$)/.source,
    cLine: /\/\/[^\n]*/.source,
    hash: /#[^\n]*/.source,
    dq: /"(?:\\[\s\S]|[^"\\\n])*(?:"|(?=\n)|$)/.source,
    sq: /'(?:\\[\s\S]|[^'\\\n])*(?:'|(?=\n)|$)/.source,
    tpl: /`(?:\\[\s\S]|[^`\\])*(?:`|$)/.source,
    num: /\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?n?)\b/.source,
    call: /[A-Za-z_$][\w$]*(?=\s*\()/.source,
    cap: /\b[A-Z][\w$]*\b/.source
  };
  const words = s => '\\b(?:' + s.trim().split(/\s+/).join('|') + ')\\b';
  const JS_KW = 'break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new of return static switch throw try typeof var void while with yield async await from as';
  const TS_KW = JS_KW + ' interface type enum implements readonly private public protected abstract namespace declare keyof infer is satisfies override';
  const PY_KW = 'and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case';
  const SQL_KW = 'select from where and or not in is null as join left right inner outer full cross on group by order having limit offset insert into values update set delete create table alter drop index view primary key foreign references unique default check constraint distinct union all case when then else end exists between like ilike asc desc with returning begin commit rollback if cascade add column';
  const PY_PFX = '(?:[rRbBfFuU]{1,2})?';
  const jsRules = kw => [
    ['c', RX.cBlock + '|' + RX.cLine], ['s', RX.tpl + '|' + RX.dq + '|' + RX.sq], ['n', RX.num], ['k', words(kw)],
    ['l', words('true false null undefined NaN Infinity this super')], ['f', RX.call], ['t', RX.cap]
  ];
  const LANGS = {
    js: jsRules(JS_KW),
    ts: jsRules(TS_KW),
    py: [
      ['c', RX.hash],
      ['s', PY_PFX + '(?:"""[\\s\\S]*?(?:"""|$)|\'\'\'[\\s\\S]*?(?:\'\'\'|$))|' + PY_PFX + '(?:' + RX.dq + '|' + RX.sq + ')'],
      ['a', /@[A-Za-z_][\w.]*/.source], ['n', RX.num], ['k', words(PY_KW)], ['l', words('True False None self cls')], ['f', RX.call], ['t', RX.cap]
    ],
    css: [
      ['c', RX.cBlock], ['s', RX.dq + '|' + RX.sq], ['k', /@[\w-]+/.source],
      ['v', /[a-zA-Z-][\w-]*(?=\s*:\s*[^;{}\n]*(?:[;}]|$))/.source],
      ['n', /#[\da-fA-F]{3,8}\b|\b(?:\d*\.)?\d+(?:%|[a-zA-Z]+)?/.source],
      ['f', /[\w-]+(?=\()/.source], ['t', /[.#][\w-]+/.source], ['a', /::?[\w-]+/.source]
    ],
    sql: [
      ['c', /--[^\n]*/.source + '|' + RX.cBlock], ['s', /'(?:''|[^'])*(?:'|$)/.source], ['v', /"[^"\n]*"|`[^`\n]*`/.source],
      ['n', RX.num], ['k', words(SQL_KW)], ['l', words('true false null')], ['f', /[A-Za-z_]\w*(?=\s*\()/.source]
    ],
    json: [
      ['v', /"(?:\\.|[^"\\\n])*"(?=\s*:)/.source], ['s', RX.dq], ['n', /-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/.source], ['l', /\b(?:true|false|null)\b/.source]
    ],
    yaml: [
      ['c', RX.hash], ['s', RX.dq + '|' + RX.sq], ['v', /[A-Za-z_][\w.\-]*(?=:(?:\s|$))/.source], ['n', RX.num],
      ['l', /\b(?:true|false|null|yes|no|on|off)\b/.source], ['t', /[&*][\w-]+/.source]
    ],
    md: [
      ['s', /^(?:```|~~~)[\s\S]*?(?:^(?:```|~~~)|(?![\s\S]))/.source], ['k', /^#{1,6}[ \t].*$/.source], ['c', /^>.*$/.source],
      ['s', /`[^`\n]+`/.source], ['a', /!?\[[^\]\n]*\]\([^)\n]*\)/.source], ['f', /\*\*[^*\n]+\*\*|__[^_\n]+__/.source], ['n', /^[ \t]*(?:[-*+]|\d+[.)])[ \t]/.source]
    ],
    tex: [
      ['c', /%[^\n]*/.source], ['s', /\$\$[\s\S]*?\$\$|\$[^$\n]*\$/.source], ['k', /\\[A-Za-z@]+\*?/.source], ['t', /[{}]/.source]
    ],
    srt: [
      ['n', /\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}/.source], ['k', /-->/.source]
    ]
  };
  const LANG_ALIAS = { mjs: 'js', yml: 'yaml', xml: 'html', svg: 'html' };
  const compiled = {};
  const compile = lang => {
    if (compiled[lang] !== undefined) return compiled[lang];
    const rules = LANGS[lang];
    return (compiled[lang] = rules ? { re: new RegExp(rules.map(r => '(' + r[1] + ')').join('|'), lang === 'sql' ? 'gmi' : 'gm'), cls: rules.map(r => r[0]) } : null);
  };
  const M_TAG = /<\/?[A-Za-z][\w:.-]*/y, M_WS = /\s+/y, M_NAME = /[^\s=>\/"']+/y, M_Q = /"[^"]*"?|'[^']*'?/y, M_UNQ = /[^\s>"']+/y;
  const at = (re, s, i) => { re.lastIndex = i; return re.exec(s); };
  /* HTML / XML / SVG: a tiny state machine so attributes only colour inside tags, with JS and CSS inside script and style. */
  function markupTokens(src) {
    const out = [], n = src.length, low = src.toLowerCase();
    const put = (cls, s) => { if (s) out.push([cls, s]); };
    const text = s => { s.split(/(&#?\w+;)/).forEach((p, k) => put(k % 2 ? 'n' : '', p)); };
    let i = 0;
    while (i < n) {
      const lt = src.indexOf('<', i);
      if (lt < 0) { text(src.slice(i)); break; }
      if (lt > i) text(src.slice(i, lt));
      i = lt;
      if (src.startsWith('<!--', i)) { let e = src.indexOf('-->', i + 4); e = e < 0 ? n : e + 3; put('c', src.slice(i, e)); i = e; continue; }
      const nx = src[i + 1];
      if (nx === '!' || nx === '?') { let e = src.indexOf('>', i); e = e < 0 ? n : e + 1; put('k', src.slice(i, e)); i = e; continue; }
      const m = at(M_TAG, src, i);
      if (!m) { put('', '<'); i++; continue; }
      put('t', m[0]); i += m[0].length;
      const closing = m[0][1] === '/', name = m[0].replace(/^<\/?/, '').toLowerCase();
      let selfClosed = false;
      while (i < n) {
        const ch = src[i];
        if (ch === '>') { put('t', '>'); i++; break; }
        if (ch === '/' && src[i + 1] === '>') { put('t', '/>'); i += 2; selfClosed = true; break; }
        let w;
        if ((w = at(M_WS, src, i))) { put('', w[0]); i += w[0].length; }
        else if (ch === '=') {
          put('p', '='); i++;
          const v = at(M_Q, src, i) || at(M_UNQ, src, i);
          if (v) { put('s', v[0]); i += v[0].length; }
        } else if ((w = at(M_NAME, src, i))) { put('a', w[0]); i += w[0].length; }
        else { put('', ch); i++; }
      }
      if (!closing && !selfClosed && (name === 'script' || name === 'style')) {
        let e = low.indexOf('</' + name, i); if (e < 0) e = n;
        for (const tok of tokenize(src.slice(i, e), name === 'script' ? 'js' : 'css')) out.push(tok);
        i = e;
      }
    }
    return out;
  }
  function tokenize(text, ext) {
    const lang = LANG_ALIAS[ext] || ext;
    if (lang === 'html') return markupTokens(text);
    const c = compile(lang);
    if (!c) return [['', text]];
    const out = []; let last = 0, m;
    c.re.lastIndex = 0;
    while ((m = c.re.exec(text))) {
      if (!m[0]) { c.re.lastIndex++; continue; }
      if (m.index > last) out.push(['', text.slice(last, m.index)]);
      let g = 1; while (g < m.length && m[g] === undefined) g++;
      out.push([c.cls[g - 1], m[0]]);
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push(['', text.slice(last)]);
    return out;
  }
  function toLines(tokens) {
    const lines = [[]];
    for (const [cls, txt] of tokens) {
      txt.split('\n').forEach((part, k) => { if (k) lines.push([]); if (part) lines[lines.length - 1].push([cls, part]); });
    }
    return lines;
  }
  function appendTokens(parent, tokens) {
    for (const [cls, txt] of tokens) {
      if (cls) parent.append(el('span', 'tk-' + cls, txt)); else parent.append(txt);
    }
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

  /* ───────── markdown: every piece of text goes through textContent / text nodes, never innerHTML ───────── */
  const MD_INLINE = /(`+)([\s\S]*?[^`])\1(?!`)|(!?)\[([^\]\n]+)\]\(\s*([^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)|\*\*(?=\S)([\s\S]+?\S)\*\*|~~(?=\S)([\s\S]+?\S)~~|\*(?=[^\s*])([^*\n]*[^\s*])\*|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])|\\([\\`*_{}\[\]()#+\-.!|~>])|(?: {2,}|\\)\n/;
  function inline(parent, s) {
    const re = new RegExp(MD_INLINE.source, 'g');
    let last = 0, m;
    while ((m = re.exec(s))) {
      if (m.index > last) parent.append(s.slice(last, m.index));
      if (m[1]) {
        let c = m[2]; if (/^ .* $/.test(c) && c.trim()) c = c.slice(1, -1);
        parent.append(el('code', '', c));
      } else if (m[4] !== undefined) {
        const href = safeHttpHref(m[5]);
        if (m[3] === '!') parent.append(el('span', 'im', m[4] || m[5]));
        else if (href) {
          const a = el('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.referrerPolicy = 'no-referrer';
          inline(a, m[4]); parent.append(a);
        } else inline(parent, m[4]);
      } else if (m[6] !== undefined) { const n = el('strong'); inline(n, m[6]); parent.append(n); }
      else if (m[7] !== undefined) { const n = el('del'); inline(n, m[7]); parent.append(n); }
      else if (m[8] !== undefined) { const n = el('em'); inline(n, m[8]); parent.append(n); }
      else if (m[9]) {
        const href = safeHttpHref(m[9]);
        if (href) { const a = el('a', '', m[9]); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.referrerPolicy = 'no-referrer'; parent.append(a); }
        else parent.append(m[9]);
      } else if (m[10]) parent.append(m[10]);
      else parent.append(el('br'));
      last = m.index + m[0].length;
    }
    if (last < s.length) parent.append(s.slice(last));
  }

  const MD_FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)[^`]*$/;
  const MD_H = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
  const MD_HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
  const MD_BQ = /^ {0,3}>[ \t]?(.*)$/;
  const MD_LI = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
  const MD_SEP = /^[ \t]*\|?[ \t]*:?-{1,}:?[ \t]*(?:\|[ \t]*:?-{1,}:?[ \t]*)*\|?[ \t]*$/;
  /* Direction from the first strong letter. dir="auto" skips children that carry their own dir, so containers need this. */
  const dirOf = txt => { const m = /[A-Za-z\u0590-\u08ff]/.exec(String(txt)); return m ? (m[0] >= '\u0590' ? 'rtl' : 'ltr') : ''; };
  const indentOf = l => { let n = 0; for (const c of l) { if (c === ' ') n++; else if (c === '\t') n += 4; else break; } return n; };
  const dedent = (l, n) => { let k = 0, i = 0; while (i < l.length && k < n) { if (l[i] === ' ') k++; else if (l[i] === '\t') k += 4; else break; i++; } return l.slice(i); };
  const tableCells = row => {
    let s = row.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
    const cells = []; let cur = '';
    for (let k = 0; k < s.length; k++) {
      const c = s[k];
      if (c === '\\' && s[k + 1] === '|') { cur += '|'; k++; }
      else if (c === '|') { cells.push(cur.trim()); cur = ''; }
      else cur += c;
    }
    cells.push(cur.trim());
    return cells;
  };
  const startsTable = (l, nx) => l.includes('|') && nx !== undefined && nx.includes('|') && nx.includes('-') && MD_SEP.test(nx);
  const startsBlock = (l, nx) => {
    if (MD_FENCE.test(l) || MD_H.test(l) || MD_HR.test(l) || MD_BQ.test(l) || startsTable(l, nx)) return true;
    const li = MD_LI.exec(l);
    return !!li && (!/\d/.test(li[2]) || /^1[.)]$/.test(li[2]));
  };

  function mdCode(code, lang) {
    const wrap = el('div', 'oxv-cb'), head = el('div', 'oxv-cb-h'), pre = el('pre'), codeEl = el('code');
    const key = String(lang || '').toLowerCase();
    const ext = LANG_EXT[key] || (Object.hasOwn(EXT, key) ? key : '');
    const btn = el('button', 'oxv-cb-c', t('کپی', 'Copy')); btn.type = 'button';
    btn.onclick = () => copy(code).then(ok => {
      btn.textContent = ok ? t('کپی شد', 'Copied') : t('ناموفق', 'Failed');
      setTimeout(() => { btn.textContent = t('کپی', 'Copy'); }, 1400);
    });
    head.append(el('span', '', lang || 'text'), btn);
    if (code.length < 200000) appendTokens(codeEl, tokenize(code, ext)); else codeEl.textContent = code;
    pre.append(codeEl); wrap.append(head, pre);
    return wrap;
  }

  function mdBlocks(lines, out) {
    const blank = s => !s.trim();
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (blank(line)) { i++; continue; }
      let m;

      if ((m = MD_FENCE.exec(line))) {
        const fence = m[1], body = []; i++;
        while (i < lines.length) {
          const c = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(lines[i]);
          if (c && c[1][0] === fence[0] && c[1].length >= fence.length) { i++; break; }
          body.push(lines[i]); i++;
        }
        out.append(mdCode(body.join('\n'), m[2]));
        continue;
      }
      if ((m = MD_H.exec(line))) {
        const h = el('h' + m[1].length); h.dir = 'auto'; inline(h, m[2]); out.append(h); i++; continue;
      }
      if (MD_HR.test(line)) { out.append(el('hr')); i++; continue; }

      if (MD_BQ.test(line)) {
        const inner = [];
        while (i < lines.length) {
          const q = MD_BQ.exec(lines[i]);
          if (q) { inner.push(q[1]); i++; }
          else if (!blank(lines[i]) && !startsBlock(lines[i], lines[i + 1])) { inner.push(lines[i]); i++; }
          else break;
        }
        const bq = el('blockquote'); { const d0 = dirOf(inner.join(' ')); if (d0) bq.dir = d0; } mdBlocks(inner, bq); out.append(bq);
        continue;
      }

      if (startsTable(line, lines[i + 1])) {
        const head = tableCells(line), aligns = tableCells(lines[i + 1]).map(c => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : /^:-/.test(c) ? 'left' : ''));
        i += 2;
        const wrap = el('div', 'oxv-md-tw'), tb = el('table'), thead = el('thead'), tbody = el('tbody'), hr = el('tr');
        head.forEach((c, k) => { const th = el('th'); th.dir = 'auto'; if (aligns[k]) th.style.textAlign = aligns[k]; inline(th, c); hr.append(th); });
        thead.append(hr);
        while (i < lines.length && !blank(lines[i]) && lines[i].includes('|')) {
          const cells = tableCells(lines[i]), tr = el('tr');
          head.forEach((_, k) => { const td = el('td'); td.dir = 'auto'; if (aligns[k]) td.style.textAlign = aligns[k]; inline(td, cells[k] || ''); tr.append(td); });
          tbody.append(tr); i++;
        }
        { const d0 = dirOf(head.join(' ')); if (d0) tb.dir = d0; } tb.append(thead, tbody); wrap.append(tb); out.append(wrap);
        continue;
      }

      if ((m = MD_LI.exec(line))) {
        const baseIndent = indentOf(m[1]), ordered = /\d/.test(m[2]);
        const list = el(ordered ? 'ol' : 'ul');
        if (ordered && parseInt(m[2], 10) !== 1) list.start = parseInt(m[2], 10);
        const items = []; let cur = null;
        while (i < lines.length) {
          const l = lines[i];
          if (blank(l)) {
            let j = i + 1; while (j < lines.length && blank(lines[j])) j++;
            if (j < lines.length && cur && (indentOf(lines[j]) > baseIndent || (MD_LI.test(lines[j]) && indentOf(MD_LI.exec(lines[j])[1]) === baseIndent && /\d/.test(MD_LI.exec(lines[j])[2]) === ordered))) { cur.lines.push(''); i++; continue; }
            break;
          }
          const lm = MD_LI.exec(l);
          if (lm && indentOf(lm[1]) <= baseIndent) {
            if (indentOf(lm[1]) < baseIndent || /\d/.test(lm[2]) !== ordered) break;
            cur = { first: lm[3], lines: [], width: indentOf(lm[1]) + lm[2].length + 1 };
            items.push(cur); i++; continue;
          }
          if (!cur) break;
          const ind = indentOf(l);
          if (ind > baseIndent) { cur.lines.push(dedent(l, Math.min(ind, cur.width))); i++; continue; }
          if (cur.lines.length === 0 || cur.lines[cur.lines.length - 1] !== '') {
            if (!startsBlock(l, lines[i + 1])) { cur.lines.push(l.trim()); i++; continue; }
          }
          break;
        }
        { const d0 = dirOf(items.map(x => x.first.replace(/^\[[ xX]\][ \t]+/, '')).join(' ')); if (d0) list.dir = d0; }
        for (const item of items) {
          const li = el('li'), tmp = el('div');
          let first = item.first, task = null;
          const tm = /^\[( |x|X)\][ \t]+/.exec(first);
          if (tm) { task = tm[1] !== ' '; first = first.slice(tm[0].length); }
          mdBlocks([first, ...item.lines], tmp);
          let host = li;
          if (task !== null) {
            li.className = 'task';
            const box = el('span', 'cb' + (task ? ' on' : '')); if (task) box.append(icon(OK));
            box.setAttribute('role', 'checkbox'); box.setAttribute('aria-checked', String(task));
            host = el('div', 'tt' + (task ? ' done' : '')); li.append(box, host);
          }
          const lead = tmp.firstElementChild;
          if (lead && lead.tagName === 'P') { lead.remove(); host.append(...lead.childNodes); }
          host.append(...tmp.childNodes);
          list.append(li);
        }
        out.append(list);
        continue;
      }

      const buf = [line.trim()]; i++;
      while (i < lines.length && !blank(lines[i]) && !startsBlock(lines[i], lines[i + 1])) { buf.push(lines[i].trim()); i++; }
      const p = el('p'); p.dir = 'auto'; inline(p, buf.join('\n')); out.append(p);
    }
  }
  function mdParse(src) {
    const root = el('div', 'oxv-md');
    mdBlocks(String(src).replace(/\r\n?/g, '\n').split('\n'), root);
    return root;
  }

  /* ───────── previews ─────────
   * Every renderer gets (file, ctx) and returns { node, tools?, dispose?, onShown?, meta? }.
   * ctx: { state, toast, setMeta, root, box } */

  /* Code view: syntax colours, line numbers, tap a number to mark a line, optional soft wrap, chunked rendering. */
  function codeNode(text, ext, owner, wrap) {
    const box = el('div', 'oxv-code' + (wrap ? ' wrap' : ''));
    const src = String(text).replace(/\r\n?/g, '\n');
    const lines = toLines(src.length > 300000 ? [['', src]] : tokenize(src, ext));
    const MAX = 20000, shown = Math.min(lines.length, MAX);
    const row = (tokens, n) => {
      const r = el('div', 'l'), sp = el('span');
      if (tokens.length) appendTokens(sp, tokens); else sp.textContent = ' ';
      r.append(el('i', '', String(n + 1)), sp);
      return r;
    };
    const FIRST = 160;
    for (let n = 0; n < Math.min(shown, FIRST); n++) box.append(row(lines[n], n));
    if (shown > FIRST) {
      let pos = FIRST;
      const more = () => {
        if (!box.isConnected || (owner && owner._gone)) return;
        const frag = document.createDocumentFragment();
        for (const end = Math.min(shown, pos + 400); pos < end; pos++) frag.append(row(lines[pos], pos));
        box.append(frag);
        if (pos < shown) setTimeout(more, 16);
        else if (lines.length > MAX) {
          const r = el('div', 'l');
          r.append(el('i', '', '…'), el('span', '', '+' + (lines.length - MAX) + ' ' + t('خط دیگر؛ برای دیدن همه، فایل را ذخیره کنید', 'more lines, save the file to see everything')));
          box.append(r);
        }
      };
      setTimeout(more, still() ? 0 : 520);
    }
    box.addEventListener('click', e => {
      const num = e.target.closest?.('i'); if (!num || !box.contains(num)) return;
      const r = num.parentNode, was = r.classList.contains('sel');
      box.querySelectorAll('.l.sel').forEach(x => x.classList.remove('sel'));
      if (!was) r.classList.add('sel');
    });
    return box;
  }
  function previewCode(file, ctx) {
    const node = codeNode(file.text, ctx.d.ext, ctx.root, ctx.state.wrap);
    const bWrap = toolBtn(P.wrap, t('شکستن خط‌ها', 'Wrap lines'), t('شکستن خط', 'Wrap'));
    bWrap.setAttribute('aria-pressed', String(!!ctx.state.wrap));
    bWrap.onclick = () => {
      ctx.state.wrap = !ctx.state.wrap;
      node.classList.toggle('wrap', ctx.state.wrap);
      bWrap.setAttribute('aria-pressed', String(ctx.state.wrap));
    };
    return { node, tools: [bWrap] };
  }

  /* Markdown and plain text documents. */
  function previewMd(file) { return { node: mdParse(file.text) }; }
  function previewTxt(file) {
    const root = el('div', 'oxv-txt');
    String(file.text).replace(/\r\n?/g, '\n').split(/\n{2,}/).forEach(chunk => {
      if (!chunk.trim()) return;
      const p = el('p', '', chunk.replace(/^\n+|\n+$/g, '')); p.dir = 'auto'; root.append(p);
    });
    return { node: root };
  }

  /* CSV: delimiter detection, sticky header + row numbers, numeric alignment, click-to-sort, live filter. */
  function csvParse(text) {
    const src = String(text).replace(/^\ufeff/, '');
    const head = src.slice(0, 4000).split('\n')[0] || '';
    const count = ch => { let n = 0, q = false; for (const c of head) { if (c === '"') q = !q; else if (!q && c === ch) n++; } return n; };
    const best = [',', ';', '\t', '|'].map(ch => [ch, count(ch)]).sort((a, b) => b[1] - a[1])[0];
    const D = best[1] ? best[0] : ',';
    const LIMIT = 5000, rows = []; let row = [], cell = '', q = false, truncated = false;
    const endRow = () => { row.push(cell); cell = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; };
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (q) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && !cell) q = true;
      else if (c === D) { row.push(cell); cell = ''; }
      else if (c === '\n') { endRow(); if (rows.length > LIMIT) { truncated = true; break; } }
      else if (c !== '\r') cell += c;
    }
    if (!truncated && (cell || row.length)) endRow();
    return { rows: rows.slice(0, LIMIT + 1), truncated };
  }
  const FA_DIGITS = /[۰-۹٠-٩]/g;
  const toLatin = s => String(s).replace(FA_DIGITS, d => '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'.indexOf(d) % 10);
  const NUM_RE = /^[-+]?\d[\d,٬.٫]*%?$/;
  const numOf = s => parseFloat(toLatin(s).replace(/[,٬]/g, '').replace('٫', '.'));
  function previewCsv(file, ctx) {
    const { rows, truncated } = csvParse(file.text);
    if (!rows.length) return { node: el('div', 'oxv-empty', t('فایل خالی است', 'This file is empty')) };
    const head = rows[0], body = rows.slice(1);
    const cols = Math.max(head.length, ...rows.slice(0, 200).map(r => r.length));
    const numeric = Array.from({ length: cols }, (_, c) => {
      let seen = 0, hit = 0;
      for (let r = 0; r < Math.min(body.length, 300); r++) { const v = (body[r][c] || '').trim(); if (v) { seen++; if (NUM_RE.test(toLatin(v))) hit++; } }
      return seen > 0 && hit / seen >= 0.8;
    });
    /* One reading direction per column, by majority of its letters, so a column never zig-zags between left and right. */
    const RTL_CH = /[\u0590-\u08ff]/g, LTR_CH = /[A-Za-z]/g;
    const rtlCol = Array.from({ length: cols }, (_, c) => {
      if (numeric[c]) return false;
      let a = 0, l = 0;
      for (const r of [head, ...body.slice(0, 300)]) { const v = r[c] || ''; a += (v.match(RTL_CH) || []).length; l += (v.match(LTR_CH) || []).length; }
      return a > l;
    });
    const wrap = el('div', 'oxv-tbl'), tb = el('table'), thead = el('thead'), tbody = el('tbody'), hr = el('tr');
    const corner = el('th', 'rn', '#'); hr.append(corner);
    const arrows = [];
    head.concat(Array(Math.max(0, cols - head.length)).fill('')).forEach((h, c) => {
      const th = el('th', numeric[c] ? 'num' : '', h); th.dir = rtlCol[c] ? 'rtl' : 'ltr'; th.title = h;
      const sa = el('span', 'sa'); th.append(sa); arrows.push(sa);
      th.onclick = () => { sort = sort.col !== c ? { col: c, dir: 1 } : sort.dir === 1 ? { col: c, dir: -1 } : { col: -1, dir: 0 }; apply(); };
      hr.append(th);
    });
    thead.append(hr); tb.append(thead, tbody); wrap.append(tb);

    let sort = { col: -1, dir: 0 }, query = '', order = body.map((_, i) => i), token = 0, hay = null;
    const rowEl = idx => {
      const tr = el('tr'), r = body[idx];
      tr.append(el('td', 'rn', String(idx + 1)));
      for (let c = 0; c < cols; c++) {
        const v = r[c] || '', td = el('td', numeric[c] ? 'num' : '', v);
        if (!numeric[c]) td.dir = rtlCol[c] ? 'rtl' : 'ltr';
        if (v.length > 36) td.title = v;
        tr.append(td);
      }
      return tr;
    };
    const paint = () => {
      const my = ++token; tbody.replaceChildren();
      let pos = 0;
      const step = () => {
        if (my !== token) return;
        const frag = document.createDocumentFragment();
        for (const end = Math.min(order.length, pos + 150); pos < end; pos++) frag.append(rowEl(order[pos]));
        tbody.append(frag);
        if (pos < order.length) setTimeout(step, 16);
      };
      step();
    };
    const meta = () => {
      const base = (query ? order.length + ' / ' : '') + body.length + ' ' + t('ردیف', 'rows') + ' × ' + cols + ' ' + t('ستون', 'cols');
      ctx.setMeta(base + (truncated ? ' · ' + t('فقط بخشی نمایش داده شد', 'partial view') : ''));
    };
    const apply = () => {
      if (query && !hay) hay = body.map(r => r.join('\u0001').toLowerCase());
      order = body.map((_, i) => i).filter(i => !query || hay[i].includes(query));
      if (sort.col >= 0) {
        const c = sort.col, dir = sort.dir, isNum = numeric[c];
        order.sort((a, b) => {
          const x = body[a][c] || '', y = body[b][c] || '';
          if (!x && !y) return 0; if (!x) return 1; if (!y) return -1;
          if (isNum) { const nx = numOf(x), ny = numOf(y); if (!Number.isNaN(nx) && !Number.isNaN(ny)) return (nx - ny) * dir; }
          return x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' }) * dir;
        });
      }
      arrows.forEach((a, c) => { a.textContent = sort.col === c ? (sort.dir === 1 ? '▲' : '▼') : ''; });
      meta(); paint(); wrap.parentNode && (wrap.parentNode.scrollTop = 0);
    };
    const fw = el('label', 'oxv-fw'), input = el('input', 'oxv-find');
    input.type = 'search'; input.placeholder = t('جستجو در جدول', 'Filter rows'); input.setAttribute('aria-label', input.placeholder);
    input.autocomplete = 'off'; input.spellcheck = false; fw.append(icon(P.search), input);
    let ft = 0;
    input.oninput = () => { clearTimeout(ft); ft = setTimeout(() => { query = input.value.trim().toLowerCase(); apply(); }, 140); };
    meta(); paint();
    return { node: wrap, tools: [fw], dispose() { token++; clearTimeout(ft); } };
  }

  /* JSON: a collapsible tree. Click a key to copy its path. Invalid JSON gets an error note instead. */
  function previewJson(file, ctx) {
    let data;
    try { data = JSON.parse(file.text); }
    catch (err) {
      const box = el('div'); const msg = String(err && err.message || err);
      const pos = /position (\d+)/.exec(msg); let where = '';
      if (pos) { const upto = file.text.slice(0, Number(pos[1])).split('\n'); where = ' (' + t('خط', 'line') + ' ' + upto.length + ', ' + t('ستون', 'col') + ' ' + (upto[upto.length - 1].length + 1) + ')'; }
      const note = el('div', 'oxv-note', t('JSON نامعتبر است: ', 'Invalid JSON: ') + msg + where); note.style.direction = 'ltr'; note.style.textAlign = 'left';
      box.append(note, codeNode(file.text, 'json', ctx.root, false));
      return { node: box };
    }
    let total = 0;
    const count = v => { total++; if (v && typeof v === 'object') for (const k in v) { if (total > 20000) return; count(v[k]); } };
    count(data);
    const openDepth = total < 300 ? 4 : total < 3000 ? 2 : 1;
    const tree = el('div', 'oxv-tree');
    const prim = v => {
      if (v === null) return el('span', 'tv-z', 'null');
      if (typeof v === 'string') return el('span', 'tv-s', JSON.stringify(v.length > 400 ? v.slice(0, 400) + '…' : v));
      if (typeof v === 'number') return el('span', 'tv-n', String(v));
      return el('span', 'tv-b', String(v));
    };
    const keyEl = (key, path, isIndex) => {
      const k = el('span', 'tkey' + (isIndex ? ' ix' : ''), isIndex ? String(key) : JSON.stringify(key));
      k.title = path;
      k.onclick = e => { e.stopPropagation(); copy(path).then(ok => ctx.toast(ok ? t('مسیر کپی شد', 'Path copied') + ': ' + path : t('کپی ناموفق بود', 'Copy failed'))); };
      return k;
    };
    const item = (key, v, path, depth, isIndex) => {
      const isObj = v !== null && typeof v === 'object';
      const entries = isObj ? (Array.isArray(v) ? v.map((x, i) => [i, x]) : Object.entries(v)) : [];
      const node = el('div', 'tr'), head = el('div', 'th');
      if (!isObj || !entries.length) {
        head.append(el('span', 'tsp'));
        if (key !== null) { head.append(keyEl(key, path, isIndex), el('span', 'tb', ':\u00a0')); }
        head.append(isObj ? el('span', 'tb', Array.isArray(v) ? '[]' : '{}') : prim(v));
        node.append(head); return node;
      }
      const isArr = Array.isArray(v), kids = el('div', 'tk'), caret = el('button', 'tc');
      caret.type = 'button'; caret.tabIndex = -1; caret.append(icon(P.chev));
      node.dataset.br = '1';
      head.append(caret);
      if (key !== null) head.append(keyEl(key, path, isIndex), el('span', 'tb', ':\u00a0'));
      head.append(el('span', 'tb', isArr ? '[' : '{'),
        el('span', 'ts', entries.length + ' ' + (isArr ? t('مورد', 'items') : t('کلید', 'keys'))),
        el('span', 'te', isArr ? ']' : '}'));
      const closer = el('div', 'tcl', isArr ? ']' : '}');
      node.append(head, kids, closer);
      let built = false; const children = [];
      /* open: show/hide this node. deep: when given, also open the next `deep` levels below it. */
      const set = (open, deep) => {
        let fresh = false;
        if (open && !built) {
          built = true; fresh = true;
          for (const [k, x] of entries) {
            const childPath = path + (isArr ? '[' + k + ']' : (/^[A-Za-z_$][\w$]*$/.test(k) ? '.' + k : '[' + JSON.stringify(k) + ']'));
            const c = item(k, x, childPath, depth + 1, isArr); kids.append(c); if (c._set) children.push(c);
          }
        }
        if (open) node.dataset.open = '1'; else delete node.dataset.open;
        caret.setAttribute('aria-expanded', String(!!open));
        if (fresh && deep === undefined) children.forEach(c => c._set(c._depth < openDepth));
        else if (open && deep > 0) children.forEach(c => c._set(true, deep - 1));
      };
      node._set = set; node._depth = depth;
      head.onclick = () => set(!node.dataset.open);
      return node;
    };
    const root = item(null, data, '$', 0, false);
    tree.append(root);
    if (root._set) root._set(true);
    const bAll = toolBtn(P.expAll, t('باز کردن همه', 'Expand all')), bNone = toolBtn(P.colAll, t('بستن همه', 'Collapse all'));
    bAll.onclick = () => root._set?.(true, total > 4000 ? 3 : 64);
    bNone.onclick = () => { tree.querySelectorAll('.tr[data-open="1"]').forEach(n => { if (n !== root) delete n.dataset.open; }); };
    ctx.setMeta(total.toLocaleString('en') + ' ' + t('گره', 'nodes'));
    return { node: tree, tools: [bAll, bNone] };
  }

  /* Subtitles: one card per cue. */
  function srtParse(text) {
    const cues = [];
    String(text).replace(/\r\n?/g, '\n').replace(/^\ufeff/, '').split(/\n{2,}/).forEach(block => {
      const lines = block.split('\n').filter(l => l.trim() !== '');
      const ti = lines.findIndex(l => l.includes('-->'));
      if (ti < 0) return;
      const m = /(\d+:\d+:\d+[,.]\d+)\s*-->\s*(\d+:\d+:\d+[,.]\d+)/.exec(lines[ti]);
      if (!m) return;
      cues.push({ no: ti > 0 ? lines[ti - 1].trim() : String(cues.length + 1), from: m[1], to: m[2], text: lines.slice(ti + 1).join('\n') });
    });
    return cues;
  }
  function previewSrt(file, ctx) {
    const cues = srtParse(file.text);
    if (!cues.length) return { node: el('div', 'oxv-empty', t('زیرنویسی پیدا نشد', 'No subtitle cues found')) };
    const root = el('div', 'oxv-subs');
    const frag = document.createDocumentFragment();
    cues.forEach(c => {
      const card = el('div', 'oxv-cue'), box = el('div'), tx = el('div', 'tx', c.text); tx.dir = 'auto';
      box.append(el('div', 'tm', c.from + '  →  ' + c.to), tx);
      card.append(el('span', 'no', c.no), box); frag.append(card);
    });
    root.append(frag);
    ctx.setMeta(cues.length + ' ' + t('زیرنویس', 'cues'));
    return { node: root };
  }

  /* SVG: pan and zoom (wheel, drag, pinch, double-tap), switchable backdrop. */
  function previewSvg(file, ctx) {
    const view = el('div', 'oxv-sv'), inner = el('div', 'oxv-sv-in'), img = el('img');
    view.dataset.bg = ctx.state.bg;
    const url = URL.createObjectURL(new Blob([file.text], { type: 'image/svg+xml' }));
    img.alt = file.name; img.draggable = false; img.src = url;
    inner.append(img); view.append(inner);
    const MIN = 0.2, MAX = 24;
    let s = 1, x = 0, y = 0;
    const out = el('output'); out.setAttribute('aria-live', 'off');
    const apply = animate => {
      inner.style.transition = animate && !still() ? 'transform .3s cubic-bezier(.32,.72,0,1)' : 'none';
      inner.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
      out.textContent = Math.round(s * 100) + '%';
    };
    const zoomAt = (ns, cx, cy, animate) => {
      ns = clamp(ns, MIN, MAX);
      x = cx - (cx - x) * (ns / s); y = cy - (cy - y) * (ns / s); s = ns; apply(animate);
    };
    const center = () => { const r = view.getBoundingClientRect(); return [r.width / 2, r.height / 2]; };
    const reset = () => { s = 1; x = 0; y = 0; apply(true); };
    const bar = el('div', 'oxv-zoom');
    const zb = (path, label, fn) => { const b = el('button'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.append(icon(path)); b.onclick = fn; return b; };
    bar.append(zb(P.minus, t('کوچک‌نمایی', 'Zoom out'), () => zoomAt(s / 1.35, ...center(), true)), out,
      zb(P.plus, t('بزرگ‌نمایی', 'Zoom in'), () => zoomAt(s * 1.35, ...center(), true)), zb(P.fit, t('اندازهٔ مناسب', 'Fit'), reset));
    view.append(bar);
    view.addEventListener('wheel', e => {
      e.preventDefault();
      const r = view.getBoundingClientRect();
      zoomAt(s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top, false);
    }, { passive: false });
    const ptr = new Map(); let pinch = null, lastTap = 0;
    view.addEventListener('pointerdown', e => {
      if (e.target.closest('.oxv-zoom')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      view.setPointerCapture?.(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
      view.classList.add('drag');
      if (ptr.size === 2) {
        const [a, b] = [...ptr.values()], r = view.getBoundingClientRect();
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s, mx: (a.x + b.x) / 2 - r.left, my: (a.y + b.y) / 2 - r.top };
      } else {
        const now = performance.now(); if (now - lastTap < 280) reset(); lastTap = now;
      }
    });
    view.addEventListener('pointermove', e => {
      const p = ptr.get(e.pointerId); if (!p) return;
      if (ptr.size === 2 && pinch) {
        ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const [a, b] = [...ptr.values()];
        zoomAt(pinch.s * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d), pinch.mx, pinch.my, false);
      } else if (ptr.size === 1) {
        x += e.clientX - p.x; y += e.clientY - p.y; ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); apply(false);
      }
    });
    const end = e => { ptr.delete(e.pointerId); if (ptr.size < 2) pinch = null; if (!ptr.size) view.classList.remove('drag'); };
    view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
    apply(false);
    const BGS = ['checker', 'light', 'dark'], names = { checker: t('شطرنجی', 'Checker'), light: t('روشن', 'Light'), dark: t('تیره', 'Dark') };
    const bBg = toolBtn(P.bg, t('پس‌زمینه', 'Background'), names[ctx.state.bg]);
    bBg.onclick = () => {
      ctx.state.bg = BGS[(BGS.indexOf(ctx.state.bg) + 1) % BGS.length];
      view.dataset.bg = ctx.state.bg; bBg.lastChild.textContent = names[ctx.state.bg];
    };
    return { node: view, tools: [bBg], dispose() { URL.revokeObjectURL(url); } };
  }

  /* HTML: sandboxed live preview with device widths. Scripts stay off until the person turns them on. */
  const CSP_STATIC = "default-src 'none'; script-src 'none'; connect-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; media-src data: blob:; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";
  const CDN = 'https://cdnjs.cloudflare.com https://cdn.jsdelivr.net';
  const CSP_LIVE = "default-src 'none'; script-src 'unsafe-inline' " + CDN + "; connect-src 'none'; img-src data: blob:; style-src 'unsafe-inline' " + CDN + "; font-src data: " + CDN + "; media-src data: blob:; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";
  function previewHtml(file, ctx) {
    const stage = el('div', 'oxv-stage'), dev = el('div', 'oxv-dev');
    stage.dataset.dev = ctx.state.device; stage.append(dev);
    let url = null;
    const mount = () => {
      if (url) URL.revokeObjectURL(url);
      dev.replaceChildren();
      const live = !!ctx.state.run, frame = el('iframe', 'oxv-frame'), load = el('div', 'oxv-load');
      const doc = '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + (live ? CSP_LIVE : CSP_STATIC) + '">' + file.text;
      frame.setAttribute('sandbox', live ? 'allow-scripts' : '');
      frame.setAttribute('referrerpolicy', 'no-referrer');
      frame.title = file.name;
      frame.onload = () => { load.style.opacity = '0'; setTimeout(() => load.remove(), 320); };
      url = URL.createObjectURL(new Blob([doc], { type: 'text/html;charset=utf-8' }));
      frame.src = url;
      dev.append(frame, load);
    };
    mount();
    const seg = el('div', 'oxv-seg oxv-only-wide'); seg.setAttribute('role', 'group');
    const devs = [['phone', P.phone, t('موبایل', 'Phone')], ['tablet', P.tablet, t('تبلت', 'Tablet')], ['full', P.desktop, t('دسکتاپ', 'Desktop')]];
    const btns = devs.map(([id, path, label]) => {
      const b = toolBtn(path, label); b.setAttribute('aria-pressed', String(ctx.state.device === id));
      b.onclick = () => { ctx.state.device = id; stage.dataset.dev = id; btns.forEach((x, k) => x.setAttribute('aria-pressed', String(devs[k][0] === id))); };
      return b;
    });
    seg.append(...btns);
    const bReload = toolBtn(P.reload, t('بارگذاری مجدد', 'Reload'));
    bReload.onclick = mount;
    const bRun = toolBtn(P.play, t('اجرای اسکریپت‌ها در محیط ایزوله', 'Run scripts in the sandbox'), t('اجرای اسکریپت', 'Run scripts'));
    bRun.setAttribute('aria-pressed', String(!!ctx.state.run));
    bRun.onclick = () => {
      ctx.state.run = !ctx.state.run; bRun.setAttribute('aria-pressed', String(ctx.state.run)); mount();
      ctx.toast(ctx.state.run ? t('اسکریپت‌ها فعال شدند (ایزوله، بدون دسترسی به شبکه)', 'Scripts on (sandboxed, no network)') : t('اسکریپت‌ها غیرفعال شدند', 'Scripts off'));
    };
    return { node: stage, tools: [seg, bReload, bRun], dispose() { if (url) URL.revokeObjectURL(url); url = null; } };
  }

  const PREVIEW = { md: previewMd, txt: previewTxt, csv: previewCsv, json: previewJson, srt: previewSrt, svg: previewSvg, html: previewHtml };

  function view(file, d, back) {
    if (openView) removeView(openView, false);
    const hasPreview = Object.hasOwn(PREVIEW, d.ext);
    const root = el('div', 'oxv'), scrim = el('div', 'oxv-scrim'), box = el('div', 'oxv-box'), grab = el('div', 'oxv-grab'), head = el('div', 'oxv-head'), ttl = el('div', 'oxv-ttl');
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', file.name);
    const name = el('div', 'oxf-name', file.name), meta = el('div', 'oxf-meta');
    meta.append(el('bdi', '', d.kind + ' · ' + d.ext.toUpperCase()));
    ttl.append(name, meta);
    const bCopy = iconBtn('oxv-btn', CP, t('کپی', 'Copy')), bDl = iconBtn('oxv-btn', DL, t('ذخیره', 'Save')), bClose = iconBtn('oxv-btn', X, t('بستن', 'Close'));
    const bExp = iconBtn('oxv-btn oxv-only-wide', P.exp, t('بزرگ‌نمایی پنل', 'Expand panel'));
    const shareFile = canShare(file, d), bShare = shareFile ? iconBtn('oxv-btn', SH, t('اشتراک', 'Share')) : null;
    head.append(iconTile(d), ttl, bCopy, ...(bShare ? [bShare] : []), bDl, bExp, bClose);

    const bar = el('div', 'oxv-bar'), tools = el('div', 'oxv-tools');
    const body = el('div', 'oxv-body'), foot = el('div', 'oxv-foot');
    const footL = el('span', '', sizeText(d.blob.size) + ' · ' + langName(d.ext) + ' · UTF-8'), footR = el('span');
    const lineCount = file.text.split('\n').length;
    const defaultMeta = () => { footR.textContent = lineCount + ' ' + (lineCount === 1 ? t('خط', 'line') : t('خط', 'lines')) + ' · ' + file.text.length.toLocaleString('en') + ' ' + t('نویسه', 'chars'); };
    defaultMeta(); foot.append(footL, footR);

    const state = { wrap: d.ext === 'txt', run: false, device: 'full', bg: 'checker', expanded: false };
    let toastEl = null, toastTimer = 0;
    const toast = msg => {
      toastEl?.remove(); clearTimeout(toastTimer);
      const mine = toastEl = el('div', 'oxv-toast', msg); mine.setAttribute('role', 'status'); box.append(mine);
      if (!still() && mine.animate) mine.animate([{ opacity: 0, transform: 'translate(-50%,10px)' }, { opacity: 1, transform: 'translate(-50%,0)' }], { duration: 240, easing: EASE_OUT });
      toastTimer = setTimeout(() => {
        if (!mine.isConnected) return;
        if (!still() && mine.animate) { const a = mine.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }); a.onfinish = () => mine.remove(); } else mine.remove();
      }, 1700);
    };
    const ctx = { file, d, root, box, state, toast, setMeta: s => { if (s) footR.textContent = s; else defaultMeta(); } };

    let cur = null;
    const show = (mode, animate) => {
      cur?.dispose?.(); cur = null;
      body.replaceChildren(); tools.replaceChildren(); defaultMeta();
      let r;
      try { r = (mode === 'preview' && hasPreview) ? PREVIEW[d.ext](file, ctx) : previewCode(file, ctx); }
      catch (err) {
        console.error('[OrbitFiles] preview failed:', file.name, err);
        r = previewCode(file, ctx);
      }
      cur = r; body.append(r.node); if (r.tools?.length) tools.append(...r.tools);
      body.scrollTop = 0; body.scrollLeft = 0; r.onShown?.();
      if (animate && !still() && body.animate) body.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
    };

    grab.append(el('i'));
    box.append(grab, head, bar);
    let place = null;
    if (hasPreview) {
      const tabs = el('div', 'oxv-tabs'), ind = el('i', 'oxv-ind');
      tabs.setAttribute('role', 'tablist');
      const mk = (id, label) => { const b = el('button', 'oxv-tab', label); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.m = id; tabs.append(b); return b; };
      const bs = [mk('preview', t('پیش‌نمایش', 'Preview')), mk('code', t('کد', 'Code'))];
      tabs.append(ind);
      place = (b, animate) => { ind.style.transition = animate ? '' : 'none'; ind.style.width = b.offsetWidth + 'px'; ind.style.transform = 'translateX(' + b.offsetLeft + 'px)'; };
      const pick = (id, animate = true) => {
        bs.forEach(b => { const on = b.dataset.m === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on) place(b, animate); });
        show(id, animate);
      };
      bs.forEach(b => { b.onclick = () => pick(b.dataset.m); });
      tabs.onkeydown = e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const next = bs[1 - bs.findIndex(b => b.getAttribute('aria-selected') === 'true')]; next.focus(); pick(next.dataset.m);
      };
      bar.append(tabs, tools);
      pick('preview', false);
    } else {
      const lang = el('span', 'oxv-lang'), dot = el('i'); dot.style.setProperty('--h', d.hue);
      lang.append(dot, el('bdi', '', langName(d.ext)));
      bar.append(lang, tools);
      show('code');
    }
    box.append(body, foot); root.append(scrim, box);
    root._box = box; root._scrim = scrim; root._dy = 0;
    root._revokePreview = () => { cur?.dispose?.(); cur = null; clearTimeout(toastTimer); };

    bCopy.onclick = () => copy(file.text).then(ok => { if (ok) flash(bCopy, true); toast(ok ? t('کپی شد', 'Copied') : t('کپی ناموفق بود', 'Copy failed')); });
    bDl.onclick = () => { save(file, d); toast(t('ذخیره شد', 'Saved')); };
    if (bShare) bShare.onclick = () => navigator.share({ files: [shareFile] }).catch(() => {});
    bExp.onclick = () => {
      state.expanded = !state.expanded; root.toggleAttribute('data-ex', state.expanded);
      const label = state.expanded ? t('کوچک‌نمایی پنل', 'Collapse panel') : t('بزرگ‌نمایی پنل', 'Expand panel');
      bExp.title = label; bExp.setAttribute('aria-label', label); bExp.replaceChildren(icon(state.expanded ? P.col : P.exp));
    };
    bClose.onclick = closeView;
    root.onclick = e => { if (e.target === root || e.target === scrim) closeView(); };
    root._key = e => { if (e.key === 'Escape') { e.stopPropagation(); closeView(); } };
    root._back = back; document.addEventListener('keydown', root._key, true);
    document.body.append(root); openView = root;
    root.dataset.tone = toneOf(box);
    if (place) requestAnimationFrame(() => { const sel = bar.querySelector('.oxv-tab[aria-selected="true"]'); if (sel) place(sel, false); });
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