import fs from 'node:fs';
import assert from 'node:assert/strict';
import MarkdownIt from 'markdown-it';

const rendererSource = fs.readFileSync(new URL('../public/orbitx-message-renderer.js', import.meta.url), 'utf8');
const serverSource = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const sourceBridge = fs.readFileSync(new URL('../public/orbitx-v1361-parts/part-014.txt', import.meta.url), 'utf8');

const checks = [
  ['Markdown auto-linkification is disabled', /linkify:\\s*false/.test(rendererSource)],
  ['Markdown link wrappers are removed from assistant messages', /renderer\\.rules\\.link_open=\\(\\)=>''/.test(rendererSource) && /renderer\\.rules\\.link_close=\\(\\)=>''/.test(rendererSource)],
  ['Raw HTTP, FTP, and www URLs are stripped from rendered text', /stripChatUrls=/.test(rendererSource) && /https\?:/.test(rendererSource) && /www/.test(rendererSource)],
  ['Web search prompt requests source links outside the chat body', /displays the searched sources separately below the answer/.test(serverSource)],
  ['Dedicated numbered source cards remain clickable', /orbit-web-source/.test(sourceBridge) && /a\\.href=item\\.url/.test(sourceBridge)]
];
for (const [name, ok] of checks) {
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${name}\\n`);
}
assert.ok(checks.every(([, ok]) => ok), 'Inline link suppression source checks failed.');

// Exercise the same Markdown rendering policy with real markdown-it, including explicit
// Markdown links and bare URLs. Link labels remain readable, while destinations disappear.
const stripChatUrls = value => String(value).replace(/\\b(?:https?:\\/\\/|ftp:\\/\\/|www\\.)[^\\s<>"'\\x60]+/gi, match => {
  const trailing = match.match(/[.,!?;:،؛؟)\\]\\}»]+$/)?.[0] || '';
  return trailing;
});
const escapeChatText = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const md = new MarkdownIt({html:false,linkify:false,breaks:true,typographer:false});
md.renderer.rules.text = (tokens,index) => escapeChatText(stripChatUrls(tokens[index].content));
md.renderer.rules.link_open = () => '';
md.renderer.rules.link_close = () => '';
const rendered = md.render('منبع: [وب‌سایت رسمی](https://example.com/page) و آدرس https://example.org/news و www.example.net.');
assert.match(rendered, /وب‌سایت رسمی/);
assert.doesNotMatch(rendered, /<a\\b/i);
assert.doesNotMatch(rendered, /https?:\\/\\//i);
assert.doesNotMatch(rendered, /www\\.example\\.net/i);
process.stdout.write('PASS Markdown link suppression behavior (explicit links + bare URLs)\\n');
process.stdout.write('Chat inline-link regression checks passed.\\n');
