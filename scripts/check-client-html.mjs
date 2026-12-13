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
if(chatPart.includes('return;\\n el.dataset.orbitRaw=t;')) {
  throw new Error('Chat stream contains a literal escaped newline that would break JavaScript parsing.');
}
console.log('ORBIT X client syntax check passed: '+checked+' inline scripts, '+parts.length+' source parts.');
