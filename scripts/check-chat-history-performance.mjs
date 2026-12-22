import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const renderer = await readFile(new URL('../public/orbitx-message-renderer.js', import.meta.url), 'utf8');
const history = await readFile(new URL('../client/parts/v1495/part-062.txt', import.meta.url), 'utf8');
const restore = await readFile(new URL('../client/parts/v1495/part-063.txt', import.meta.url), 'utf8');
const pageHead = await readFile(new URL('../client/parts/v1428/part-005.txt', import.meta.url), 'utf8');
const pages = await readFile(new URL('../src/pages.js', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

const start = renderer.indexOf('// ORBITX-CHAT-RENDER-QUEUE-BEGIN');
const end = renderer.indexOf('// ORBITX-CHAT-RENDER-QUEUE-END', start);
assert.ok(start >= 0 && end > start, 'the incremental render scheduler must be present and testable');
const schedulerSource = renderer.slice(start, end);

let clock = 0;
const frames = [];
const rendered = [];
const sandbox = {
  document: { hidden: true },
  md: {},
  pendingRenders: new Map(),
  renderQueue: new Map(),
  renderQueueScheduled: false,
  RENDER_BATCH_LIMIT: 2,
  RENDER_FRAME_BUDGET_MS: 7,
  RENDER_SCAN_LIMIT: 16,
  performance: { now() { return clock; } },
  nextFrame(callback) { frames.push(callback); return frames.length; },
  renderedDOMIntact() { return false; },
  render(node, raw, force) {
    rendered.push({ id: node.id, raw, force });
    clock += 1;
    return true;
  }
};
vm.runInNewContext(schedulerSource + '\n' +
  'globalThis.__scheduler = { queueRender, scheduleRenderQueue, cancelQueuedRenders };',
  sandbox, { filename: 'orbitx-chat-render-queue.js' });

let documentPositionComparisons = 0;
const makeNode = (id, index) => ({
  id,
  index,
  isConnected: true,
  dataset: {},
  compareDocumentPosition(other) {
    documentPositionComparisons++;
    if (this.index < other.index) return 4; // other follows this node
    if (this.index > other.index) return 2; // other precedes this node
    return 0;
  }
});

// Hidden tabs queue work without consuming frames; opening the tab resumes it.
const nodes = [0, 1, 2, 3].map(i => makeNode('message-' + i, i));
nodes.slice().reverse().forEach(node => sandbox.__scheduler.queueRender(node, 'raw-' + node.id));
assert.equal(frames.length, 0, 'hidden tabs must not spend time rendering history');
sandbox.document.hidden = false;
sandbox.__scheduler.scheduleRenderQueue();
assert.equal(frames.length, 1, 'visible history should schedule a frame');

frames.shift()();
assert.deepEqual(rendered.map(item => item.id), ['message-3', 'message-2'],
  'the newest messages should be rendered first');
assert.equal(rendered.length, 2, 'at most two messages should render in one frame');
assert.equal(documentPositionComparisons, 0, 'draining a frame must not compare or sort the whole backlog');
assert.equal(frames.length, 1, 'remaining history should continue in a later frame');

frames.shift()();
assert.deepEqual(rendered.map(item => item.id),
  ['message-3', 'message-2', 'message-1', 'message-0'],
  'older messages should finish in subsequent frames');
assert.equal(documentPositionComparisons, 0, 'queue draining must preserve insertion order without DOM-order sorting');

// Detached nodes and stale source text must be discarded instead of rendering.
const detached = makeNode('detached', 4);
detached.isConnected = false;
const stale = makeNode('stale', 5);
sandbox.__scheduler.queueRender(detached, 'detached-source');
sandbox.__scheduler.queueRender(stale, 'old-source');
stale.dataset.orbitRaw = 'new-source';
const live = makeNode('live', 6);
sandbox.__scheduler.queueRender(live, 'live-source');
frames.shift()();
assert.deepEqual(rendered.slice(4).map(item => item.id), ['live'],
  'detached and superseded messages must not be rendered');

// A conversation reset can cancel queued and pre-render pending work.
const cancelNode = makeNode('cancel-me', 7);
sandbox.renderQueue.set(cancelNode, { raw: 'queued', force: false });
sandbox.pendingRenders.set(cancelNode, { raw: 'pending', force: false });
const removed = sandbox.__scheduler.cancelQueuedRenders({ contains(node) { return node === cancelNode; } });
assert.equal(removed, 2, 'conversation cleanup must cancel both queue types');
assert.equal(sandbox.renderQueue.has(cancelNode), false);
assert.equal(sandbox.pendingRenders.has(cancelNode), false);

// Stress the queue with a long conversation. One frame must inspect/render only
// its small prefix and must not clone/sort all remaining entries.
for (let i = 1999; i >= 0; i--) {
  const node = makeNode('stress-' + i, i);
  sandbox.__scheduler.queueRender(node, 'stress-source-' + i);
}
assert.equal(frames.length, 1, 'a large backlog must schedule a single pending frame');
const stressBefore = rendered.length;
frames.shift()();
assert.deepEqual(rendered.slice(stressBefore).map(item => item.id), ['stress-1999', 'stress-1998'],
  'the large queue must render only its newest messages in the first frame');
assert.equal(sandbox.renderQueue.size, 1998, 'the remaining backlog must stay queued without being copied');
assert.equal(documentPositionComparisons, 0, 'large queue draining must not perform DOM position comparisons');

// Synchronous scan/render APIs remain available for the live response path and
// existing math-renderer recovery checks.
assert.ok(renderer.includes('function scan(root,force=false)'), 'the existing synchronous scan API must remain intact');
assert.ok(renderer.includes('function render(el,raw,force=false)'), 'live response rendering must remain synchronous');
assert.ok(renderer.includes('enqueue:enqueueScan,cancelQueued:cancelQueuedRenders'), 'the safe incremental history API must be exposed');
assert.ok(renderer.includes('list.forEach(el=>enqueueScan(el))'), 'mutation work must use the incremental queue');
assert.ok(renderer.includes('observer.observe(log,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:[\'class\']});enqueueScan(log);'),
  'initial history scan must be queued rather than rendered in one task');
assert.ok(renderer.includes('if(ok){syncChatTouchPolicy();observe();flushPendingRenders();'),
  'renderer initialization must rely on the observer initial scan without duplicating a document-wide scan');
assert.ok(renderer.includes('const iterator=renderQueue.entries()') && renderer.includes('visited<RENDER_SCAN_LIMIT'),
  'each frame must iterate only a bounded prefix of the already ordered Map queue');
assert.ok(!schedulerSource.includes('[...renderQueue.entries()]') && !schedulerSource.includes('tasks.sort'),
  'the render loop must never copy and sort the full pending backlog per frame');
assert.ok(renderer.includes('list.sort((a,b)=>') && renderer.includes('list.forEach(el=>enqueueScan(el))'),
  'DOM order may be sorted once for the small changed-root batch before queue insertion');
assert.ok(renderer.includes('if(msg)roots.add(msg);\n  else if(node.querySelectorAll)'),
  'mutations inside an existing message must not rescan all nested message candidates');
assert.ok(renderer.includes("window.addEventListener('load',()=>{void ensure();enqueueScan(document);"),
  'window load must queue renderer recovery instead of synchronously rendering the full history');
assert.ok(!renderer.includes("window.addEventListener('load',()=>{void ensure();scan(document);"),
  'window load must not perform a synchronous full-history render');
assert.ok(renderer.includes('function queueTouchPolicy()') && renderer.includes("window.addEventListener('resize',queueTouchPolicy"),
  'mobile viewport resizes should update touch policy without rescanning every message');
assert.ok(!renderer.includes("const update=()=>{const active=panel.classList.contains('active');if(active){body.classList.add('orbitx-chat-pan-both');queueRefresh();}"),
  'activating the panel must not trigger an unnecessary full history refresh');
assert.ok(renderer.includes('if(renderQueue.size)scheduleRenderQueue();'),
  'unprocessed history must continue in future frames');
assert.ok(!renderer.includes('list.forEach(el=>scan(el))'),
  'the mutation observer must not synchronously render every changed message');

// Switching and startup restore should insert history as a single DOM fragment.
const openStart = history.indexOf('function openChat(c){');
const openEnd = history.indexOf('\nfunction toast(', openStart);
assert.ok(openStart >= 0 && openEnd > openStart, 'conversation switch handler must exist');
const openChat = history.slice(openStart, openEnd);
assert.ok(openChat.includes('document.createDocumentFragment()') && openChat.includes('log.append(fragment);'),
  'switching conversations must batch message insertion');
assert.ok(openChat.includes('window.ORBITXMessageRenderer?.enqueue?.(log);'),
  'newly restored history must enter the incremental renderer');
assert.ok(openChat.includes('made.slice(-10).forEach'), 'the existing last-message entrance animation must remain');
assert.ok(openChat.includes('duration:520,delay:i*55'), 'the existing message animation timing must remain');
assert.ok(!openChat.includes('log.append(d)'), 'history messages must not trigger one layout mutation per item');
assert.ok(openChat.includes("if(m.r!=='me')fragment.append(el('div','obot-tools'));"),
  'assistant action placeholders must be appended in the same history fragment as their messages');
assert.ok(!openChat.includes("made.forEach(([d,m])=>{if(m.r!=='me'"),
  'conversation switching must not add assistant tool rows through one DOM mutation per answer');
const saveStart = history.indexOf('function save(){');
const saveEnd = history.indexOf('\nfunction welcome()', saveStart);
assert.ok(saveStart >= 0 && saveEnd > saveStart, 'local save routine must exist');
const saveFunction = history.slice(saveStart, saveEnd);
assert.ok(saveFunction.includes('old.msgs.every((item,i)=>') && !saveFunction.includes('JSON.stringify(old.msgs)'),
  'unchanged history should be compared field-by-field without serializing every long message twice');
assert.ok(history.includes('window.ORBITXMessageRenderer?.cancelQueued?.();'),
  'a conversation reset must cancel stale render jobs');
assert.ok(history.includes('m.dataset.orbitRaw!=null'), 'history saves should reuse original Markdown instead of cloning rich DOM');

const restoreStart = restore.indexOf("window.addEventListener('orbitx:server-conversation-restored'");
const restoreEnd = restore.indexOf('\nwindow.__orbitxCurrentChatId=id;', restoreStart);
assert.ok(restoreStart >= 0 && restoreEnd > restoreStart, 'Neon restore handler must exist');
const restoreHandler = restore.slice(restoreStart, restoreEnd);
assert.ok(restoreHandler.includes('sameVisibleHistoryItem') && restoreHandler.includes('prefixMatches'),
  'Neon restore must detect an already-visible matching history prefix');
assert.ok(restoreHandler.includes('restoredHistoryFragment(normalized,visible.length)'),
  'Neon restore must append only missing messages when local history is a prefix');
assert.ok(restoreHandler.includes('window.ORBITXMessageRenderer?.enqueue?.(log);'),
  'restored Neon content must be rendered incrementally');
assert.ok(!restoreHandler.includes('ORBITXMessageRenderer.render('),
  'Neon restore must not synchronously parse all messages in its event handler');
assert.ok(restore.includes('function restoredHistoryFragment(items,start=0)'),
  'startup and Neon history must share a fragment builder');
assert.ok(restore.includes('if(item.s)node.dataset.websrc=item.s;') && restore.includes('if(item.h)node.dataset.t=item.h;'),
  'source metadata and message timestamps must survive batched restore');

// Cache-busting must point both the assembled page and the server route at the new renderer.
for (const source of [pageHead, pages]) {
  assert.ok(source.includes('orbitx-message-renderer.js?v=2.2.0-optimized-history-queue'),
    'the page and assembled route must request the incremental renderer asset');
}
assert.ok(packageJson.scripts.check.includes('node scripts/check-chat-history-performance.mjs'),
  'the new regression test must be part of the production check pipeline');

console.log('Chat history performance checks passed: bounded insertion-ordered queue, newest-first frames, hidden-tab pause, stale-job cancellation, fragment restore, nonblocking startup scan, efficient save comparison, Neon prefix merge, preserved animations, sources and timestamps.');
