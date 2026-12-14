import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
const root=process.cwd(),count=77;
const parts=await Promise.all(Array.from({length:count},(_,i)=>readFile(path.join(root,'public','orbitx-v1428-parts','part-'+String(i+1).padStart(3,'0')+'.txt'),'utf8')));
const html=parts.join('');
if(!html.trimStart().startsWith('<!DOCTYPE html>'))throw new Error('v1428 page doctype is missing.');
for(const marker of ["[[1,'GapGPT','/api/chat/gapgpt'","[2,'Groq','/api/chat']","[3,'Cloudflare','/api/chat/cloudflare']","۵ جایگاه · GapGPT در جایگاه دوم","https://aigap.app/rules","data?.webSources",'orbitx-bot-think-v1423','orbitx:server-progress','orbitx-memory-bridge-v1428.js'])if(!html.includes(marker))throw new Error('v1428 integration marker missing: '+marker);
if(html.includes('orbitx-visible-thinking-v1361.js'))throw new Error('Legacy processing animation must not load.');
if(/(?:GROQ_API_KEY|CLOUDFLARE_API_TOKEN|GAPGPT_API_KEY)\s*[:=]\s*['"][^'"]+['"]/.test(html))throw new Error('Provider credentials must not be embedded in the frontend.');
const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];let checked=0;
for(let i=0;i<scripts.length;i++){const attrs=scripts[i][1]||'',body=scripts[i][2]||'';if(/\bsrc\s*=/i.test(attrs)||!body.trim())continue;const type=(attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i)||[])[1]||'text/javascript';if(!/^(?:text|application)\/(?:javascript|ecmascript)$/i.test(type))continue;try{new vm.Script(body,{filename:'ORBIT_X_v1428_inline_'+(i+1)+'.js'});checked++;}catch(error){throw new Error('v1428 inline script '+(i+1)+' failed syntax: '+error.message);}}
if(checked<200)throw new Error('Unexpectedly few inline scripts validated: '+checked);
const latexAdapter=await readFile(path.join(root,'public','orbitx-latex-document-renderer.js'),'utf8');
if(!latexAdapter.includes('window.ORBITXLatexDocument')||!latexAdapter.includes('preprocess'))throw new Error('Full LaTeX document adapter is missing or incomplete.');
const messageRenderer=await readFile(path.join(root,'public','orbitx-message-renderer.js'),'utf8');
if(!messageRenderer.includes('ORBITXLatexDocument')||!messageRenderer.includes('adapter.preprocess(text)'))throw new Error('The active message renderer does not invoke the LaTeX document adapter.');
if(!messageRenderer.includes('tabindex="0"'))throw new Error('The generated table scroll viewport must be keyboard focusable.');
if(!messageRenderer.includes('attachTableDrag')||!messageRenderer.includes("addEventListener('pointermove'"))throw new Error('The chat must attach a dedicated horizontal pointer-drag handler to scrollable tables.');
if(!messageRenderer.includes("target.closest('pre')")||!messageRenderer.includes('ox-code-dragging'))throw new Error('The chat must attach the horizontal drag handler to wide code fences as well as tables.');
if(!messageRenderer.includes("addEventListener('pageshow'")||!messageRenderer.includes("addEventListener('focus'")||!messageRenderer.includes("addEventListener('visibilitychange'")||!messageRenderer.includes('record.target'))throw new Error('The renderer must repair stale message DOM after visibility, history, and child-content changes.');
if(!messageRenderer.includes('pendingRenders')||!messageRenderer.includes('flushPendingRenders')||!messageRenderer.includes('looksLikeInlineMath')||!messageRenderer.includes('orbitMathMacros')||!messageRenderer.includes('alignat'))throw new Error('The advanced LaTeX parser, scoped macros, or deferred render restoration is missing.');
if(!messageRenderer.includes('pendingRenders')||!messageRenderer.includes('flushPendingRenders')||!messageRenderer.includes('looksLikeInlineMath')||!messageRenderer.includes('orbitMathMacros'))throw new Error('Advanced LaTeX detection, per-message macros, and deferred restoration must be enabled.');
const rendererCss=await readFile(path.join(root,'public','orbitx-message-renderer.css'),'utf8');
if(!rendererCss.includes('touch-action:pan-y pinch-zoom!important')||!rendererCss.includes('.ox-table-dragging'))throw new Error('Scrollable tables must allow vertical panning and expose a drag state.');
if(!messageRenderer.includes('syncChatTouchPolicy')||!messageRenderer.includes('orbitx-chat-pan-both'))throw new Error('The chat must temporarily allow horizontal touch panning while the AI panel is active.');
const chatRendererCss=await readFile(path.join(root,'public','orbitx-message-renderer.css'),'utf8');
if(!chatRendererCss.includes('touch-action:pan-x pan-y pinch-zoom')||!chatRendererCss.includes('width:max-content!important'))throw new Error('AI tables must have horizontal pan gestures and intrinsic width.');
if(!chatRendererCss.includes('pre.ox-code-dragging')||!chatRendererCss.includes('touch-action:pan-y pinch-zoom!important'))throw new Error('Scrollable code fences must have their own horizontal touch-drag fallback.');

