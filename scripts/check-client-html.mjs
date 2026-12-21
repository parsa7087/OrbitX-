import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';

const root=process.cwd();
const partDir=path.join(root,'client','parts','v1361');
const parts=await Promise.all(Array.from({length:15},(_,i)=>
  readFile(path.join(partDir,'part-'+String(i+1).padStart(3,'0')+'.txt'),'utf8')
));
const html=parts.join('');
if(!html.trimStart().startsWith('<!DOCTYPE html>')) {
  throw new Error('ORBIT X assembled HTML does not start with a doctype.');
}
const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)];
const unusualCloseTag='<SCRIPT data-x="1">x</SCRIPT\t\n bar>';
const closeTagMatches=[...unusualCloseTag.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)];
if(closeTagMatches.length!==1||closeTagMatches[0][2]!=='x') {
  throw new Error('The HTML script parser must handle case-insensitive tags and whitespace in end tags.');
}
let checked=0;
for(let i=0;i<scripts.length;i++){
  const attrs=scripts[i][1]||'';
  const body=scripts[i][2]||'';
  if(/\bsrc\s*=/i.test(attrs)||!body.trim())continue;
  const type=(attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i)||[])[1]||'text/javascript';
  if(!/^(?:text|application)\/(?:javascript|ecmascript)$/i.test(type))continue;
  try{
    new vm.Script(body,{filename:'ORBIT_X_inline_script_'+(i+1)+'.js'});
    checked++;
  }catch(error){
    throw new Error('Inline browser script '+(i+1)+' failed syntax validation: '+error.message);
  }
}
if(checked<100)throw new Error('Unexpectedly few inline scripts were syntax-checked: '+checked);
const chatPart=parts[12];
const historyPart=parts[13];

const offlineGateMatch=chatPart.match(/function orbitLocalRepliesAllowed\(\)\{[\s\S]*?\n\}/);
if(!offlineGateMatch)throw new Error('The local-response offline gate is missing.');
const runOfflineGate=onlineState=>{
 const sandbox={};
 if(onlineState!=='missing')sandbox.navigator={onLine:onlineState};
 vm.runInNewContext(offlineGateMatch[0]+'\nglobalThis.__offlineAllowed=orbitLocalRepliesAllowed();',sandbox);
 return sandbox.__offlineAllowed;
};
if(runOfflineGate(true)!==false||runOfflineGate(false)!==true||runOfflineGate('missing')!==false){
 throw new Error('The local responder must be enabled only when navigator.onLine is explicitly false.');
}
const submitStart=chatPart.indexOf('function submit(value){');
const submitEnd=chatPart.indexOf("input.addEventListener('input',sync);",submitStart);
if(submitStart<0||submitEnd<0||submitEnd<=submitStart)throw new Error('The AI chat submit function boundaries are missing.');
const submitSource=chatPart.slice(submitStart,submitEnd);
const onlineStart=submitSource.indexOf('if(!offlineLocalAllowed){');
const localStart=submitSource.indexOf('result=respond(q);');
if(!submitSource.includes('const offlineLocalAllowed=orbitLocalRepliesAllowed();')||
   onlineStart<0||localStart<0||localStart<onlineStart||
   !submitSource.includes('orbitRemoteReply(q,extra)')||
   !submitSource.includes('else if(rich){')||
   !submitSource.includes('offlineLocalAllowed?orbitUnknownReply(q):')||
   submitSource.includes('const remoteRequired=rich||!localMath')||
   /isLikelyMathInput\(q\)/.test(submitSource)){
 throw new Error('AI chat routing must use remote AI for every online prompt and only call local respond() in the explicit offline branch.');
}
const onlineFlow=submitSource.slice(onlineStart,localStart);
if(onlineFlow.includes('respond(q)')||onlineFlow.includes('orbitUnknownReply(q)')){
 throw new Error('Online requests must never fall through to the local response engine or local unknown-answer fallback.');
}
console.log('ORBIT X routing regression checks passed: online always remote; local responder enabled only on explicit offline state.');

