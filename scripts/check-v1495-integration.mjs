import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const partDir = path.join(root, 'client', 'parts', 'v1495');
const partCount = 70;
const parts = await Promise.all(Array.from({ length: partCount }, (_, index) =>
  readFile(path.join(partDir, 'part-' + String(index + 1).padStart(3, '0') + '.txt'), 'utf8')
));
const html = parts.join('');
const server = (await readFile(path.join(root, 'src', 'pages.js'), 'utf8')) + '\n' + (await readFile(path.join(root, 'server.js'), 'utf8'));
const index = await readFile(path.join(root, 'public', 'index.html'), 'utf8');
const count = (value, needle) => value.split(needle).length - 1;

assert.ok(html.startsWith('<!DOCTYPE html>'), 'v1495 must begin with a valid HTML doctype');
assert.equal(count(html, 'let ORBIT_REMOTE_CONFIG='), 1, 'remote config must have exactly one definition');
assert.equal(count(html, 'const ORBIT_PROVIDER_ENDPOINTS='), 1, 'provider map must have exactly one definition');
assert.ok(html.includes("const ORBIT_PROVIDER_ENDPOINTS=Object.freeze({gemini:'/api/chat/gemini',gapgpt:'/api/chat/gapgpt',groq:'/api/chat',cloudflare:'/api/chat/cloudflare'});"));
assert.ok(html.includes("if(endpoint==='/api/chat/gapgpt'&&!attachments.length)payload.stream=true;"));
assert.ok(html.includes("['Gemini','/api/chat/gemini'],['GapGPT','/api/chat/gapgpt'],['Groq','/api/chat'],['Cloudflare','/api/chat/cloudflare']"));
assert.ok(html.includes("function aiApply(){const a=activeAI();try{window.ORBITAI.configureRemote(a?{endpoint:a.e,model:a.m}:{});"));
const attachmentPart = parts[63];
const musicRuntime = parts[59];
assert.ok(musicRuntime.includes("const audioFile={name:audioFilename,type:audioMime,size:audioSize,data:audioDataUrl};"), 'fallback music must be converted into a complete standard chat attachment');
assert.ok(musicRuntime.includes("const attach=window.OrbitPlus?.show||window.OrbitPlus?.render;"), 'generated music must use the existing attachment renderer');
assert.ok(musicRuntime.includes("attach.call(window.OrbitPlus,out,{attachments:[audioFile],tools:[]});"), 'generated music must be attached to the assistant message through OrbitPlus');
assert.ok(musicRuntime.includes("audioAttached=!!(attachmentCard?.classList.contains('op-sent')&&attachmentCard._m===out);"), 'generated music must confirm the attachment is present before skipping its audio fallback');
assert.ok(attachmentPart.includes('function show(msg,extra){') && attachmentPart.includes("extra.attachments.filter(f=>!/^image\\//.test(f.type)).forEach(f=>w.append(card(f)))"), 'generated music must use the same file-card renderer as uploaded audio');
assert.ok(attachmentPart.includes('P.show=(msg,extra)=>{') && attachmentPart.includes('show(msg,extra);const w=msg?.previousElementSibling;'), 'generated music must retain the existing file fly-in animation');
assert.ok(attachmentPart.includes("const bento=el('div','ox-bento');") && attachmentPart.includes("b.onclick=()=>{close();picker(a,c);};"), 'file tile must preserve the original animated ORBIT AI attachment picker');
assert.ok(attachmentPart.includes("t('صوت، سند و متن','Audio, documents & text')"), 'the existing attachment picker must advertise audio, document, and text support');
assert.ok(!attachmentPart.includes('OrbitFiles'), 'standalone file upload screen must not be wired into the file tile');
assert.ok(!server.includes('orbit-files.js'), 'standalone file upload script must not be injected into the live page');
const botStart = html.indexOf('<script id="orbitx-bot-plus-v1367-js">');
const botEnd = html.indexOf('</script>', botStart);
const botScript = html.slice(botStart, botEnd);
assert.ok(botStart >= 0 && botEnd > botStart, 'original bot plus script must be present');
assert.ok(!botScript.includes('ORBIT_PROVIDER_ENDPOINTS')&&!botScript.includes('providerKey'), 'the original bot UI must not depend on another script lexical scope');
assert.ok(html.includes('Gemini'), 'Gemini slot remains visible');
assert.ok(server.includes("app.post('/api/chat/gemini', geminiChatLimiter"), 'Gemini chat route must be registered');
assert.ok(html.includes('markdown-it 14.2.0'), 'bundled Markdown-it runtime must be preserved');
assert.ok(html.toLowerCase().includes('katex'), 'bundled KaTeX runtime must be preserved');
assert.equal(count(html, '</body>'), 1, 'HTML body closing marker must be present exactly once');
assert.equal(count(html, '</html>'), 1, 'HTML closing marker must be present exactly once');
assert.equal(count(html, '<script'), count(html, '</script>'), 'inline script tags must be balanced');