const messageRuntime=await readFile(path.join(root,'public','orbitx-v1428-parts','part-064.txt'),'utf8');
for(const marker of ['window.ORBITXMessageRenderer','renderer.render(el,raw)','document.addEventListener(\'orbitx:message-renderer-ready\'','obot-rich-content'])if(!messageRuntime.includes(marker))throw new Error('v1428 rich message renderer bridge missing: '+marker);
if(messageRuntime.includes('if(rich){streamRich(el);return;}'))throw new Error('Rich messages must not be split into per-word spans.');

const speechRuntime=await readFile(path.join(root,'public','orbitx-v1428-parts','part-067.txt'),'utf8');
for(const marker of ["fetch('/api/tts/persian'","X-TTS-Session","response.arrayBuffer()"])if(!speechRuntime.includes(marker))throw new Error('v1428 server-backed speech bridge missing: '+marker);
if(speechRuntime.includes('new SpeechSynthesisUtterance'))throw new Error('The speaker action must use the configured server-side TTS model.');

if(!rendererCss.includes('overflow-wrap:normal;word-break:normal;hyphens:none'))throw new Error('Persian message words must not be broken between letters.');

const chatActionRuntime=parts[64],chatActionController=parts[66],chatHistoryRuntime=parts[67];
for(const marker of ['function ensureTools(msg)','function scanToolMessages()',"document.addEventListener('orbitx:chat-history-restored',scanToolMessages)",'row.dataset.orbitActionPlaceholder'])if(!chatActionRuntime.includes(marker))throw new Error('Assistant action placeholders must be created and rescanned for live/restored replies: '+marker);
if(chatActionRuntime.includes("log.querySelectorAll('.obot-tools').forEach(x=>x.remove())"))throw new Error('Adding a new chat message must not delete existing assistant action placeholders.');
if(chatActionRuntime.includes("msg.nextElementSibling&&!msg.nextElementSibling.classList.contains('oxs-note')"))throw new Error('Assistant action row insertion must not depend on a fragile next-sibling type.');
for(const marker of ['function attach(msg,row)','const attachExisting=',"document.addEventListener('orbitx:chat-history-restored',attachExisting)"])if(!chatActionController.includes(marker))throw new Error('The assistant action controller must attach existing and restored action rows: '+marker);
if(!chatActionController.includes('msg._bar.isConnected'))throw new Error('The action controller must recover cleanly from stale detached bars.');
if(!chatHistoryRuntime.includes("!d.nextElementSibling?.classList.contains('obot-tools')"))throw new Error('Restored chats must not create duplicate action placeholders.');
const memory=await readFile(path.join(root,'public','orbitx-memory-bridge-v1428.js'),'utf8');
for(const marker of ['ORBITAI_CHAT_MEMORY','orbitx-chat-history-v2:','orbitx-chat-conversation-map-v1','orbitx:conversation-change','orbitx:conversation-switching','snapshotAndSave','MAX_TEXT=12000','characterData:true'])if(!memory.includes(marker))throw new Error('Conversation isolation marker missing: '+marker);
if(memory.includes('orbitx-chat-history-v1')||memory.includes('orbitx-chat-conversation-v2')||memory.includes('/api/memory/bootstrap')||memory.includes('restoreFromDatabase'))throw new Error('Legacy global chat history must not leak into a new conversation or block startup.');
if(!memory.includes("addEventListener('pagehide'")||!memory.includes("addEventListener('beforeunload'")||!memory.includes('snapshotAndSave')||!memory.includes('MAX_TEXT=12000')||!memory.includes('orbitx:chat-history-restored')||!memory.includes('characterData:true'))throw new Error('Per-conversation raw LaTeX history must be saved and re-rendered after leaving and returning to the site.');
const chatManager=await readFile(path.join(root,'public','orbitx-v1428-parts','part-068.txt'),'utf8');
for(const marker of ['window.__orbitxCurrentChatId=id;',"orbitx:conversation-switching","orbitx:conversation-change","d.dataset.orbitMemoryRestored='1'","history:c.msgs.map"])if(!chatManager.includes(marker))throw new Error('Chat manager does not publish an isolated conversation lifecycle: '+marker);
if(!chatManager.includes("window.dispatchEvent(new CustomEvent('orbitx:conversation-switching'))"))throw new Error('Previous chat must be snapshotted before the UI is swapped.');

