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

  function errorMessage(failure, status) {
    const messages = {
      music_provider_not_configured: 'کلید OPENSOUNDBOX_API_KEY هنوز در تنظیمات امن Render ثبت نشده است.',
      provider_auth_failed: 'کلید OpenSoundBox معتبر نیست یا لغو شده است؛ تنظیمات امن Render را بررسی کنید.',
      daily_quota_exceeded: 'سهمیه رایگان روزانه حساب OpenSoundBox تمام شده است.',
      provider_busy: 'یک آهنگ دیگر با حساب OpenSoundBox در حال ساخت است؛ کمی بعد دوباره تلاش کنید.',
      provider_rate_limited: 'OpenSoundBox موقتاً درخواست‌ها را محدود کرده است؛ کمی بعد دوباره تلاش کنید.',
      service_paused: 'سرویس OpenSoundBox موقتاً متوقف یا شلوغ است.',
      instrumental_not_supported: 'OpenSoundBox آهنگ بی‌کلام تولید نمی‌کند؛ موتور پشتیبان ORBIT X برای این درخواست استفاده می‌شود.',
      content_rejected: 'متن ترانه با قوانین OpenSoundBox سازگار نیست؛ متن تازه و مجاز وارد کنید.',
      invalid_music_request: 'متن یا تنظیمات آهنگ با محدودیت‌های OpenSoundBox سازگار نیست.',
      daily_limit: 'سقف روزانه ساخت آهنگ در ORBIT X تکمیل شده است.'
    };
    return String(failure?.message || messages[failure?.error] ||
      ('درخواست ساخت آهنگ با خطای ' + status + ' رد شد.'));
  }

  async function make(input, mount) {
    if (!mount || typeof mount.append !== 'function') throw new TypeError('OrbitMusic.make needs a display container.');
    const data = input && typeof input === 'object' ? input : {};
    const prompt = String(data.prompt || '').trim();
    const lyrics = String(data.lyrics || '').trim();
    if (!prompt && !lyrics) throw new TypeError('A music prompt or lyrics are required.');
    const instrumental = data.instrumental === true || /(instrumental|without vocals?|no vocals?|بی[\s\u200c-]?کلام|بدون[\s\u200c-]?کلام|فقط ساز|بی[\s\u200c-]?آواز)/i.test(prompt);
    const card = el('div', 'oxsong');
    const status = el('div', '', 'در حال ساخت آهنگ با OpenSoundBox…');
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
      const requestBody = {
        prompt,
        lyrics,
        instrumental,
        style: data.style || 'auto',
        voice: data.voice || 'auto',
        duration_seconds: Number(data.duration_seconds || 60),
        ...(data.language ? { language: String(data.language) } : (/[؀-ۿ]/u.test(lyrics || prompt) ? { language: 'fa' } : {})),
        ...(data.title ? { title: String(data.title) } : {}),
        ...(data.sound_description ? { sound_description: String(data.sound_description) } : {})
      };
      const response = await fetch('/api/music', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({}));
        const message = errorMessage(failure, response.status);
        finish(message);
        return { status: 'failed', error: failure.error || 'music_request_failed', message };
      }

      const queued = await response.json();
      if (!queued || !queued.id) throw new Error('invalid music job response');
      const deadline = Date.now() + 25 * 60 * 1000;

      while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, document.hidden ? 9000 : 3000));
        const poll = await fetch('/api/music/' + encodeURIComponent(queued.id), {
          credentials: 'same-origin',
          cache: 'no-store'
        });
        if (!poll.ok) {
          if (poll.status === 404) throw new Error('music_job_not_found');
          continue;
        }
        const result = await poll.json();
        if (result.status === 'pending') continue;
        if (result.status !== 'done' || !result.audio) {
          const message = errorMessage({ error: result.error, message: result.message }, 200);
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
        finish('آهنگ آماده است');
        card.append(audio, download);
        return { ...result, audioFile };
      }
      finish('ساخت آهنگ بیشتر از حد معمول طول کشید؛ وضعیت سرویس را دوباره بررسی کنید.');
      return { status: 'timeout', error: 'generation_timeout' };
    } catch (error) {
      const message = 'ارتباط با سرور یا سرویس OpenSoundBox ناموفق بود.';
      finish(message);
      return { status: 'failed', error: String(error && error.message || 'request_failed'), message };
    }
  }

  window.OrbitMusic = Object.freeze({ make });
})();
