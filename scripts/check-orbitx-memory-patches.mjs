import fs from 'node:fs';
import vm from 'node:vm';

const server = fs.readFileSync('src/pages.js', 'utf8') + '\n' + fs.readFileSync('server.js', 'utf8');
const thinking = fs.readFileSync('public/orbitx-visible-thinking-v1359.js', 'utf8');
const memoryModule = fs.readFileSync('src/memory.js', 'utf8');
const bridgeMatch = server.match(/const memoryBridge = ("(?:\\.|[^"\\])*");\n\s*orbitV1360Html/);
if (!bridgeMatch) throw new Error('Could not locate the v1360 memory bridge literal.');
const bridge = JSON.parse(bridgeMatch[1]);
const bridgeScript = bridge.match(/<script\b[^>]*>([\s\S]*?)<\/script\b[^>]*>/i);
if (!bridgeScript) throw new Error('Could not extract the memory bridge script.');
new vm.Script(bridgeScript[1], { filename: 'orbitx-memory-bridge.js' });

const submitMatch = server.match(/const newSubmit = ("(?:\\.|[^"\\])*");/);
if (!submitMatch) throw new Error('Could not locate the streaming submit patch.');
const submit = JSON.parse(submitMatch[1]);
new vm.Script(submit, { filename: 'orbitx-stream-submit.js' });
new vm.Script(thinking, { filename: 'orbitx-visible-thinking.js' });

for (const marker of [
  'MAX_TEXT=8000',
  'memory.slice(-MAX)',
  'remember:(role,content)=>remember(role,content)',
  '/api/memory/conversation?conversationId=',
  "if(item.role==='assistant'&&window.ORBITXMessageRenderer?.render)window.ORBITXMessageRenderer.render(node,item.content)"
]) if (!bridge.includes(marker)) throw new Error('Missing memory marker: ' + marker);
if (!bridge.includes("if(item.role==='assistant'&&window.ORBITXMessageRenderer?.render)window.ORBITXMessageRenderer.render(node,item.content)")) throw new Error('Math/Markdown rendering on restored messages is missing.');
if (!submit.includes("ORBITAI_CHAT_MEMORY?.remember?.('assistant',finalBody)")) throw new Error('Final assistant persistence hook is missing.');
if (!submit.includes("orbitx:answer-complete")) throw new Error('Answer completion event is missing.');
if (!server.includes("app.get('/api/memory/conversation'")) throw new Error('Authenticated Neon conversation restore endpoint is missing.');
if (!memoryModule.includes('async function loadConversation(')) throw new Error('Neon conversation loader is missing.');
if (!server.includes('const userSaved = await pendingUserSave;')) throw new Error('Assistant persistence is not awaited before stream completion.');
if (!thinking.includes("document.addEventListener('orbitx:answer-complete',removeActive)")) throw new Error('Thinking indicator completion listener is missing.');
console.log('ORBIT X injected scripts and memory/finish invariants: PASS');
