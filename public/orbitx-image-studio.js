/* ORBIT X image studio: shows generated images in the bot chat and keeps them.
 * The card is a SIBLING placed before the bot message, never a child of it, so the
 * message formatter/streamer (which rewrites the message) cannot remove it.
 * The image is stored in IndexedDB; chat history keeps only a small marker. */
(() => {
  'use strict';
  const panel = document.getElementById('botPanel');
  const log = panel && panel.querySelector('.obot-log');
  if (!log || window.OrbitImages) return;

  const MARK = /\s*⟦oximg:([a-z0-9]{6,32})⟧/;
  const MARK_ALL = /\s*⟦oximg:[a-z0-9]{6,32}⟧/g;
  const DB = 'orbitx-images', STORE = 'images', MAX_STORED = 60;
  const memory = new Map();
  const fa = () => document.documentElement.lang !== 'en';
  const t = (a, b) => (fa() ? a : b);
  const strip = value => String(value == null ? '' : value).replace(MARK_ALL, '');

  /* ---------- storage ---------- */
  let dbPromise = null;
  const openDb = () => dbPromise || (dbPromise = new Promise(resolve => {
    try {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => resolve(null);
    } catch (_) { resolve(null); }
  }));

  async function put(record) {
    memory.set(record.id, record);
    const db = await openDb();
    if (!db) return;
    try {
      const tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE);
      store.put(record);
      const all = store.getAll();
      all.onsuccess = () => all.result.sort((a, b) => b.at - a.at).slice(MAX_STORED).forEach(old => store.delete(old.id));
    } catch (error) { console.warn('[ORBIT X] image could not be saved on this device:', error?.name); }
  }

  async function get(id) {
    if (memory.has(id)) return memory.get(id);
    const db = await openDb();
    if (!db) return null;
    return new Promise(resolve => {
      try {
        const request = db.transaction(STORE).objectStore(STORE).get(id);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  }

  function toBlob(dataUrl) {
    const [head, body] = String(dataUrl).split(',');
    const binary = atob(body), bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: head.slice(5).split(';')[0] });
  }

  /* ---------- styles ---------- */
  const style = document.createElement('style');
  style.textContent = `
.oxim{flex:none;width:min(88%,420px);margin:4px 0 8px;border-radius:20px;overflow:hidden;position:relative;background:rgba(127,127,127,.1);border:1px solid rgba(127,127,127,.2);animation:oxim-in .45s cubic-bezier(.22,1,.36,1) both}
.oxim-view{display:block;width:100%;padding:0;margin:0;border:0;background:none;cursor:zoom-in}
.oxim-view img{display:block;width:100%;height:auto;opacity:0;transition:opacity .35s ease}
.oxim-view img.on{opacity:1}
.oxim-bar{display:flex;gap:6px;justify-content:flex-end;padding:8px;direction:ltr}
.oxim-btn{width:40px;height:40px;display:grid;place-items:center;border:0;border-radius:12px;background:rgba(127,127,127,.14);color:inherit;cursor:pointer}
.oxim-btn:active{transform:scale(.92)}
.oxim-btn svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.oxim-missing{padding:22px 16px;text-align:center;font-size:13px;opacity:.75}
.oxim-zoom{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.93);display:grid;place-items:center;padding:16px;animation:oxim-fade .2s ease both}
.oxim-zoom img{max-width:100%;max-height:100%;border-radius:12px}
@keyframes oxim-in{from{opacity:0;transform:translateY(10px) scale(.97)}}
@keyframes oxim-fade{from{opacity:0}}
html.orbitx-reduce-motion .oxim,html.orbitx-reduce-motion .oxim-zoom{animation:none}
@media (prefers-reduced-motion:reduce){.oxim,.oxim-zoom{animation:none}}`;
  document.head.append(style);

  /* ---------- card ---------- */
  const ICONS = {
    save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0-5-5m5 5 5-5M5 20h14"/></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v6h14v-6"/></svg>'
  };
  const button = (icon, label, action) => {
    const node = document.createElement('button');
    node.type = 'button'; node.className = 'oxim-btn'; node.innerHTML = ICONS[icon];
    node.setAttribute('aria-label', label); node.title = label; node.onclick = action;
    return node;
  };

  function zoom(url, alt) {
    const layer = document.createElement('div'), image = new Image();
    layer.className = 'oxim-zoom'; layer.setAttribute('role', 'dialog'); layer.tabIndex = -1;
    image.src = url; image.alt = alt; layer.append(image);
    /* Any tap closes. Caught at window level: the app's tab swipe can capture the pointer
     * near the top of the screen, and the tap must not reach what is behind the image. */
    const close = () => {
      layer.remove();
      window.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey, true);
    };
    const onClick = event => { event.stopImmediatePropagation(); event.preventDefault(); close(); };
    const onKey = event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } };
    document.body.append(layer); layer.focus();
    /* Registered after the opening tap has finished. */
    setTimeout(() => { if (layer.isConnected) window.addEventListener('click', onClick, true); }, 0);
    document.addEventListener('keydown', onKey, true);
  }

  const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 160;

  function fill(card, record) {
    if (!card.isConnected) return;
    if (!record?.blob) {
      const note = document.createElement('div');
      note.className = 'oxim-missing';
      note.textContent = t('این تصویر دیگر روی این دستگاه ذخیره نیست.', 'This image is no longer stored on this device.');
      card.replaceChildren(note);
      return;
    }
    const url = URL.createObjectURL(record.blob);
    card._url = url;
    const extension = record.blob.type === 'image/png' ? 'png' : record.blob.type === 'image/webp' ? 'webp' : 'jpg';
    const name = 'ORBIT-X-' + record.id + '.' + extension;
    const alt = record.prompt || 'ORBIT X image';
    const view = document.createElement('button'), image = document.createElement('img');
    view.type = 'button'; view.className = 'oxim-view'; view.setAttribute('aria-label', t('بزرگ‌نمایی تصویر', 'Enlarge image'));
    image.alt = alt; image.decoding = 'async';
    if (record.width && record.height) { image.width = record.width; image.height = record.height; }
    const stick = nearBottom();
    image.onload = () => { image.classList.add('on'); if (stick) log.scrollTop = log.scrollHeight; };
    image.src = url;
    view.append(image);
    view.onclick = () => zoom(url, alt);

    const bar = document.createElement('div');
    bar.className = 'oxim-bar';
    let file = null;
    try { file = new File([record.blob], name, { type: record.blob.type }); } catch (_) {}
    if (file && navigator.canShare?.({ files: [file] })) {
      bar.append(button('share', t('اشتراک‌گذاری', 'Share'), () => {
        navigator.share({ files: [file] }).catch(() => {});
      }));
    }
    bar.append(button('save', t('ذخیرهٔ تصویر', 'Save image'), () => {
      const link = document.createElement('a');
      link.href = url; link.download = name;
      document.body.append(link); link.click(); link.remove();
    }));
    card.replaceChildren(view, bar);
  }

  function mount(message, id, record) {
    if (message._oxim?.isConnected) return;
    const card = document.createElement('div');
    card.className = 'oxim';
    card._owner = message;
    message._oxim = card;
    message.dataset.oxImg = id;
    message.before(card);
    card.style.alignSelf = getComputedStyle(message).alignSelf;
    if (record) fill(card, record);
    else get(id).then(found => fill(card, found));
  }

  /* Restored messages (chat switch, reload, server history) carry only the marker. */
  function hydrate(message) {
    if (!message.classList.contains('bot') || !message.isConnected) return;
    const raw = message.dataset.src ?? message.textContent;
    const match = MARK.exec(raw || '');
    if (!match) {
      if (message.dataset.oxImg) mount(message, message.dataset.oxImg);
      return;
    }
    message.dataset.orbitRaw = raw;
    if (message.dataset.src != null) message.dataset.src = strip(raw);
    const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode());) {
      if (node.nodeValue.includes('⟦oximg:')) node.nodeValue = strip(node.nodeValue);
    }
    mount(message, match[1]);
  }

  function sweep() {
    log.querySelectorAll('.oxim').forEach(card => {
      const owner = card._owner;
      if (owner && owner.isConnected) {
        /* Hidden (not removed) while the message is animating away, so an undo keeps it. */
        const hidden = owner.classList.contains('obu-gone') || owner.classList.contains('ocx-leave');
        if (card.hidden !== hidden) card.hidden = hidden;
        return;
      }
      if (card._url) URL.revokeObjectURL(card._url);
      if (owner) owner._oxim = null;
      card.remove();
    });
    log.querySelectorAll('.obot-msg.bot').forEach(hydrate);
  }

  new MutationObserver(sweep).observe(log, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  sweep();

  /* Keep the marker out of what is sent to the AI as conversation history.
   * This script loads before the memory bridge, so the bridge's requests pass through here. */
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input?.url || '';
    if (url.startsWith('/api/chat') && typeof init?.body === 'string' && init.body.includes('⟦oximg:')) {
      try {
        const payload = JSON.parse(init.body);
        if (Array.isArray(payload.history)) {
          payload.history = payload.history.map(item => ({ ...item, content: strip(item.content) }));
          init = { ...init, body: JSON.stringify(payload) };
        }
      } catch (_) {}
    }
    return nativeFetch(input, init);
  };

  /* "یه عکس گربه بساز" should create an image even without choosing the Image mode. */
  const NOUN = '(?:عکس|تصویر|نقاشی|پوستر|لوگو)';
  const VERB = '(?:بساز|بکش|طراحی کن|تولید کن|درست کن)(?:ید|ی)?';
  const REQUEST = [
    new RegExp(NOUN + '[^.!?؟\\n]{0,120}?' + VERB + '(?![\\u0600-\\u06FF])'),
    new RegExp('^(?:لطفا|لطفاً)?\\s*' + VERB + '\\s+(?:برام |برای من )?(?:یک |یه )?' + NOUN),
    /^\s*(?:please\s+)?(?:generate|create|draw|make)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo|drawing|poster|logo)\b/i
  ];
  const NOT_REQUEST = /چطور|چگونه|آموزش|راهنما|نمودار|تابع|معادله|کد |برنامه|how (?:do|to|can)/i;

  function intent(prompt, extra) {
    const text = String(prompt || '').trim().replace(/ي/g, 'ی').replace(/ك/g, 'ک');
    if (!extra || !Array.isArray(extra.tools) || extra.tools.length || extra.attachments?.length) return;
    if (text.length > 2048 || NOT_REQUEST.test(text) || !REQUEST.some(pattern => pattern.test(text))) return;
    extra.tools.push('image');
  }

  /* Called right after a successful generation. */
  function attach(message, data, prompt) {
    const id = /^[a-z0-9]{6,32}$/.test(data.imageId || '') ? data.imageId
      : (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).replace(/[^a-z0-9]/g, '');
    let record;
    try {
      record = { id, blob: toBlob(data.image), prompt: String(prompt || '').slice(0, 300), width: data.width, height: data.height, at: Date.now() };
    } catch (error) {
      console.warn('[ORBIT X] generated image could not be decoded:', error?.name);
      return;
    }
    const caption = t('تصویر ساخته شد: ', 'Image created: ') + record.prompt;
    /* The caption is user text: show it literally, never as Markdown. */
    message.textContent = caption;
    message.dataset.fmt = '1';
    message.dataset.src = caption;
    message.dataset.orbitRaw = caption + ' ⟦oximg:' + id + '⟧';
    mount(message, id, record);
    put(record);
    requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  }

  window.OrbitImages = { attach, intent, strip };
})();
