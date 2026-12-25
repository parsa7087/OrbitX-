/* ORBIT X song card. Usage: OrbitMusic.make({prompt:'...'}, containerElement) */
(() => {
  'use strict';
  if (window.OrbitMusic) return;
  const css = document.createElement('style');
  css.textContent = '.oxsong{display:grid;gap:10px;padding:14px;border:1px solid var(--line,#ffffff1c);border-radius:18px;background:var(--panel,#121a2e);color:var(--text,#eef2ff);min-width:240px}' +
    '.oxsong-bars{display:flex;gap:4px;align-items:center;height:28px;direction:ltr}.oxsong-bars i{width:4px;height:100%;border-radius:4px;background:var(--a,#65eadb);animation:oxsong 1.1s ease-in-out infinite;animation-delay:calc(var(--n)*-90ms)}' +
    '.oxsong.end .oxsong-bars{display:none}.oxsong audio{width:100%;max-width:100%}.oxsong a{color:var(--a,#65eadb);font-size:13px}' +
    '@keyframes oxsong{0%,100%{transform:scaleY(.2)}50%{transform:scaleY(1)}}@media(prefers-reduced-motion:reduce){.oxsong-bars i{animation:none;transform:scaleY(.5)}}';
  css.id = 'orbitx-music-style';
  document.head.append(css);
  const el = (tag, cls, value) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value) node.textContent = value;
    return node;
  };
  async function archiveAudio(url) {
    if (!url || typeof FileReader !== 'function') return null;
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) return null;
    const blob = await response.blob();
    const type = String(blob.type || 'audio/mpeg').toLowerCase().split(';')[0];
    if (!/^audio\/(?:mpeg|mp3|wav|flac|ogg|mp4|aac)$/.test(type) ||
        !blob.size || blob.size > 16 * 1024 * 1024) return null;
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('Audio archive read failed'));
      reader.readAsDataURL(blob);
    });
    if (!/^data:audio\/(?:mpeg|mp3|wav|flac|ogg|mp4|aac);base64,/i.test(data)) return null;
    return { name: 'ORBIT-X-song.mp3', type, size: blob.size, data };
  }

  async function make(input, mount) {
    if (!mount || typeof mount.append !== 'function') throw new TypeError('OrbitMusic.make needs a display container.');
    const data = input && typeof input === 'object' ? input : {};
    const prompt = String(data.prompt || '').trim();
    if (!prompt) throw new TypeError('A music prompt is required.');
    const instrumental = data.instrumental === true || /(instrumental|without vocals?|no vocals?|بی[\s\u200c-]?کلام|بدون[\s\u200c-]?کلام|فقط ساز|بی[\s\u200c-]?آواز)/i.test(prompt);
    const card = el('div', 'oxsong');
    const status = el('div', '', 'در حال ساخت آهنگ…');
    const bars = el('div', 'oxsong-bars');
    status.setAttribute('role', 'status');
    for (let n = 0; n < 18; n += 1) {
      const bar = el('i');
      bar.style.setProperty('--n', n);
      bars.append(bar);
    }
    card.append(status, bars);
    mount.append(card);
    const finish = message => { status.textContent = message; card.classList.add('end'); };
    try {
      const response = await fetch('/api/music', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, lyrics: data.lyrics || '', instrumental })
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({}));
        const messages = {
          insufficient_credits: 'اعتبار حساب Treblo کافی نیست؛ هر آهنگ موفق ۱۰۰ اعتبار نیاز دارد.',
          provider_auth_failed: 'کلید TREBLO_API_KEY پذیرفته نشد؛ تنظیمات امن Render را بررسی کنید.',
          music_provider_not_configured: 'کلید Treblo در تنظیمات امن Render ثبت نشده است.',
          daily_limit: 'سقف ساخت آهنگِ امروز پر شده.'
        };
        const message = String(failure.message || messages[failure.error] || ('درخواست ساخت آهنگ با خطای ' + response.status + ' رد شد.'));
        finish(message);
        return { status: 'failed', error: failure.error || 'music_request_failed', message };
      }
      const queued = await response.json();
      if (!queued || !queued.id) throw new Error('invalid music job response');
      const deadline = Date.now() + 25 * 60 * 1000;
      while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, document.hidden ? 12000 : 5000));
        const poll = await fetch('/api/music/' + encodeURIComponent(queued.id), { credentials: 'same-origin', cache: 'no-store' });
        if (!poll.ok) continue;
        const result = await poll.json();
        if (result.status === 'pending') continue;
        if (result.status !== 'done' || !result.audio) {
          const messages = {
            insufficient_credits: 'اعتبار حساب Treblo کافی نیست؛ هر آهنگ موفق ۱۰۰ اعتبار نیاز دارد.',
            provider_auth_failed: 'کلید TREBLO_API_KEY پذیرفته نشد؛ تنظیمات امن Render را بررسی کنید.',
            invalid_music_request: 'درخواست آهنگ با محدودیت‌های سرویس Treblo سازگار نیست.'
          };
          const message = String(result.message || messages[result.error] || 'ساخت آهنگ ناموفق بود؛ جزئیات خطا در سرور ثبت شده است.');
          finish(message);
          return { status: 'failed', error: result.error || 'generation_failed', message };
        }
        const audio = el('audio');
        audio.controls = true;
        audio.preload = 'metadata';
        audio.src = result.audio;
        const download = el('a', '', 'دانلود آهنگ');
        download.href = result.audio;
        download.download = 'orbitx-song.mp3';
        const audioFile = await archiveAudio(result.audio).catch(() => null);
        finish('آهنگت آماده‌ست');
        card.append(audio, download);
        return { ...result, audioFile };
      }
      finish('ساخت آهنگ بیشتر از حد معمول طول کشید.');
      return { status: 'timeout' };
    } catch (error) {
      finish('اتصال به سرور یا سرویس موسیقی ناموفق بود.');
      return { status: 'failed', error: String(error && error.message || 'request_failed') };
    }
  }
  window.OrbitMusic = Object.freeze({ make });
})();
