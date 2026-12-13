import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';

const root=process.cwd();
const partDir=path.join(root,'public','orbitx-v1361-parts');
const parts=await Promise.all(Array.from({length:15},(_,i)=>
  readFile(path.join(partDir,'part-'+String(i+1).padStart(3,'0')+'.txt'),'utf8')
));
const html=parts.join('');
if(!html.trimStart().startsWith('<!DOCTYPE html>')) {
  throw new Error('ORBIT X assembled HTML does not start with a doctype.');
}
const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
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
const renderer=await readFile(path.join(root,'public','orbitx-message-renderer.js'),'utf8');
if(!historyPart.includes("typeof m.dataset.orbitRaw==='string'")) {
  throw new Error('Chat history persistence must save the original raw Markdown/LaTeX source, not rendered textContent.');
}
if(!historyPart.includes("d.dataset.orbitRaw=String(m.t??'');d.textContent=m.t;log.append(d);")) {
  throw new Error('Restored chat messages must retain their original raw source before Markdown/KaTeX rendering.');
}
if(!renderer.includes('const text=String(raw??\'\');el.dataset.orbitRaw=text;') || !renderer.includes('const html=md.render(text);\n  el.innerHTML=html;')) {
  throw new Error('Markdown/KaTeX renderer must preserve the original source before replacing message HTML.');
}
if(!renderer.includes("el.dataset.orbitRaw!==undefined?el.dataset.orbitRaw:el.textContent||''")) {
  throw new Error('Renderer rescans must prefer preserved raw Markdown/LaTeX over rendered DOM text.');
}
const aiSlotPart=parts[13];
const serverSource=await readFile(path.join(root,'server.js'),'utf8');
if(!aiSlotPart.includes("const CEREBRAS_SLOT_INDEX=2,GROQ_SLOT_INDEX=3;") ||
   !aiSlotPart.includes("e:'/api/chat/cerebras',m:'qwen-3.8-27b',kind:'cerebras'")) {
  throw new Error('Cerebras must occupy the fixed third AI slot while Groq remains in slot four.');
}
if(!aiSlotPart.includes("if(i===GROQ_SLOT_INDEX||i===CEREBRAS_SLOT_INDEX)return;") ||
   !aiSlotPart.includes("AIS.slots[CEREBRAS_SLOT_INDEX]=CEREBRAS_SLOT;")) {
  throw new Error('The Cerebras slot must be protected from accidental editing and survive saved-slot migration.');
}
if(!serverSource.includes("process.env.CEREBRAS_API_KEY") ||
   !serverSource.includes("baseURL: 'https://api.cerebras.ai/v1'") ||
   !serverSource.includes("app.post('/api/chat/cerebras'") ||
   !serverSource.includes("CEREBRAS_NOT_CONFIGURED")) {
  throw new Error('The server-side Cerebras API route and secure environment-based key are required.');
}
if(/CEREBRAS_API_KEY\s*[:=]\s*['"][^'"]+['"]/.test(aiSlotPart)) {
  throw new Error('Cerebras API credentials must never be embedded in browser code.');
}
if(chatPart.includes('return;\\n el.dataset.orbitRaw=t;')) {
  throw new Error('Chat stream contains a literal escaped newline that would break JavaScript parsing.');
}
console.log('ORBIT X client syntax check passed: '+checked+' inline scripts, '+parts.length+' source parts.');
