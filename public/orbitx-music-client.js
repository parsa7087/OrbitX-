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
  async function make(input, mount) {
    if (!mount || typeof mount.append !== 'function') throw new TypeError('OrbitMusic.make needs a display container.');
    const data = input && typeof input === 'object' ? input : {};
    const prompt = String(data.prompt || '').trim();
    if (!prompt) throw new TypeError('A music prompt is required.');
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
        body: JSON.stringify({ prompt, lyrics: data.lyrics || '', instrumental: data.instrumental === true })
      });
      if (response.status === 503) { finish('کلید Treblo در تنظیمات امن Render تنظیم نشده است.'); return { status: 'failed', error: 'music_provider_not_configured' }; }
      if (response.status === 429) { finish('سقف ساخت آهنگِ امروز پر شده.'); return { status: 'failed', error: 'daily_limit' }; }
      if (!response.ok) throw new Error('music request failed: ' + response.status);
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
          finish('ساخت آهنگ ناموفق بود. دوباره امتحان کن.');
          return { status: 'failed', error: result.error || 'generation_failed' };
        }
        const audio = el('audio');
        audio.controls = true;
        audio.preload = 'metadata';
        audio.src = result.audio;
        const download = el('a', '', 'دانلود آهنگ');
        download.href = result.audio;
        download.download = 'orbitx-song.mp3';
        finish('آهنگت آماده‌ست');
        card.append(audio, download);
        return result;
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
