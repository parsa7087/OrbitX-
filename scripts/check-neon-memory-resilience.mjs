import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createMemoryStore, toNeonPooledConnectionString, isNeonPooledConnectionString } from '../src/memory.js';

const direct = 'postgresql://example:example@ep-test-endpoint.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
const pooled = toNeonPooledConnectionString(direct);
assert.match(pooled, /@ep-test-endpoint-pooler\.us-east-2\.aws\.neon\.tech\//);
assert.equal(toNeonPooledConnectionString(pooled), pooled, 'pooled host conversion must be idempotent');
assert.equal(toNeonPooledConnectionString('postgresql://example:example@db.example.com/app'), 'postgresql://example:example@db.example.com/app');
assert.equal(toNeonPooledConnectionString('not-a-valid-url'), 'not-a-valid-url');
assert.equal(isNeonPooledConnectionString(pooled), true);
assert.equal(isNeonPooledConnectionString(direct), false);

let instance;
class FakePool {
  constructor(options) {
    this.options = options;
    this.failuresRemaining = 1;
    this.queryCount = 0;
    this.queries = [];
    this.listeners = {};
    instance = this;
  }
  on(event, callback) { this.listeners[event] = callback; }
  async query(sql, values = []) {
    this.queryCount++;
    this.queries.push(String(sql || '') + ' ' + JSON.stringify(values));
    if (this.failuresRemaining > 0) {
      this.failuresRemaining--;
      const error = new Error('Connection terminated due to connection timeout');
      error.code = 'ETIMEDOUT';
      throw error;
    }
    if (String(sql || '').includes('SELECT 1 FROM orbitx_memory_deleted_conversations')) {
      return { rows: this.deleted ? [{}] : [], rowCount: this.deleted ? 1 : 0 };
    }
    return { rows: [], rowCount: 0 };
  }
  async connect() {
    const pool = this;
    return {
      async query(sql, values = []) {
        const statement = String(sql || '');
        pool.queries.push(statement + ' ' + JSON.stringify(values));
        if (statement.includes('SELECT 1 FROM orbitx_memory_deleted_conversations')) {
          return { rows: pool.deleted ? [{}] : [], rowCount: pool.deleted ? 1 : 0 };
        }
        if (statement.includes('SELECT 1 FROM orbitx_memory_imports')) {
          return { rows: pool.imported ? [{}] : [], rowCount: pool.imported ? 1 : 0 };
        }
        if (statement.startsWith('INSERT INTO orbitx_memory_imports')) {
          pool.imported = true; return { rows: [], rowCount: 1 };
        }
        if (statement.startsWith('INSERT INTO orbitx_memory_deleted_conversations')) {
          pool.deleted = true; return { rows: [], rowCount: 1 };
        }
        if (statement.startsWith('DELETE FROM orbitx_memory_deleted_conversations')) {
          pool.deleted = false; return { rows: [], rowCount: 1 };
        }
        if (statement.startsWith('SELECT title FROM orbitx_memory_conversations')) {
          return { rows: [{ title: 'Saved test chat' }], rowCount: 1 };
        }
        if (statement.startsWith('SELECT role,content FROM orbitx_memory_messages')) {
          return { rows: [{ role: 'user', content: 'Test message' }], rowCount: 1 };
        }
        if (statement.startsWith('SELECT 1 FROM orbitx_memory_conversations WHERE id=$1')) {
          return { rows: [{}], rowCount: 1 };
        }
        if (statement.includes('INSERT INTO orbitx_memory_messages') && statement.includes('RETURNING id')) {
          return { rows: [{ id: '42' }], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      },
      release() {}
    };
  }
}


const originalPgssl = process.env.PGSSL;
let strictTlsInstance;
class StrictTlsPool extends FakePool {
  constructor(options) {
    super(options);
    strictTlsInstance = this;
  }
}
try {
  process.env.PGSSL = 'true';
  createMemoryStore({
    databaseUrl: direct,
    secret: 'test-only-secret',
    poolFactory: StrictTlsPool
  });
  assert.equal(
    strictTlsInstance.options.ssl,
    undefined,
    'PGSSL must not disable PostgreSQL TLS certificate verification'
  );
  assert.match(
    strictTlsInstance.options.connectionString,
    /sslmode=verify-full/,
    'Neon connections must retain full certificate and hostname verification'
  );
} finally {
  if (originalPgssl === undefined) delete process.env.PGSSL;
  else process.env.PGSSL = originalPgssl;
}

const store = createMemoryStore({
  databaseUrl: direct,
  secret: 'test-only-secret',
  poolFactory: FakePool
});
assert.equal(store.enabled, true);
assert.equal(store.usesPooledEndpoint, true);
assert.equal(store.ready, false);
assert.equal(instance.options.connectionTimeoutMillis, 10000, 'connection timeout must allow Neon cold-start latency');
assert.equal(instance.options.max, 5, 'the application pool must stay bounded');
assert.match(instance.options.connectionString, /-pooler\./);
assert.equal(typeof instance.listeners.error, 'function', 'idle pool errors must be handled');

await Promise.all([store.init(), store.init()]);
assert.equal(instance.queryCount, 2, 'concurrent initialization calls must share one retry sequence');
assert.equal(store.ready, true);
await store.init();
assert.equal(instance.queryCount, 2, 'successful schema initialization must be cached');
assert.deepEqual(await store.listConversations('00000000-0000-4000-8000-000000000001'), [], 'conversation listing should return an empty collection when no rows exist');
assert.ok(instance.queries.some(sql => sql.includes('GROUP BY c.id') && sql.includes('orbitx_memory_messages')), 'conversation listing must be scoped through stored messages');
instance.deleted = false;
const userId = '00000000-0000-4000-8000-000000000001';
const conversationId = '00000000-0000-4000-8000-000000000002';
const snapshot = await store.deleteConversation(userId, conversationId);
assert.equal(snapshot.title, 'Saved test chat', 'delete must return a snapshot for the Undo action');
assert.equal(snapshot.messages[0].content, 'Test message', 'delete must preserve the message snapshot for Undo');
await assert.rejects(
  store.saveMessage(userId, conversationId, 'user', 'late write'),
  error => error.code === 'ORBITX_CONVERSATION_DELETED',
  'a delayed write must not recreate a deleted conversation'
);
assert.equal(await store.restoreDeletedConversation(userId, conversationId, 'Saved test chat', [{ role: 'user', content: 'Test message' }]), true);
assert.equal(instance.deleted, false, 'Undo must clear the deletion tombstone');
assert.equal(await store.saveMessage(userId, conversationId, 'user', 'after undo'), 42, 'a restored conversation must accept new messages');
assert.ok(instance.queries.some(sql => sql.includes('pg_advisory_xact_lock')), 'conversation writes and deletes must share a transaction lock');
instance.deleted = true;
assert.equal(await store.isConversationDeleted(userId, conversationId), true, 'server must read the durable deletion tombstone');
const writesBeforeBootstrap = instance.queries.filter(sql => sql.includes('INSERT INTO orbitx_memory_messages')).length;
const bootstrapResult = await store.bootstrap(
  { headers: { cookie: '' }, body: { conversationId, history: [{ role: 'user', content: 'must not be resurrected' }] } },
  { setHeader() {} }
);
assert.equal(bootstrapResult.conversationReplaced, true, 'bootstrap must detect a tombstoned active ID');
assert.match(bootstrapResult.conversationId, /^[0-9a-f-]{36}$/i);
assert.notEqual(bootstrapResult.conversationId, conversationId, 'bootstrap must issue a new UUID for the active session');
assert.equal(instance.queries.filter(sql => sql.includes('INSERT INTO orbitx_memory_messages')).length, writesBeforeBootstrap,
  'bootstrap must never import stale local history into a deleted conversation');
const conversationWritesBeforeContext = instance.queries.filter(sql => sql.startsWith('INSERT INTO orbitx_memory_conversations')).length;
await store.loadContext(userId, conversationId, 'test query', [{ role: 'user', content: 'late local copy' }]);
assert.equal(instance.queries.filter(sql => sql.startsWith('INSERT INTO orbitx_memory_conversations')).length, conversationWritesBeforeContext,
  'context fallback must not recreate a tombstoned conversation');
assert.ok(instance.queries.filter(sql => sql.includes('BEGIN')).length >= 3,
  'delete, restore, and context/history operations must use explicit transactions');
instance.deleted = false;
instance.imported = false;
const importedConversationId = '00000000-0000-4000-8000-000000000003';
const importResult = await store.bootstrap(
  { headers: { cookie: '' }, body: { conversationId: importedConversationId, history: [{ role: 'user', content: 'safe import test' }] } },
  { setHeader() {} }
);
assert.equal(importResult.conversationReplaced, false, 'a non-deleted conversation may retain its ID during bootstrap');
assert.equal(instance.imported, true, 'initial history import must complete its one-time marker in the same transaction');
assert.ok(instance.queries.some(sql => sql.includes('orbitx-history-import-lock')),
  'history import must coordinate concurrent browser tabs');
const serverSource = await readFile(new URL('../server.js', import.meta.url), 'utf8');
assert.ok(serverSource.includes("app.get('/api/memory/conversations'"), 'authenticated conversation-list endpoint is missing');
assert.ok(serverSource.includes('memory.listConversations(userId, 120)'), 'conversation-list route must use the signed-in identity');

let failedInstance;
class RecoveringPool extends FakePool {
  constructor(options) {
    super(options);
    this.failuresRemaining = 3;
    failedInstance = this;
  }
}
const recoveringStore = createMemoryStore({
  databaseUrl: direct,
  secret: 'test-only-secret',
  poolFactory: RecoveringPool
});
await assert.rejects(recoveringStore.init(), /connection timeout/);
assert.equal(failedInstance.queryCount, 3, 'transient failure should use the bounded retry budget');
assert.equal(recoveringStore.ready, false);
await recoveringStore.init();
assert.equal(failedInstance.queryCount, 4, 'a later call must retry after the previous init promise rejects');
assert.equal(recoveringStore.ready, true);

// A signed browser identity cookie must resolve to the same user UUID after a
// server/MemoryStore restart, provided MEMORY_SECRET remains stable.
const firstIdentityStore = createMemoryStore({
  databaseUrl: direct,
  secret: 'stable-cookie-test-secret',
  poolFactory: FakePool
});
const firstIdentityPool = instance;
await firstIdentityStore.init();
let setCookieHeader = '';
await firstIdentityStore.bootstrap(
  { headers: { cookie: '' }, body: { conversationId: '00000000-0000-4000-8000-000000000010', history: [] } },
  { setHeader(name, value) { if (name === 'Set-Cookie') setCookieHeader = value; } }
);
assert.ok(setCookieHeader.includes('orbitx_memory='), 'first bootstrap must issue the signed persistent user cookie');
const cookiePair = setCookieHeader.split(';')[0];
const firstUserInsert = firstIdentityPool.queries.find(sql => sql.startsWith('INSERT INTO orbitx_memory_users(id)'));
const firstUserId = JSON.parse(firstUserInsert.slice(firstUserInsert.indexOf('[')))[0];
const restartedIdentityStore = createMemoryStore({
  databaseUrl: direct,
  secret: 'stable-cookie-test-secret',
  poolFactory: FakePool
});
const restartedIdentityPool = instance;
await restartedIdentityStore.init();
await restartedIdentityStore.bootstrap(
  { headers: { cookie: cookiePair }, body: { conversationId: '00000000-0000-4000-8000-000000000011', history: [] } },
  { setHeader() { throw new Error('valid cookie must not be replaced after restart'); } }
);
const restartedUserInsert = restartedIdentityPool.queries.find(sql => sql.startsWith('INSERT INTO orbitx_memory_users(id)'));
const restartedUserId = JSON.parse(restartedUserInsert.slice(restartedUserInsert.indexOf('[')))[0];
assert.equal(restartedUserId, firstUserId, 'signed user identity must remain stable across server restarts');

console.log('Neon resilience checks passed: pooled URL, tombstone rebinding, locked history import/context, stable identity across restart, transient retry, and recovery after failed init.');
