import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const client = await readFile(new URL('../public/orbitx-v1428-parts/part-064.txt', import.meta.url), 'utf8');
const start = client.indexOf('function fmtRich(el){');
const end = client.indexOf('\nfunction streamRich(el){', start);
assert.ok(start >= 0 && end > start, 'the shared rich-message formatter must exist');
const formatterSource = client.slice(start, end);

function loadFormatter(renderer) {
  const listeners = [];
  const sandbox = {
    window: renderer ? { ORBITXMessageRenderer: renderer } : {},
    document: { addEventListener(type, callback, options) { listeners.push({ type, callback, options }); } }
  };
  vm.runInNewContext(formatterSource + '\nglobalThis.__fmtRich = fmtRich;', sandbox, { filename: 'orbitx-rich-message-lifecycle.js' });
  return { format: sandbox.__fmtRich, sandbox, listeners };
}

function message(dataset = {}, initialText = '') {
  const classes = new Set();
  let text = initialText;
  let textReads = 0;
  let textWrites = 0;
  return {
    dataset: { ...dataset },
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); }
    },
    isConnected: true,
    get textContent() { textReads++; return text; },
    set textContent(value) { textWrites++; text = String(value); },
    get classes() { return classes; },
    get textReads() { return textReads; },
    get textWrites() { return textWrites; }
  };
}

// A node rendered before insertion must be recognized as complete. Its rendered
// textContent must never be treated as new Markdown/LaTeX source.
for (const state of ['ready', 'fallback']) {
  const raw = '## نتیجه\n\nفرمول: \\(x^2+1\\)';
  let renderCalls = 0;
  const { format } = loadFormatter({
    render() { renderCalls++; return true; }
  });
  const el = message({
    orbitRaw: raw,
    orbitxRendered: '1',
    orbitxRenderedRaw: raw,
    orbitxRenderState: state
  }, 'نتیجه فرمول x²+1');
  assert.equal(format(el), true, 'already-rendered messages must remain on the rich-content path');
  assert.equal(renderCalls, 0, 'already-rendered HTML must not be parsed a second time');
  assert.equal(el.textReads, 0, 'the formatter must use the preserved raw source, not rendered textContent');
  assert.equal(el.dataset.src, raw, 'the original Markdown/LaTeX source must be retained');
  assert.equal(el.dataset.fmt, '1', 'the message must be marked as formatted');
  assert.equal(el.classes.has('obot-rich-content'), true);
}

// A regular, unrendered assistant message still goes through the shared renderer.
{
  const raw = '## Result\n\n\\[x^2+1\\]';
  let renderedRaw = '';
  const renderer = {
    render(el, source) {
      renderedRaw = source;
      el.dataset.orbitRaw = source;
      el.dataset.orbitxRendered = '1';
      el.dataset.orbitxRenderedRaw = source;
      el.dataset.orbitxRenderState = 'ready';
      return true;
    }
  };
  const { format } = loadFormatter(renderer);
  const el = message({}, raw);
  assert.equal(format(el), true);
  assert.equal(renderedRaw, raw, 'the complete unmodified Markdown/LaTeX source must be passed to the renderer');
  assert.equal(el.dataset.src, raw);
  assert.equal(el.dataset.fmt, '1');
  assert.equal(el.classes.has('obot-rich-content'), true);
}

// If the renderer has not loaded, pending messages must keep the original source
// and receive it unchanged when the renderer-ready event is dispatched.
{
  const raw = 'Formula: $\\frac{a}{b}$';
  const { format, sandbox, listeners } = loadFormatter(null);
  const el = message({}, raw);
  assert.equal(format(el), true);
  assert.equal(el.dataset.orbitRaw, raw);
  assert.equal(el.dataset.orbitxRenderState, 'pending');
  assert.equal(el.textContent, raw);
  const readyListener = listeners.find(item => item.type === 'orbitx:message-renderer-ready');
  assert.ok(readyListener, 'pending messages must subscribe to the renderer-ready event');
  let replayed = '';
  sandbox.window.ORBITXMessageRenderer = {
    render(node, source, force) {
      assert.equal(node, el);
      assert.equal(force, true);
      replayed = source;
      return true;
    }
  };
  readyListener.callback();
  assert.equal(replayed, raw, 'renderer recovery must use the original formula source');
  assert.equal(readyListener.options.once, true);
}


const messageRenderer = await readFile(new URL('../public/orbitx-message-renderer.js', import.meta.url), 'utf8');
const chatPart = await readFile(new URL('../public/orbitx-v1495-parts/part-060.txt', import.meta.url), 'utf8');
assert.ok(chatPart.includes("box.dataset.orbitxPreserve='media';"), 'generated image containers must opt into renderer preservation');
assert.ok(messageRenderer.includes("child.hasAttribute('data-orbitx-preserve')"), 'the renderer must capture marked media children before replacing message HTML');
assert.ok(messageRenderer.includes("el.innerHTML=html;restorePreservedChildren();"), 'successful Markdown rendering must restore marked media children');
assert.ok(messageRenderer.includes("el.textContent=text;restorePreservedChildren();"), 'Markdown fallback rendering must restore marked media children');
const pendingStart = messageRenderer.indexOf('if(!ensureReady()){');
const pendingEnd = messageRenderer.indexOf('return false;', pendingStart);
assert.ok(pendingStart >= 0 && pendingEnd > pendingStart && messageRenderer.slice(pendingStart, pendingEnd).includes('restorePreservedChildren();'), 'pending Markdown rendering must restore marked media children too');

console.log('Message rendering lifecycle checks passed: no double-parsing of rendered HTML, original Markdown/LaTeX preserved, pending-render recovery, and generated-image preservation verified.');
