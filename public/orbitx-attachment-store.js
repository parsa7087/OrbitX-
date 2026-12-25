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