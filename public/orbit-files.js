// ORBIT X: انتخاب، ارسال و تحلیل فایل. استفاده: OrbitFiles.open()
(() => {
  const css = `
.ofx{position:fixed;inset:auto 0 0 0;z-index:99999;max-height:80%;overflow:auto;direction:rtl;font:14px/1.8 system-ui;
 padding:16px 16px calc(16px + env(safe-area-inset-bottom));border-radius:24px 24px 0 0;background:#111b2a;color:#f5f8ff;
 box-shadow:0 -12px 40px #0008;animation:ofx .35s cubic-bezier(.2,.9,.2,1)}
@keyframes ofx{from{transform:translateY(100%)}}
.ofx button,.ofx textarea,.ofx label{font:inherit;color:inherit;border:1px solid #65eadb66;background:#ffffff0d;border-radius:999px;padding:8px 14px}
.ofx textarea{width:100%;box-sizing:border-box;border-radius:18px;margin:10px 0}
.ofx pre{white-space:pre-wrap;word-break:break-word;unicode-bidi:plaintext;font:inherit}`;
  let box, files = [];
  const read = f => new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok({ name: f.name, type: f.type, data: r.result.split(',')[1] });
    r.onerror = no; r.readAsDataURL(f);
  });
  const save = (text, name, type) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  function open() {
    if (box) return;
    box = document.createElement('div'); box.className = 'ofx';
    box.innerHTML = `<style>${css}</style>
<label>📎 انتخاب فایل<input type="file" hidden multiple accept=".pdf,.html,.htm,.txt,.md,.csv,.json,.js,.css,.xml,.py,.png,.jpg,.jpeg,.webp"></label>
<button data-x>بستن</button><div data-list></div>
<textarea rows="2" placeholder="درباره‌ی فایل چه بپرسم؟"></textarea>
<button data-send>ارسال و تحلیل</button><pre aria-live="polite"></pre>
<div data-save hidden><button data-md>ذخیره متن</button> <button data-html>ذخیره HTML</button></div>`;
    document.body.append(box);
    const $ = s => box.querySelector(s), out = $('pre');
    let answer = '';
    files = [];
    $('input').onchange = e => {
      files = [...e.target.files].slice(0, 4);
      $('[data-list]').textContent = files.map(f => f.name).join('، ');
    };
    $('[data-x]').onclick = () => { box.remove(); box = null; };
    $('[data-send]').onclick = async e => {
      const btn = e.target;
      if (!files.length) return (out.textContent = 'اول یک فایل انتخاب کنید.');
      if (files.reduce((s, f) => s + f.size, 0) > 8 * 1048576) return (out.textContent = 'حداکثر مجموع حجم ۸ مگابایت است.');
      btn.disabled = true; out.textContent = 'در حال تحلیل…'; $('[data-save]').hidden = true;
      try {
        const r = await fetch('/api/files', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: $('textarea').value, files: await Promise.all(files.map(read)) }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'خطای ' + r.status);
        answer = j.text || ''; out.textContent = answer || 'پاسخی دریافت نشد.';
        $('[data-save]').hidden = !answer;
      } catch (err) { out.textContent = err.message; }
      btn.disabled = false;
    };
    $('[data-md]').onclick = () => save(answer, 'orbit-analysis.md', 'text/markdown');
    $('[data-html]').onclick = () => {
      const safe = answer.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      save(`<!doctype html><meta charset="utf-8"><pre dir="auto" style="white-space:pre-wrap">${safe}</pre>`, 'orbit-analysis.html', 'text/html');
    };
  }
  window.OrbitFiles = { open };
})();
