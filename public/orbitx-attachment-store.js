/* ORBIT X — keeps sent files and generated audio visible after refresh, revisit or chat switch.
 * IndexedDB is local to this browser/device; binary data is not placed in localStorage. */
(() => {
  'use strict';
  const panel = document.getElementById('botPanel');
  const log = panel && panel.querySelector('.obot-log');
  const plus = window.OrbitPlus;
  if (!log || !plus || !plus.render || !window.indexedDB) return;

  const DB = 'orbitx-attachments', STORE = 'sent', LIMIT = 200 * 1024 * 1024;
  const chatId = () => String(window.__orbitxCurrentChatId || 'initial-chat');
  const messages = () => [...log.querySelectorAll(':scope>.obot-msg.me:not(.ocx-leave),:scope>.obot-msg.bot:not(.ocx-leave)')];
  const roleOf = node => node?.classList.contains('me') ? 'user' : node?.classList.contains('bot') ? 'assistant' : '';
  const keyOf = node => String(node.dataset.orbitRaw || node.dataset.src || node.textContent || '')
    .replace(/\s+/g, ' ').trim().slice(0, 200);
  const isAudio = value => /^audio\/(?:mpeg|mp3|wav|flac|ogg|mp4|aac)$/i.test(String(value || ''));
  const done = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const warn = error => console.warn('[ORBIT X] attachment history:', String((error && error.name) || 'Error'));

  const opened = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      store.createIndex('chat', 'chat');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  opened.catch(warn);
  const table = async mode => (await opened).transaction(STORE, mode).objectStore(STORE);

  /* Drop records of deleted chats, then the oldest ones above the size limit. */
  async function prune() {
    let chats = null;
    try { chats = JSON.parse(localStorage.getItem('orbitx.bot.chats')); } catch (_) {}
    const alive = Array.isArray(chats) ? new Set(chats.map(c => String(c && c.id)).concat(chatId())) : null;
    const store = await table('readwrite');
    await new Promise((resolve, reject) => {
      const cursor = store.openCursor(null, 'prev');
      let total = 0;
      cursor.onerror = () => reject(cursor.error);
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return resolve();
        const value = row.value;
        const files = Array.isArray(value.files) ? value.files : [];
        const size = files.reduce((sum, f) => sum + String(f.data || '').length, 0);
        const orphan = alive && !alive.has(value.chat) && Date.now() - value.at > 60000;
        if (orphan || total + size > LIMIT) row.delete();
        else total += size;
        row.continue();
      };
    });
  }

  async function remember(msg, extra) {
    if (!msg || !extra || !Array.isArray(extra.attachments) || !extra.attachments.length) return;
    const role = roleOf(msg);
    if (!role) return;

    /* Keep all files sent by the user; for assistant messages, retain generated audio only. */
    const files = role === 'assistant'
      ? extra.attachments.filter(file =>
          isAudio(file && file.type) &&
          typeof file.data === 'string' &&
          /^data:audio\/(?:mpeg|mp3|wav|flac|ogg|mp4|aac);base64,/i.test(file.data))
      : extra.attachments;
    if (!files.length) return;

    const key = keyOf(msg), chat = chatId();
    const nth = messages().filter(node => roleOf(node) === role && keyOf(node) === key).indexOf(msg);
    const record = {
      chat, role, key, nth: Math.max(0, nth), at: Date.now(),
      tools: Array.isArray(extra.tools) ? [...extra.tools] : [],
      files: files.map(file => ({
        name: file.name, type: file.type, size: file.size, data: file.data
      }))
    };
    await done((await table('readwrite')).add(record));
  }


  const AUDIO_FILE_EXT = /\.(?:mp3|mpga|mpeg|m4a|wav|flac|ogg|oga|opus|aac|aiff?|webm)$/i;
  const IMAGE_FILE_EXT = /\.(?:png|jpe?g|webp|gif|bmp|heic|heif)$/i;
  const isAudioFile = file => /^audio\//i.test(String(file?.type || '')) ||
    AUDIO_FILE_EXT.test(String(file?.name || '')) || /^data:audio\//i.test(String(file?.data || ''));
  const isImageFile = file => /^image\//i.test(String(file?.type || '')) ||
    IMAGE_FILE_EXT.test(String(file?.name || ''));
  const encodedBytes = match => {
    const value = match[2], padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor(value.length * 3 / 4) - padding);
  };

  /* Resolve only files from the active chat. The cursor walks newest-first and
     stops at the first matching original message, avoiding a full 200 MB read. */
  async function findLatestForFollowUp(options = {}) {
    const chat = chatId();
    if (!chat) return null;
    const mode = ['audio', 'image', 'document'].includes(options.kind) ? options.kind : 'any';
    const filename = String(options.filename || '').trim().toLocaleLowerCase().slice(0, 100);
    const maxFiles = mode === 'audio' ? 1 : mode === 'image' ? 3 : 4;
    const maxTotalBytes = 15 * 1024 * 1024;
    const source = (await table('readonly')).index('chat');

    return await new Promise((resolve, reject) => {
      let scanned = 0;
      const request = source.openCursor(chat, 'prev');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor || scanned >= 80 || chat !== chatId()) return resolve(null);
        scanned++;
        const record = cursor.value;
        const originalFiles = Array.isArray(record?.files) ? record.files : [];
        let candidates = originalFiles.filter(file => {
          if (!file || typeof file.data !== 'string') return false;
          const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(file.data);
          if (!match) return false;
          if (filename && !String(file.name || '').toLocaleLowerCase().includes(filename)) return false;
          if (mode === 'audio' && !isAudioFile(file)) return false;
          if (mode === 'image' && !isImageFile(file)) return false;
          if (mode === 'document' && (isAudioFile(file) || isImageFile(file))) return false;
          return true;
        });
        if (candidates.length) {
          if (mode === 'audio') candidates = candidates.slice(0, 1);
          else candidates = candidates.slice(0, maxFiles);
          const files = [];
          let totalBytes = 0;
          for (const file of candidates) {
            const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(file.data);
            if (!match) continue;
            const size = Number(file.size) > 0 ? Number(file.size) : encodedBytes(match);
            if (!Number.isFinite(size) || size <= 0 || size > 8 * 1024 * 1024) continue;
            if (totalBytes + size > maxTotalBytes) break;
            totalBytes += size;
            files.push({
              name: String(file.name || 'conversation-attachment').slice(0, 180),
              type: String(file.type || match[1]).slice(0, 100),
              size,
              data: file.data
            });
          }
          if (files.length && chat === chatId()) {
            return resolve({
              role: record.role === 'assistant' ? 'assistant' : 'user',
              message: String(record.key || '').slice(0, 200),
              at: Number(record.at) || 0,
              files
            });
          }
        }
        cursor.continue();
      };
    });
  }

  window.ORBITX_ATTACHMENT_HISTORY = Object.freeze({ findLatestForFollowUp });

  let running = false, again = false;
  async function restore() {
    if (running) { again = true; return; }
    running = true;
    try {
      const chat = chatId();
      const bare = messages().filter(node =>
        !(node.previousElementSibling && node.previousElementSibling.classList.contains('op-sent')));
      if (chat && bare.length) {
        const records = await done((await table('readonly')).index('chat').getAll(chat));
        if (chat === chatId()) {
          const all = messages();
          for (const record of records) {
            const role = record.role === 'assistant' ? 'assistant' : 'user';
            const matches = all.filter(node => roleOf(node) === role && keyOf(node) === record.key);
            const node = matches[Number.isInteger(record.nth) ? record.nth : 0];
            if (!node || !node.isConnected) continue;
            if (node.previousElementSibling && node.previousElementSibling.classList.contains('op-sent')) continue;
            if (!Array.isArray(record.files) || !record.files.length) continue;
            plus.render(node, {
              attachments: record.files,
              tools: Array.isArray(record.tools) ? record.tools : []
            });
          }
        }
      }
    } catch (error) { warn(error); }
    running = false;
    if (again) { again = false; schedule(); }
  }

  let timer = 0;
  function schedule() { clearTimeout(timer); timer = setTimeout(restore, 80); }

  const show = plus.show;
  if (typeof show === 'function') {
    plus.show = function (msg, extra) {
      const result = show.apply(this, arguments);
      remember(msg, extra).catch(warn);
      return result;
    };
  }

  new MutationObserver(records => {
    if (records.some(record => [...record.addedNodes].some(node =>
      node.nodeType === 1 && node.matches?.('.obot-msg.me,.obot-msg.bot')))) schedule();
  }).observe(log, { childList: true });

  schedule();
  setTimeout(() => prune().catch(warn), 4000);
})();