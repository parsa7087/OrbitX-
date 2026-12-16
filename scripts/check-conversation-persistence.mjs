import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
const bridge = await readFile(new URL('../public/orbitx-memory-bridge-v1428.js', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const memoryStore = await readFile(new URL('../memory.js', import.meta.url), 'utf8');
const historyUi = await readFile(new URL('../public/orbitx-v1495-parts/part-063.txt', import.meta.url), 'utf8');

assert.ok(server.includes("app.post('/api/memory/bootstrap'"));
assert.ok(server.includes("app.delete('/api/memory/conversation/:conversationId'"), 'server must delete one owned conversation');
assert.ok(server.includes("app.post('/api/memory/conversation/:conversationId/restore'"), 'server must support undo of per-conversation deletion');
assert.ok(server.includes('memory.deleteConversation(userId, conversationId)'), 'delete endpoint must delete in the authenticated user scope');
assert.ok(server.includes('memory.restoreDeletedConversation(userId, conversationId'), 'undo endpoint must restore in the authenticated user scope');
assert.ok(memoryStore.includes('orbitx_memory_deleted_conversations'), 'deleted conversation tombstones must block delayed writes');
assert.ok(memoryStore.includes('pg_advisory_xact_lock'), 'delete and message writes must serialize per conversation');
assert.ok(historyUi.includes('await deleteRemote(c.id,c)'), 'single chat deletion must await persistent server deletion');
assert.ok(historyUi.includes('Promise.allSettled(items.map(chat=>deleteRemote(chat.id,chat)))'), 'bulk deletion must account for each remote result independently');
assert.ok(historyUi.includes('const deletedIds=new Set(deletedItems.map(c=>c.id))'), 'bulk deletion must remove only chats actually deleted on the server');
assert.ok(historyUi.includes('failedItems.length'), 'bulk deletion must report partial failures');
const deleteHelperMatch = historyUi.match(/async function settleDeleteResults\(items,deleteRemote\)\{[\s\S]*?\n\}/);
assert.ok(deleteHelperMatch, 'bulk delete result helper must be present for isolated testing');
const settleDeleteResults = vm.runInNewContext('(' + deleteHelperMatch[0] + ')');
const bulkFixtures = [{ id: 'deleted' }, { id: 'failed' }, { id: 'rejected' }];
const bulkOutcome = await settleDeleteResults(bulkFixtures, async id => {
  if (id === 'rejected') throw new Error('simulated network failure');
  return id === 'deleted';
});
assert.equal(bulkOutcome.deleted.length, 1, 'only successful remote deletions may enter the local removal set');
assert.equal(bulkOutcome.deleted[0].id, 'deleted');
assert.equal(bulkOutcome.failed.length, 2, 'false responses and rejected requests must both remain visible');
assert.equal(bulkOutcome.failed[0].id, 'failed');
assert.equal(bulkOutcome.failed[1].id, 'rejected');
const allFailed = await settleDeleteResults(bulkFixtures, async () => false);
assert.equal(allFailed.deleted.length, 0, 'when all remote deletes fail, nothing may be removed locally');
assert.equal(allFailed.failed.length, bulkFixtures.length);
assert.ok(historyUi.includes('items.map(c=>deleteRemote(c.id,c))'), 'bulk deletion must delete every selected conversation on the server');
assert.ok(historyUi.includes('restoreRemote(chat.id,chat)'), 'undo must restore each deleted conversation on the server');
assert.ok(server.includes("res.set('Cache-Control', 'no-store');\n  try { res.json(await memory.bootstrap(req, res)); }"),
  'bootstrap must establish an uncached identity handshake');
assert.ok(bridge.includes("nativeFetch('/api/memory/bootstrap'"), 'browser must establish identity before history reads');
assert.ok(bridge.includes('await identityReady;'), 'history and chat requests must wait for the identity handshake');
assert.ok(bridge.includes('restoreSequence++'), 'a new chat request must invalidate a stale restore response');
assert.ok(bridge.includes('requestedId!==conversationId'), 'stale history responses must never overwrite the active chat');
assert.ok(bridge.includes('deleteConversation,restoreDeletedConversation,clear'), 'bridge must expose durable per-conversation delete and undo operations');
assert.ok(bridge.includes("method:'DELETE'"), 'per-conversation deletion must reach the server');
assert.ok(bridge.includes("'/restore'"), 'undo must restore the deleted server conversation');
assert.ok(bridge.includes('deletedIds.has'), 'deleted conversations must be excluded from stale server-list restores');
assert.ok(bridge.indexOf('await identityReady;') < bridge.indexOf("nativeFetch('/api/memory/conversations'"),
  'conversation list must wait for the signed identity cookie');

for (const [index, start] of [
  "app.post('/api/chat', chatLimiter",
  "app.post('/api/chat/cloudflare', cloudflareChatLimiter",
  "app.post('/api/chat/gapgpt', gapgptChatLimiter"
].entries()) {
  const begin = server.indexOf(start);
  assert.notEqual(begin, -1, 'missing chat route '+index);
  const nextRoute = server.indexOf("\napp.", begin + start.length);
  const route = server.slice(begin, nextRoute === -1 ? server.length : nextRoute);
  assert.ok(route.includes('const memoryReadyTask = (async () =>'), 'route '+index+' must initialize memory separately');
  assert.ok(route.includes('const contextTask = memoryReadyTask.then('), 'route '+index+' must separate optional context reads from durable writes');
  assert.ok(route.includes('contextTask.catch(() => null)'), 'route '+index+' must persist user messages even when context retrieval fails');
  assert.ok(route.includes('memoryPersisted = await persistenceTask;'), 'route '+index+' must await persistence before reporting completion');
  assert.ok(route.includes('memory: { persistent: memoryPersisted }'), 'route '+index+' must report actual persistence state');
  assert.ok(!route.includes('void persistenceTask;'), 'route '+index+' must not detach assistant persistence');
  assert.ok(!route.includes('persistenceTimer'), 'route '+index+' must not return before durable writes finish');
}
assert.equal((server.match(/const memoryReadyTask = \(async \(\) => \{/g)||[]).length,3,
  'all three providers must use the durable bootstrap pattern');
assert.ok(packageJson.scripts.check.includes('scripts/check-conversation-persistence.mjs'),
  'durability regression check must run in the standard check pipeline');
console.log('Conversation persistence checks passed: identity handshake, stale-restore guard, and durable writes across all chat providers.');