assert.ok(server.includes("app.get('/ORBIT_X_v1495.html'"), 'v1495 route must be registered');
assert.ok(server.includes('const ORBIT_V1495_PART_COUNT = 70;'), 'server must assemble all 70 parts');
assert.ok(server.includes("'client', 'parts', 'v1495'"), 'server must read v1495 parts from the dedicated directory');
assert.ok(server.includes('orbitx-memory-bridge-v1428.js?v=1.5.0-tombstone-conversation-rebind'), 'Neon conversation bridge must be injected once from the server');
assert.ok(server.includes('fetch(`http://127.0.0.1:${port}/ORBIT_X_v1495.html`)'), 'server startup must warm up the new page');
assert.ok(server.includes("app.get('/ORBIT_X_v1428.html'"), 'the existing v1428 route must remain available');
assert.ok(index.includes('/ORBIT_X_v1495.html'), 'root page must open v1495');


const ttsButtonRuntime = parts[60];
const ttsPlaybackRuntime = parts[61];
const historyRuntime = parts[61] + parts[62];
const memoryBridge = await readFile(path.join(root, 'public', 'orbitx-memory-bridge-v1428.js'), 'utf8');
assert.ok(ttsButtonRuntime.includes("ORDER.filter(a=>a!=='speak'||('fetch' in window&&'AbortController' in window))"),
  'the v1495 speaker button must not depend on browser-native speech synthesis');
for (const marker of [
  "fetch('/api/tts/persian'",
  "'X-TTS-Session':ttsSessionId",
  "JSON.stringify({text:chunks[i],stream:false})",
  "response.arrayBuffer()",
  "URL.revokeObjectURL",
  "ttsController.abort()",
  "window.AudioContext||window.webkitAudioContext"
]) {
  assert.ok(ttsPlaybackRuntime.includes(marker), 'server-backed TTS playback/cancellation marker missing: ' + marker);
}
assert.ok(ttsPlaybackRuntime.includes('function speechText(msg)'), 'read-aloud must extract the visible rendered message, not raw Markdown');
assert.ok(ttsPlaybackRuntime.includes('function plainMathSpeech(value)'), 'inline formulas must be normalized for speech');
assert.ok(ttsPlaybackRuntime.includes('function splitSpeechText(value,limit=4500)'), 'long responses must be split below the backend text limit');
assert.ok(ttsPlaybackRuntime.includes('await playWithBuffer(decoded)'), 'audio segments must play sequentially without overlap');
assert.ok(ttsPlaybackRuntime.includes('await playWithAudioElement(audioData,mimeType)'), 'fallback audio segments must also play sequentially');
assert.ok(ttsPlaybackRuntime.includes('ttsPlaybackResolve'), 'cancelling read-aloud must settle the currently playing segment');
assert.ok(!ttsPlaybackRuntime.includes('new SpeechSynthesisUtterance'),
  'v1495 must not use browser-native speech in place of Gemini/Cilla');
