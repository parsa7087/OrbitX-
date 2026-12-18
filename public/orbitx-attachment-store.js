/* ORBIT X — keeps the files and photos a user sent visible after refresh, revisit or chat switch.
 * Storage is IndexedDB on this device only (data URLs are far too large for localStorage). */
(() => {
  'use strict';
  const panel = document.getElementById('botPanel');
  const log = panel && panel.querySelector('.obot-log');
  const plus = window.OrbitPlus;
  if (!log || !plus || !plus.render || !window.indexedDB) return;

  const DB = 'orbitx-attachments', STORE = 'sent', LIMIT = 200 * 1024 * 1024;
  const chatId = () => String(window.__orbitxCurrentChatId || '');
  const keyOf = node => String(node.dataset.orbitRaw || node.dataset.src || node.textContent || '')
    .replace(/\s+/g, ' ').trim().slice(0, 200);
  const mine = () => [...log.querySelectorAll(':scope>.obot-msg.me:not(.ocx-leave)')];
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
    const found = [];
    await new Promise((resolve, reject) => {
      const cursor = store.openCursor(null, 'prev');
      let total = 0;
      cursor.onerror = () => reject(cursor.error);
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return resolve(found);
        const value = row.value;
        const size = value.files.reduce((sum, f) => sum + String(f.data || '').length, 0);
        const orphan = alive && !alive.has(value.chat) && Date.now() - value.at > 60000;
        if (orphan || total + size > LIMIT) row.delete(); else total += size;
        row.continue();
      };
    });
  }

  async function remember(msg, extra) {
    if (!msg || !extra || !extra.attachments || !extra.attachments.length) return;
    const key = keyOf(msg), chat = chatId();
    /* Position among messages with the same text, so repeated captions stay apart. */
    const nth = mine().filter(node => keyOf(node) === key).indexOf(msg);
    const record = {
      chat, key, nth: Math.max(0, nth), at: Date.now(), tools: [...(extra.tools || [])],
      files: extra.attachments.map(f => ({ name: f.name, type: f.type, size: f.size, data: f.data }))
    };
    await done((await table('readwrite')).add(record));
  }

  let running = false, again = false;
  async function restore() {
    if (running) { again = true; return; }
    running = true;
    try {
      const chat = chatId();
      const bare = mine().filter(node => !(node.previousElementSibling && node.previousElementSibling.classList.contains('op-sent')));
      if (chat && bare.length) {
        const records = await done((await table('readonly')).index('chat').getAll(chat));
        if (chat === chatId()) {
          const all = mine();
          for (const record of records) {
            const node = all.filter(n => keyOf(n) === record.key)[record.nth];
            if (!node || !node.isConnected) continue;
            if (node.previousElementSibling && node.previousElementSibling.classList.contains('op-sent')) continue;
            plus.render(node, { attachments: record.files, tools: record.tools });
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
  plus.show = function (msg, extra) {
    const result = show.apply(this, arguments);
    remember(msg, extra).catch(warn);
    return result;
  };

  new MutationObserver(records => {
    if (records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && n.classList.contains('obot-msg') && n.classList.contains('me')))) schedule();
  }).observe(log, { childList: true });

  schedule();
  setTimeout(() => prune().catch(warn), 4000);
})();