const botSource=parts[12],botMotion=parts[13],panelMotion=parts[14];
if(!panelMotion.includes('const HEAVY={calc:1,tools:1,history:1,math:1,themes:1,bot:1};')||
   !panelMotion.includes("const botEnter=to==='bot';")||
   !panelMotion.includes("duration:low?250:(botEnter?260:560)")||
   !panelMotion.includes('#botPanel.panel.active{animation:none!important}')){
 throw new Error('The bot tab must use its short, single-layer entrance and skip the old ghost/height/stagger path.');
}
if(botMotion.includes("setInterval(()=>{if(panel.classList.contains('active'))syncHas()},500)")||
   !botMotion.includes("new MutationObserver(syncHas).observe(send,{attributes:true,attributeFilter:['disabled']})")){
 throw new Error('Composer send-state updates must be event-driven, without a 500 ms polling timer.');
}
if(!botMotion.includes("document.activeElement!==chatInput&&!root.classList.contains('obot-kb')&&!root.classList.contains('obot-kbmin')&&!panel.classList.contains('obot-typing')")||
   !botMotion.includes("new MutationObserver(syncPlayLoop).observe(root,{attributes:true,attributeFilter:['class']})")||
   !botMotion.includes("new MutationObserver(syncPlayLoop).observe(panel,{attributes:true,attributeFilter:['class']})")){
 throw new Error('The hidden bot playroom and full-screen halo must pause while the composer is focused or the keyboard is open, then resume on state changes.');
}
if(!botMotion.includes("compose.addEventListener('input',()=>{if(document.activeElement===chatInput)return;S.energy=Math.min(1,S.energy+.28);wake();},{passive:true})")){
 throw new Error('Keystrokes must not restart the expensive decorative halo canvas loop.');
}
const gestureAt=botMotion.indexOf('Throttle before walking the message DOM');
const lookupAt=botMotion.indexOf('const n=lastBot(),av=avOf(n)',gestureAt);
if(gestureAt<0||lookupAt<0||botMotion.indexOf('now-typedAt<9000',gestureAt)>lookupAt){
 throw new Error('Optional robot listening gestures must be throttled before searching recent chat messages on every keystroke.');
}
if(!botSource.includes("const frameFloor=matchMedia('(pointer:coarse)').matches?36:24;")||
   !botSource.includes('if(now-lastFrameAt<frameFloor)')){
 throw new Error('Decorative robot eye-follow updates must be frame-capped on touch devices.');
}
console.log('ORBIT X bot performance checks passed: fast panel entrance, zero composer polling, keyboard-aware canvas suspension, throttled input listeners, and capped gaze animation.');


const renderer=await readFile(path.join(root,'public','orbitx-message-renderer.js'),'utf8');
const rendererCss=await readFile(path.join(root,'public','orbitx-message-renderer.css'),'utf8');
if(!rendererCss.includes('touch-action:pan-x pan-y') ||
   !rendererCss.includes('min-width:max(100%,560px)') ||
   !parts[14].includes('orbitx-v1362-mobile-table-horizontal-scroll') ||
   !parts[14].includes('html.obot-kb.obot-full #botPanel .obot-log *{') ||
   !parts[14].includes('touch-action:auto!important')) {
  throw new Error('Mobile chat tables must keep a horizontally scrollable touch area in normal and fullscreen/keyboard modes.');
}