assert.ok(!ttsPlaybackRuntime.includes('speechSynthesis.speak('),
  'the speaker action must call the server-side Gemini/Cilla route');
assert.ok(!ttsPlaybackRuntime.includes('speechSynthesis.cancel'),
  'the server-backed playback controller must own playback cancellation');
assert.ok(server.includes("app.post('/api/tts/persian'"), 'Persian TTS server route must be registered');
assert.match(server, /fetch\('https:\/\/generativelanguage\.googleapis\.com\/v1beta\/interactions'\s*,/, 'Gemini Interactions exact endpoint is missing');
assert.ok(server.includes('geminiTtsCooldownUntil > Date.now()'),
  'Gemini quota cooldown must route directly to the configured fallback');
assert.ok(server.includes('if (upstreamStatus === 429)'),
  'Gemini 429 must activate cooldown without retries');
assert.match(server, /fetch\('https:\/\/api\.oncillaai\.com\/v1\/audio\/speech'\s*,/, 'Cilla OpenAI-compatible TTS exact endpoint is missing');

for (const marker of [
  'orbitx-chat-active-v1',
  "window.__orbitxCurrentChatId=id",
  "orbitx:conversation-change",
  "orbitx:server-conversations-loaded",
  "orbitx:server-conversation-restored",
  "normalizeStoredMessage"
]) assert.ok(html.includes(marker) || historyRuntime.includes(marker),
  'conversation UI restore marker missing: ' + marker);
for (const marker of [
  "/api/memory/conversations",
  "/api/memory/conversation?conversationId=",
  "orbitx:server-conversations-loaded",
  "orbitx:server-conversation-restored"
]) assert.ok(memoryBridge.includes(marker), 'Neon memory bridge restore marker missing: ' + marker);
assert.ok(server.includes("app.get('/api/memory/conversations'"), 'Neon conversation listing endpoint is missing');
assert.ok(server.includes('memory.listConversations(userId, 120)'), 'Neon conversation listing must be scoped to authenticated user');
const npcRuntime = parts[65];
const npcHomeStart = npcRuntime.indexOf('function home()');
const npcHomeEnd = npcRuntime.indexOf('function orbPulse(', npcHomeStart);
assert.ok(npcHomeStart >= 0 && npcHomeEnd > npcHomeStart, 'NPC anchor functions must be present in part 066');
const npcHome = npcRuntime.slice(npcHomeStart, npcHomeEnd);
assert.ok(npcHome.includes("!panel.classList.contains('active')"), 'NPC must only anchor while the bot panel is active');
assert.ok(npcHome.includes("document.visibilityState==='hidden'"), 'NPC must not use coordinates while the page is hidden');
assert.ok(npcHome.includes("panel.querySelector('.obot-orb')"), 'NPC must anchor to the real bot orb only');
assert.ok(npcHome.includes("!o.getClientRects().length"), 'NPC must reject detached or non-rendered bot orbs');
assert.ok(npcHome.includes("cs.display==='none'") && npcHome.includes("cs.visibility==='hidden'"), 'NPC must reject hidden ancestor elements');
assert.ok(npcHome.includes('async function waitForHome()') && npcHome.includes('Math.abs(stable.x-h.x)<4'), 'NPC must wait for a stable live anchor');
assert.ok(!npcHome.includes('homeAnchor') && !npcHome.includes('vw*.84'), 'NPC must never reuse cached or hard-coded fallback coordinates');
assert.ok(npcRuntime.includes('const ns=N.ns,H=await waitForHome();'), 'NPC animation must wait for a valid anchor');
assert.ok(npcRuntime.includes("if(!H){items.forEach(it=>{if(it.real)it.real.style.visibility='';});return;}"), 'messages must be restored when no visible anchor is available');
const dockStart = npcRuntime.indexOf('function npcDockTarget(');
const dockEnd = npcRuntime.indexOf('async function release(', dockStart);
assert.ok(dockStart >= 0 && dockEnd > dockStart, 'NPC must use a deterministic dock-target helper');
const dockSource = npcRuntime.slice(dockStart, dockEnd).trim();
const npcDockTarget = vm.runInNewContext('(' + dockSource + ')', {
  clamp: (value, min, max) => Math.max(min, Math.min(max, value))
});
const desktopDock = npcDockTarget({ left: 180, right: 320, top: 200, height: 40, width: 140 }, .6, 390);
assert.equal(desktopDock.side, 'left', 'NPC must dock on the left of chat content when room exists');
assert.ok(desktopDock.x < 180, 'NPC left dock must be physically left of the message');
const mobileDock = npcDockTarget({ left: 32, right: 350, top: 200, height: 40, width: 318 }, .6, 390);
assert.equal(mobileDock.side, 'left', 'NPC must shrink to preserve the left-side dock on narrow phones');
assert.ok(mobileDock.x < 32 && mobileDock.scale < 1, 'narrow-phone NPC must stay left without clipping');
const noRoomDock = npcDockTarget({ left: 12, right: 350, top: 200, height: 40, width: 338 }, .6, 390);
assert.equal(noRoomDock.side, 'above', 'when left-side space is physically impossible, NPC must move above rather than to the right');
assert.ok(noRoomDock.y < 200, 'fallback NPC placement must be above the message');
assert.ok(!npcRuntime.includes('const dir=(vw-r.right)>=r.left?1:-1'), 'NPC must not choose left or right based on whichever side happens to have more space');
const chatTableDrag = await readFile(path.join(root, 'public', 'orbitx-chat-table-drag.js'), 'utf8');
assert.ok(server.includes('orbitx-chat-table-drag.js?v=1.0.0'), 'the live v1495 route must load the chat table drag controller');
for (const marker of ['.ob-tbl', '.ox-math', 'pointerdown', 'pointermove', 'pointercancel', 'touch-action:pan-x pan-y pinch-zoom']) {
  assert.ok(chatTableDrag.includes(marker), 'chat table drag runtime marker missing: ' + marker);
}


const fileStudio = await readFile(path.join(root, 'public', 'orbitx-file-studio.js'), 'utf8');
assert.ok(server.includes('/orbitx-file-studio.js?v=1.0.7'), 'the active page must load the new file-studio version');
assert.equal(count(server, 'orbitx-file-studio.js?v=1.0.7'), 1, 'file-studio must be injected exactly once');
new vm.Script(fileStudio, { filename: 'public/orbitx-file-studio.js' });
for (const marker of [
  'const ICON_KEY = {',
  'const CSP_STATIC = "default-src ',
  "frame.setAttribute('sandbox', live ? 'allow-scripts' : '')",
  'new MutationObserver(',
  'window.OrbitFiles = { parse, wants, close: closeView }'
]) assert.ok(fileStudio.includes(marker), 'file preview runtime marker missing: ' + marker);
assert.ok(!fileStudio.includes('.innerHTML =') && !fileStudio.includes('document.write(') && !fileStudio.includes('eval('),
  'file previews must not inject content through innerHTML, document.write, or eval');

const audioPlayer = await readFile(path.join(root, 'public', 'orbitx-audio-player.js'), 'utf8');
const fileStudioAt = server.indexOf('orbitx-file-studio.js?v=1.0.7');
const attachmentStoreAt = server.indexOf('/orbitx-attachment-store.js?v=1.2.0-chat-followup-file-context');
const audioPlayerAt = server.indexOf('/orbitx-audio-player.js?v=1.1.0-generated-music-attachment');
const conversationModeTag = server.match(/\/orbitx-conversation-mode\.js\?v=\d+/);
const conversationModeAt = conversationModeTag ? server.indexOf(conversationModeTag[0]) : -1;
assert.ok(fileStudioAt >= 0 && fileStudioAt < attachmentStoreAt && attachmentStoreAt < audioPlayerAt && audioPlayerAt < conversationModeAt,
  'audio player must load after the file studio and attachment restoration, but before conversation mode');
assert.equal(count(server, '/orbitx-audio-player.js?v=1.1.0-generated-music-attachment'), 1, 'audio player must be injected exactly once');
new vm.Script(audioPlayer, { filename: 'public/orbitx-audio-player.js' });
for (const marker of [
  "if (!panel || window.OrbitAudio) return;",
  'const isAudio = f =>',
  'node._f',
  'new MutationObserver(',
  'window.OrbitAudio = { pause: () => pauseAll(), isAudio }',
  "matchMedia('(prefers-reduced-motion: reduce)')"
]) assert.ok(audioPlayer.includes(marker), 'audio player integration marker missing: ' + marker);
assert.ok(audioPlayer.includes("else if (node.closest('.op-sent')) upgradeSent(node, file);"), 'assistant-side music attachments must be upgraded by the orbital MP3 player');
assert.ok(audioPlayer.includes('function upgradeSent(node, file)') && audioPlayer.includes("node.classList.add('oxa')"), 'standard audio file cards must become the animated orbital player');

const attachmentStore = await readFile(path.join(root, 'public', 'orbitx-attachment-store.js'), 'utf8');
const musicClient = await readFile(path.join(root, 'public', 'orbitx-music-client.js'), 'utf8');
new vm.Script(attachmentStore, { filename: 'public/orbitx-attachment-store.js' });
new vm.Script(musicClient, { filename: 'public/orbitx-music-client.js' });
assert.ok(attachmentStore.includes("const messages = () => [...log.querySelectorAll("), 'attachment persistence must include both user and assistant chat messages');
assert.ok(attachmentStore.includes("const roleOf = node =>"), 'attachment history must match the original message role');
assert.ok(attachmentStore.includes("role === 'assistant'"), 'assistant-generated audio must be retained');
assert.ok(attachmentStore.includes("record.role === 'assistant' ? 'assistant' : 'user'"), 'restoration must target the correct assistant or user message');
assert.ok(attachmentStore.includes("plus.render(node,"), 'saved audio must be restored through the existing attachment renderer');
assert.ok(musicClient.includes('async function archiveAudio(url)'), 'OpenSoundBox output must be copied into durable browser attachment storage');
assert.ok(musicClient.includes('reader.readAsDataURL(blob)'), 'OpenSoundBox MP3 must be archived as a data URL for IndexedDB');
assert.ok(musicClient.includes('return { ...result, audioFile };'), 'OpenSoundBox generation must return the archived MP3 attachment');
assert.ok(musicRuntime.includes("audioFile:musicResult.audioFile||null"), 'OpenSoundBox output must enter the shared assistant attachment flow');
assert.ok(musicRuntime.includes('const generatedAudioFile=generatedAudio?.audioFile||null;'), 'both music providers must use the same persistent MP3 attachment path');
assert.ok(musicRuntime.includes("['instrumental_not_supported','music_provider_not_configured'].includes(musicResult?.error)"), 'only unsupported instrumental requests or missing OpenSoundBox configuration may use the backup engine');
assert.ok(!musicRuntime.includes("'daily_quota_exceeded','provider_busy','provider_rate_limited'"), 'OpenSoundBox daily quota and rate limits must never be bypassed via the backup engine');
assert.ok(server.includes('orbitx-attachment-store.js?v=1.2.0-chat-followup-file-context'), 'the active page must load the assistant-audio persistence runtime');
assert.ok(server.includes('orbitx-music-client.js?v=1.2.0-opensoundbox'), 'the active page must load the music archive client');

console.log('[ORBIT X] v1495 integration checks passed: 70 parts, provider routing, bundled Markdown/KaTeX, Neon bridge, root redirect, v1428 preservation, and safe file previews.');