if(!memory.includes("pathname==='/api/chat/cloudflare'")||!memory.includes("pathname==='/api/chat/gapgpt'"))throw new Error('All provider chat requests must use the active chat ID.');
if(!memory.includes("addEventListener('pagehide'")||!memory.includes("addEventListener('beforeunload'")||!memory.includes('snapshotAndSave')||!memory.includes('MAX_TEXT=12000')||!memory.includes('orbitx:chat-history-restored'))throw new Error('Raw math history must be snapshotted and re-rendered safely on page exit and restoration.');
const server=await readFile(path.join(root,'server.js'),'utf8');
for(const route of [server.slice(server.indexOf("app.post('/api/chat', chatLimiter"),server.indexOf("const cloudflareChatLimiter")),server.slice(server.indexOf("app.post('/api/chat/cloudflare'"),server.indexOf("const gapgptChatLimiter")),server.slice(server.indexOf("app.post('/api/chat/gapgpt'"),server.indexOf('let orbitClientHtml'))])if(!route.includes('payload.conversationId')&&!route.includes("req.body?.conversationId"))throw new Error('Both AI providers must receive a chat-scoped conversation UUID.');
for(const marker of ["app.post('/api/chat'","app.post('/api/chat/cloudflare'","app.post('/api/chat/gapgpt'","GAPGPT_API_KEY","https://api.gapgpt.app/v1","gapgpt-deepseek-v4.1-flash","app.get('/api/chat/status","trackChatProgress","webSources: webSearchResults.slice(0, 5)","app.get('/ORBIT_X_v1428.html'","cloudflareWebSearch(message)","orbitx-message-renderer.css","orbitx-message-renderer.js","orbitx-latex-document-renderer.js","api.oncillaai.com/v1/audio/speech","gemini-3.8-flash-lite-tts","v1beta/interactions"])if(!server.includes(marker))throw new Error('Server bridge marker missing: '+marker);
const v1428Route=server.slice(server.indexOf("app.get('/ORBIT_X_v1428.html'"),server.indexOf("app.use(express.static"));
if(v1428Route.includes('message renderer must be injected exactly once'))throw new Error('v1428 route must not reject renderer assets already present in the page parts.');
if(!server.includes('http://127.0.0.1:${port}/ORBIT_X_v1428.html')||server.includes('http://127.0.0.1:${port}/ORBIT_X_v1360.html'))throw new Error('Render must prewarm the actual active v1428 page, not an older page.');
for(const marker of ['v=0.19.1','v=15.0.3','v=2.1.0-code-touch-lifecycle','v=1.1.0-mixed-doc-math-env','v=2.0.0-advanced-math-persistence','v=1.2.0-conversation-isolation','countOccurrences(orbitV1428Html, asset) !== 1'])if(!v1428Route.includes(marker))throw new Error('v1428 route asset/version integrity check missing: '+marker);
const v1428Part=await readFile(path.join(root,'public','orbitx-v1428-parts','part-005.txt'),'utf8');
for(const marker of ['vendor/katex/katex.min.css?v=0.19.1','vendor/markdown-it/markdown-it.umd.min.js?v=15.0.3','vendor/katex/katex.min.js?v=0.19.1','orbitx-message-renderer.css?v=2.1.0-code-touch-lifecycle','orbitx-latex-document-renderer.js?v=1.1.0-mixed-doc-math-env','orbitx-message-renderer.js?v=2.0.0-advanced-math-persistence','orbitx-memory-bridge-v1428.js?v=1.2.0-conversation-isolation'])if(!v1428Part.includes(marker))throw new Error('v1428 page head is missing active renderer asset: '+marker);
const ttsRoute=server.slice(server.indexOf("app.post('/api/tts/persian'"),server.indexOf("app.post('/api/chat', chatLimiter"));
const geminiTtsIndex=ttsRoute.indexOf("const geminiKey");
const cillaTtsIndex=ttsRoute.indexOf("const cillaApiKey");
if(geminiTtsIndex<0||cillaTtsIndex<0||geminiTtsIndex>cillaTtsIndex)throw new Error('Gemini must be the primary Persian TTS provider and Cilla the secondary fallback.');
for(const marker of ["falling back to Cilla","quotaOrRateLimit","if (res.destroyed || res.writableEnded) return;"])if(!ttsRoute.includes(marker))throw new Error('Gemini-to-Cilla TTS fallback guard is missing: '+marker);

if(!ttsRoute.includes("https://generativelanguage.googleapis.com/v1beta/interactions"))throw new Error('Gemini 3.8 TTS must use the documented Interactions endpoint.');
if(!ttsRoute.includes("response_format: { type: 'audio' }")||!ttsRoute.includes("speech_config: [{ voice: voiceName }]"))throw new Error('Gemini Interactions speech configuration is invalid.');
if(!ttsRoute.includes("payload.steps.flatMap")||!ttsRoute.includes("item?.type === 'audio'"))throw new Error('Gemini Interactions audio response parsing is missing.');
if(/temperature\s*:\s*1/.test(ttsRoute)||ttsRoute.includes('generateContent'))throw new Error('Unsupported legacy Gemini TTS request format remains.');
if(!ttsRoute.includes("'Authorization': 'Bearer ' + cillaApiKey")||!ttsRoute.includes("'cilla-mini-v2'"))throw new Error('Cilla v2 OpenAI-compatible configuration is missing.');
console.log('ORBIT X v1428 integration checks passed: '+checked+' inline scripts; LaTeX renderer and horizontal table pointer-drag; Persian TTS bridge; three model routes including GapGPT; five-slot migration; provider disclosure; Exa source list; live processing status; Neon history.');