if(!historyPart.includes("typeof m.dataset.orbitRaw==='string'")) {
  throw new Error('Chat history persistence must save the original raw Markdown/LaTeX source, not rendered textContent.');
}
if(!historyPart.includes("d.dataset.orbitRaw=String(m.t??'');d.textContent=m.t;log.append(d);")) {
  throw new Error('Restored chat messages must retain their original raw source before Markdown/KaTeX rendering.');
}
if(!renderer.includes('function mathFence(state,startLine,endLine,silent)') ||
   !renderer.includes("markdown.block.ruler.before('fence','ox_math_fence',mathFence") ||
   !renderer.includes("const options={throwOnError:true") ||
   !renderer.includes('class="ox-math-unparsed"')) {
  throw new Error('LaTeX recovery must parse explicit math fences and avoid code-styled parse-error output.');
}
if(!renderer.includes('const text=String(raw??\'\');') ||
   !renderer.includes('if(markImageMessage(el,text))return true;') ||
   !renderer.includes('el.dataset.orbitRaw=text;') ||
   !renderer.includes('const adapter=window.ORBITXLatexDocument;') ||
   !renderer.includes('const prepared=adapter&&typeof adapter.preprocess===\'function\'?adapter.preprocess(text):text;') ||
   !renderer.includes('const renderEnv={orbitMathMacros:{},orbitMathCache:new Map(),orbitMathRevision:0};') ||
   !renderer.includes('const html=md.render(prepared,renderEnv);') ||
   !renderer.includes('el.innerHTML=html;')) {
  throw new Error('Markdown/KaTeX renderer must preserve the raw LaTeX source, preprocess full documents, and scope macros per message before replacing message HTML.');
}
if(!renderer.includes("function isKeptChild(child)") ||
   !renderer.includes("function messageText(el){return Array.from(el.childNodes||[]).filter(node=>!(node.nodeType===1&&isKeptChild(node))).map(node=>node.textContent||'').join('');}") ||
   !renderer.includes("el.dataset.orbitRaw!==undefined?el.dataset.orbitRaw:messageText(el)")) {
  throw new Error('Renderer rescans must prefer preserved raw Markdown/LaTeX and exclude preserved media nodes from the raw text fallback.');
}
const aiSlotPart=parts[13];
const serverSource=await readFile(path.join(root,'server.js'),'utf8');
if(!aiSlotPart.includes("const CLOUDFLARE_SLOT_INDEX=2,GROQ_SLOT_INDEX=3;") ||
   !aiSlotPart.includes("e:'/api/chat/cloudflare',m:'@cf/google/gemma-4-26b-a4b-it',kind:'cloudflare'")) {
  throw new Error('Cloudflare Workers AI must occupy the fixed third AI slot while Groq remains in slot four.');
}
if(!aiSlotPart.includes("if(i===GROQ_SLOT_INDEX||i===CLOUDFLARE_SLOT_INDEX)return;") ||
   !aiSlotPart.includes("AIS.slots[CLOUDFLARE_SLOT_INDEX]=CLOUDFLARE_SLOT;")) {
  throw new Error('The Cloudflare slot must be protected from accidental editing and survive saved-slot migration.');
}
if(!serverSource.includes("const cloudflareVisionModel = DEFAULT_CLOUDFLARE_VISION_MODEL;") ||
   !serverSource.includes("const maxCompletionTokens = wantsDeepThink ? 8192 : 4096;")) {
  throw new Error('Cloudflare vision must remain pinned to Gemma 4 and output token budgets must stay bounded.');
}
if(!serverSource.includes("process.env.CLOUDFLARE_API_TOKEN") ||
   !serverSource.includes("process.env.CLOUDFLARE_ACCOUNT_ID") ||
   !/baseURL:\s*'https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/'\s*\+\s*cloudflareAccountId\s*\+\s*'\/ai\/v1'/.test(serverSource) ||
   !serverSource.includes("app.post('/api/chat/cloudflare'") ||
   !serverSource.includes("CLOUDFLARE_NOT_CONFIGURED")) {
  throw new Error('The server-side Cloudflare Workers AI route and secure environment-based credentials are required.');
}
if(!serverSource.includes("/ai/websearch/") ||
   !serverSource.includes("provider: 'exa'") ||
   !serverSource.includes("gateway: { id: 'default' }") ||
   !serverSource.includes("CLOUDFLARE_WEB_SEARCH_PAYMENT_REQUIRED") ||
   serverSource.includes("CLOUDFLARE_WEB_SEARCH_UNAVAILABLE")) {
  throw new Error('Cloudflare Web Search must use the official account API through the default AI Gateway with bounded results and clear billing errors.');
}
// Gemma 4 is the selected text model and remains pinned for vision as well.
// Cloudflare Web Search uses the same least-privilege account token as Workers AI.
if(!serverSource.includes("const CLOUDFLARE_TEXT_MODELS = new Set([") ||
   !serverSource.includes("'@cf/google/gemma-4-26b-a4b-it'") ||
   serverSource.includes("'@cf/zai-org/glm-4.7-flash'")) {
  throw new Error('Only the intended Gemma 4 text model should be allowed in the Cloudflare text slot.');
}
if(serverSource.includes("CEREBRAS_API_KEY") || serverSource.includes("/api/chat/cerebras") ||
   aiSlotPart.includes("n:'Cerebras") || aiSlotPart.includes("'/api/chat/cerebras'")) {
  throw new Error('The active Cerebras server route and visible third-slot configuration must be removed.');
}
if(/CLOUDFLARE_API_TOKEN\s*[:=]\s*['"][^'"]+['"]/.test(aiSlotPart)) {
  throw new Error('Cloudflare API credentials must never be embedded in browser code.');
}
if(chatPart.includes('return;\\n el.dataset.orbitRaw=t;')) {
  throw new Error('Chat stream contains a literal escaped newline that would break JavaScript parsing.');
}
console.log('ORBIT X client syntax check passed: '+checked+' inline scripts, '+parts.length+' source parts.');
