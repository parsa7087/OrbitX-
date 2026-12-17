// ORBIT X: file selection and analysis sheet. Usage: OrbitFiles.open()
(() => {
  'use strict';
  const css = `
.ofx{position:fixed;inset:auto 0 0;z-index:99999;max-height:80%;overflow:auto;direction:rtl;font:14px/1.8 system-ui;padding:16px 16px calc(16px + env(safe-area-inset-bottom));border-radius:24px 24px 0 0;background:#111b2a;color:#f5f8ff;box-shadow:0 -12px 40px #0008;animation:ofx .35s cubic-bezier(.2,.9,.2,1)}
@keyframes ofx{from{transform:translateY(100%)}}
.ofx button,.ofx textarea,.ofx label{font:inherit;color:inherit;border:1px solid #65eadb66;background:#ffffff0d;border-radius:999px;padding:8px 14px}
.ofx button:disabled{opacity:.55}.ofx textarea{width:100%;box-sizing:border-box;border-radius:18px;margin:10px 0}.ofx pre{white-space:pre-wrap;word-break:break-word;unicode-bidi:plaintext;font:inherit}
.ofx [data-list]{margin:10px 0;overflow-wrap:anywhere}.ofx [data-save]{display:flex;gap:8px;flex-wrap:wrap}
  `;
  let box = null, selected = [];
  const read = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || '');
      const comma = value.indexOf(',');
      if (comma < 0) return reject(new Error('خواندن فایل ناموفق بود.'));
      resolve({ name: file.name, type: file.type, data: value.slice(comma + 1) });
    };
    reader.onerror = () => reject(new Error('خواندن فایل ناموفق بود.'));
    reader.readAsDataURL(file);
  });
  const save = (content, name, type) => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  function close() {
    if (!box) return;
    box.remove(); box = null; selected = [];
  }
  function open() {
    if (box) return;
    box = document.createElement('section');
    box.className = 'ofx';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'تحلیل فایل');
    box.innerHTML = `<style>${css}</style>
<label>📎 انتخاب فایل<input type="file" hidden multiple accept=".pdf,.html,.htm,.txt,.md,.csv,.json,.js,.css,.xml,.py,.png,.jpg,.jpeg,.webp,.gif,image/png,image/jpeg,image/webp,image/gif"></label>
<button type="button" data-x>بستن</button><div data-list aria-live="polite"></div>
<textarea rows="2" maxlength="4000" placeholder="دربارهٔ فایل چه بپرسم؟"></textarea>
<button type="button" data-send>ارسال و تحلیل</button><pre aria-live="polite"></pre>
<div data-save hidden><button type="button" data-md>ذخیره متن</button><button type="button" data-html>ذخیره HTML</button></div>`;
    document.body.append(box);
    const $ = selector => box.querySelector(selector);
    const out = $('pre'), send = $('[data-send]');
    let answer = '';
    const input = $('input');
    input.onchange = event => {
      const chosen = [...(event.target.files || [])];
      selected = chosen.slice(0, 4);
      const oversized = selected.some(file => file.size > 8 * 1048576);
      $('[data-list]').textContent = selected.map(file => file.name).join('، ') +
        (chosen.length > 4 ? ' — حداکثر ۴ فایل پذیرفته می‌شود.' : '') +
        (oversized ? ' — حجم هر فایل نباید بیش از ۸ مگابایت باشد.' : '');
      send.disabled = oversized || selected.length === 0;
    };
    $('[data-x]').onclick = close;
    $('[data-send]').onclick = async () => {
      if (!selected.length) { out.textContent = 'ابتدا فایل انتخاب کنید.'; return; }
      if (selected.reduce((sum, file) => sum + file.size, 0) > 8 * 1048576) {
        out.textContent = 'مجموع حجم فایل‌ها نباید بیشتر از ۸ مگابایت باشد.'; return;
      }
      send.disabled = true; out.textContent = 'در حال تحلیل فایل‌ها…'; $('[data-save]').hidden = true;
      try {
        const payload = { prompt: $('textarea').value, files: await Promise.all(selected.map(read)) };
        const response = await fetch('/api/files', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'خطای ' + response.status);
        answer = String(result.text || '');
        out.textContent = answer || 'پاسخی دریافت نشد.';
        $('[data-save]').hidden = !answer;
      } catch (error) {
        out.textContent = error?.message || 'خطای ناشناخته در ارسال فایل.';
      } finally {
        send.disabled = selected.length === 0;
      }
    };
    $('[data-md]').onclick = () => save(answer, 'orbit-analysis.md', 'text/markdown;charset=utf-8');
    $('[data-html]').onclick = () => {
      const safe = answer.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      save('<!doctype html><html lang="fa"><meta charset="utf-8"><body><pre dir="auto" style="white-space:pre-wrap">' + safe + '</pre></body></html>', 'orbit-analysis.html', 'text/html;charset=utf-8');
    };
  }
  window.OrbitFiles = Object.freeze({ open, close });
})();
