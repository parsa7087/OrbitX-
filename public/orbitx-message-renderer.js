(()=>{'use strict';
if(!window.markdownit||!window.katex)return;
const katexOptions={throwOnError:false,trust:false,strict:'ignore',maxExpand:1000,maxSize:10,output:'htmlAndMathml'};
const md=new window.markdownit({html:false,linkify:true,breaks:true,typographer:false});
md.disable(['image']);
function readBalancedGroup(src,openAt){
 let depth=0;
 for(let i=openAt;i<src.length;i++){
  if(src[i]==='(')depth++;
  else if(src[i]===')'&&--depth===0)return {inner:src.slice(openAt+1,i),end:i+1};
 }
 return null;
}
function plainMath(state,silent){
 const src=state.src,pos=state.pos,tail=src.slice(pos);let tex='',length=0;
 const root=/^(?:sqrt|squrt|cbrt)\s*\(/i.exec(tail);
 if(root){
  const group=readBalancedGroup(src,pos+root[0].lastIndexOf('('));
  if(!group||!group.inner.trim())return false;
  tex=(/^cbrt/i.test(root[0])?'\\sqrt[3]{':'\\sqrt{')+group.inner+'}';length=group.end-pos;
 }else if(tail[0]==='√'||tail[0]==='∛'){
  const cube=tail[0]==='∛',next=tail.slice(1);
  if(next[0]==='('){
   const group=readBalancedGroup(src,pos+1);
   if(!group||!group.inner.trim())return false;
   tex=(cube?'\\sqrt[3]{':'\\sqrt{')+group.inner+'}';length=group.end-pos;
  }else{
   const atom=/^([A-Za-zΑ-Ωα-ωΔπ]|[0-9]+|\\[A-Za-z]+)/u.exec(next);
   if(!atom)return false;
   tex=(cube?'\\sqrt[3]{':'\\sqrt{')+atom[0]+'}';length=1+atom[0].length;
  }
 }else{
  const power=/^([A-Za-zΑ-Ωα-ωΔπ]|[0-9]+)\s*\^\s*(\{[^{}\n]{1,40}\}|[+-]?\d{1,4})/u.exec(tail);
  if(power){const exponent=power[2][0]==='{'?power[2].slice(1,-1):power[2];tex=power[1]+'^{'+exponent+'}';length=power[0].length;}
  else{
   const sub=/^([A-Za-zΑ-Ωα-ωΔπ])_([A-Za-z0-9]+|\{[^{}\n]{1,30}\})/u.exec(tail);
   if(!sub)return false;
   const index=sub[2][0]==='{'?sub[2].slice(1,-1):sub[2];tex=sub[1]+'_{'+index+'}';length=sub[0].length;
  }
 }
 if(!length)return false;
 if(!silent){const token=state.push('ox_math_inline','math',0);token.content=tex;}
 state.pos+=length;return true;
}
function mathInline(state,silent){
 const src=state.src,pos=state.pos;let open='',close='';
 if(src.slice(pos,pos+2)==='\\('){open='\\(';close='\\)';}
 else if(src[pos]==='$'&&src.slice(pos,pos+2)!=='$$'){open='$';close='$';}
 else return false;
 const start=pos+open.length,end=src.indexOf(close,start);
 if(end<0||end===start)return false;
 const content=src.slice(start,end);
 if(!content.trim()||(/^\s|\s$/.test(content)))return false;
 if(open==='$'&&/[0-9]/.test(content)&&/^\d+(?:[.,]\d+)?$/.test(content))return false;
 if(!silent){const token=state.push('ox_math_inline','math',0);token.content=content.trim();}
 state.pos=end+close.length;return true;
}
function mathBlock(state,startLine,endLine,silent){
 const pos=state.bMarks[startLine]+state.tShift[startLine],max=state.eMarks[startLine];
 const line=state.src.slice(pos,max).trim();let open='',close='';
 if(line.startsWith('$$')){open='$$';close='$$';}
 else if(line.startsWith('\\[')){open='\\[';close='\\]';}
 else return false;
 let content=line.slice(open.length).trim(),last=content.lastIndexOf(close),lastLine=startLine;
 if(last>=0)content=content.slice(0,last).trim();
 else{
  const chunks=[content];let found=false,next=startLine+1;
  for(;next<endLine;next++){
   const p=state.bMarks[next]+state.tShift[next],e=state.eMarks[next],part=state.src.slice(p,e),at=part.indexOf(close);
   if(at>=0){chunks.push(part.slice(0,at));found=true;break;}
   chunks.push(part);
  }
  if(!found)return false;
  content=chunks.join('\n').trim();lastLine=next;
 }
 if(!content)return false;
 if(silent)return true;
 const token=state.push('ox_math_block','div',0);token.block=true;token.content=content;token.map=[startLine,lastLine+1];state.line=lastLine+1;return true;
}
md.inline.ruler.before('escape','ox_plain_math',plainMath);
md.inline.ruler.before('escape','ox_math_inline',mathInline);
md.block.ruler.before('fence','ox_math_block',mathBlock,{alt:['paragraph','reference','blockquote','list']});
function renderMath(tex,display){
 try{return window.katex.renderToString(tex,Object.assign({},katexOptions,{displayMode:!!display}));}
 catch(_){return '<code>'+String(tex).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</code>';}
}
md.renderer.rules.ox_math_inline=(tokens,idx)=>renderMath(tokens[idx].content,false);
md.renderer.rules.ox_math_block=(tokens,idx)=>'<div class="ox-math-display">'+renderMath(tokens[idx].content,true)+'</div>\n';
const defaultLinkOpen=md.renderer.rules.link_open||((tokens,idx,options,env,self)=>self.renderToken(tokens,idx,options));
md.renderer.rules.link_open=(tokens,idx,options,env,self)=>{
 const token=tokens[idx];token.attrSet('target','_blank');token.attrSet('rel','noopener noreferrer');
 return defaultLinkOpen(tokens,idx,options,env,self);
};
function render(el,raw){
 if(!el)return false;
 const text=String(raw??'');
 el.dataset.orbitRaw=text;el.dataset.orbitxRendered='1';el.classList.add('ox-markdown');
 el.innerHTML=md.render(text);return true;
}
function scan(root){
 const base=root&&root.querySelectorAll?root:document;
 base.querySelectorAll('#botPanel .obot-msg.bot:not(.obot-dots)').forEach(el=>{
  if(el.dataset.orbitxRendered==='1')return;
  render(el,el.dataset.orbitRaw||el.textContent||'');
 });
}
window.ORBITXMessageRenderer={render,scan,version:'1.0.0-katex-markdown-it'};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>scan());else scan();
})();