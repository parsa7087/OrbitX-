import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
const bridge = await readFile(new URL('../public/orbitx-memory-bridge-v1428.js', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const memoryStore = await readFile(new URL('../src/memory.js', import.meta.url), 'utf8');
const historyUi = await readFile(new URL('../client/parts/v1495/part-063.txt', import.meta.url), 'utf8');
const chatUi = await readFile(new URL('../client/parts/v1495/part-062.txt', import.meta.url), 'utf8');

assert.ok(server.includes("app.post('/api/memory/bootstrap'"));
assert.ok(server.includes("app.delete('/api/memory/conversation/:conversationId'"), 'server must delete one owned conversation');
assert.ok(server.includes("app.post('/api/memory/conversation/:conversationId/restore'"), 'server must support undo of per-conversation deletion');
assert.ok(server.includes('memory.deleteConversation(userId, conversationId)'), 'delete endpoint must delete in the authenticated user scope');
assert.ok(server.includes('memory.restoreDeletedConversation(userId, conversationId'), 'undo endpoint must restore in the authenticated user scope');
assert.ok(memoryStore.includes('orbitx_memory_deleted_conversations'), 'deleted conversation tombstones must block delayed writes');
assert.ok(memoryStore.includes('pg_advisory_xact_lock'), 'delete and message writes must serialize per conversation');
const importStart=memoryStore.indexOf('async function importHistory(');
const importEnd=memoryStore.indexOf('function queryTerms(',importStart);
const importBlock=memoryStore.slice(importStart,importEnd);
assert.ok(importBlock.includes('withConversationLock(userId, conversationId'), 'one-time browser history import must share the conversation transaction lock');
assert.ok(importBlock.includes('orbitx-history-import-lock'), 'browser history imports must serialize across tabs for the same identity');
assert.ok(importBlock.includes('orbitx_memory_deleted_conversations'), 'history import must recheck tombstones inside its transaction');
const contextStart=memoryStore.indexOf('async function loadContext(');
const contextEnd=memoryStore.indexOf('async function withConversationLock(',contextStart);
const contextBlock=memoryStore.slice(contextStart,contextEnd);
assert.ok(contextBlock.includes('withConversationLock(userId, conversationId'), 'context fallback must use the same transaction lock as deletion');
assert.ok(contextBlock.includes('if (deleted.rowCount) return { rows: [], skippedDeleted: true }'), 'context fallback must not recreate a deleted chat');
assert.ok(contextBlock.includes('SELECT role,content FROM orbitx_memory_messages WHERE user_id=$1 AND conversation_id=$2 ORDER BY id DESC LIMIT 10'), 'context fallback must recheck for a concurrent message save after locking');
assert.equal((server.match(/conversationWasReplaced \? \[\] : history/g)||[]).length,4,
  'all four AI provider routes must discard stale local history when the server rebinds a deleted ID');
assert.equal((server.match(/if \(await memory\.isConversationDeleted\(userId, conversationId\)\)/g)||[]).length,6,
  'four AI provider routes, the provider-independent file-analysis route, and the Gemini voice transcript route must check tombstones');
assert.ok(memoryStore.includes('conversationReplaced'), 'bootstrap must provide a fresh server conversation ID after a tombstone');
assert.ok(memoryStore.includes('isConversationDeleted'), 'the server must be able to detect tombstoned conversation IDs');
assert.ok(server.includes('memory.isConversationDeleted(userId, conversationId)'), 'conversation restore and chat routes must verify tombstone state');

const cloudflareStart = server.indexOf("app.post('/api/chat/cloudflare'");
const cloudflareEnd = server.indexOf("app.post('/api/chat/gemini'", cloudflareStart);
const cloudflareRoute = server.slice(cloudflareStart, cloudflareEnd);
assert.ok(cloudflareRoute.includes('let conversationId ='), 'Cloudflare must be able to rebind a tombstoned conversation ID');
assert.ok(cloudflareRoute.includes('conversationId = randomUUID()'), 'Cloudflare must assign a fresh UUID after a tombstone');
const gapgptStart = server.indexOf("app.post('/api/chat/gapgpt'");
const gapgptEnd = server.indexOf('mountOrbitPages(app', gapgptStart);
const gapgptRoute = server.slice(gapgptStart, gapgptEnd);
assert.ok(gapgptRoute.includes('let conversationId ='), 'GapGPT must be able to rebind a tombstoned conversation ID');
assert.ok(gapgptRoute.includes('conversationId = randomUUID()'), 'GapGPT must assign a fresh UUID after a tombstone');
const fileLimiterStart = server.indexOf('const chatFileLimiter = rateLimit({');
const fileLimiterEnd = server.indexOf('});', fileLimiterStart);
const fileLimiter = server.slice(fileLimiterStart, fileLimiterEnd);
assert.ok(fileLimiter.includes("req.method !== 'POST'"), 'the file-analysis limiter must skip non-POST requests');
assert.ok(fileLimiter.includes('!FILE_ANALYSIS_CHAT_PATHS.has('), 'the file-analysis limiter must skip unrelated chat routes');
assert.ok(fileLimiter.includes('req.body?.attachments === undefined'), 'the file-analysis limiter must skip ordinary text chats');
assert.ok(fileLimiter.includes('req.body.attachments.length === 0'), 'the file-analysis limiter must skip chats without attachments');
assert.ok(server.includes('X-ORBITX-Conversation-ID'), 'chat routes must return a replacement ID when a stale client sends a deleted ID');
assert.ok(bridge.indexOf('let deletedIds=readDeleted()') < bridge.indexOf('let conversationId=uuidFor(appChatId)'), 'deleted IDs must be loaded before the initial conversation ID is resolved');
assert.ok(bridge.includes('const resolveConversationId='), 'bridge must use the testable deleted-ID-safe resolver');
assert.ok(bridge.includes('const target=uuidFor(appId,true)'), 'delete and undo must be allowed to address the original tombstoned ID');
assert.ok(bridge.includes('payload.conversationReplaced'), 'browser bootstrap must consume the server replacement ID');
assert.ok(bridge.includes('if(payload?.deleted)'), 'restoring a server-deleted chat must rebind rather than reuse its ID');
const resolverStart=bridge.indexOf('const resolveConversationId=');
const resolverEnd=bridge.indexOf(' const uuidFor=',resolverStart);
assert.ok(resolverStart>=0&&resolverEnd>resolverStart, 'conversation ID resolver source must be extractable');
const resolverExpression=bridge.slice(resolverStart+'const resolveConversationId='.length,resolverEnd).trim().replace(/;$/,'');
const resolveConversationId=vm.runInNewContext('('+resolverExpression+')',{validUUID:value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)});
const deletedId='00000000-0000-4000-8000-000000000001';
const replacementId='00000000-0000-4000-8000-000000000002';
const mapping={'active-tab':deletedId},tombstones=new Set([deletedId]);
const rebound=resolveConversationId('active-tab',mapping,tombstones,()=>replacementId);
assert.equal(rebound.id,replacementId, 'a deleted active ID must be replaced with a fresh UUID');
assert.equal(mapping['active-tab'],replacementId, 'the replacement must be persisted under the same app chat key');
assert.equal(resolveConversationId('active-tab',mapping,tombstones,()=>{throw new Error('must reuse stable mapped ID');}).id,replacementId, 'a rebound ID must remain stable across reloads');
const uuidMapping={};
assert.equal(resolveConversationId(deletedId,uuidMapping,tombstones,()=>replacementId).id,replacementId, 'a UUID-shaped app ID must also be rebound when tombstoned');
assert.equal(uuidMapping[deletedId],replacementId);
assert.equal(resolveConversationId('active-tab',{'active-tab':deletedId},tombstones,()=>replacementId,true).id,deletedId, 'delete and undo operations must retain access to the original tombstoned ID');
assert.ok(historyUi.includes('await deleteRemote(c.id,c)'), 'single chat deletion must await persistent server deletion');
assert.ok(chatUi.includes('let turning=false,queuedSwap=null;'), 'chat switches requested during the transition must be queued instead of silently discarded');
assert.ok(chatUi.includes('const finalBuild=pending?pending.build:build;')&&chatUi.includes('const finalKind=pending?pending.kind:kind;'), 'the latest selected conversation must be rendered after an in-progress transition');
assert.ok(chatUi.includes("if(turning){queuedSwap={build,kind:swapKind};swapKind='new';return;}"), 'rapid conversation changes must preserve the latest requested destination and transition kind');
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
assert.ok(historyUi.includes('settleDeleteResults(items,deleteRemote)'), 'bulk deletion must await every selected server deletion');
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
  "app.post('/api/chat/gemini', geminiChatLimiter",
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
assert.equal((server.match(/const memoryReadyTask = \(async \(\) => \{/g)||[]).length,4,
  'all four providers must use the durable bootstrap pattern');
assert.ok(packageJson.scripts.check.includes('scripts/check-conversation-persistence.mjs'),
  'durability regression check must run in the standard check pipeline');
console.log('Conversation persistence checks passed: identity handshake, tombstone-safe ID rebinding, delete/undo, stale-restore guard, and durable writes across all chat providers.');
