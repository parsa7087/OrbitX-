(()=>{'use strict';
const SCRIPT_MD='/vendor/markdown-it/markdown-it.umd.min.js';
const SCRIPT_TEX='/vendor/katex/katex.min.js';
const STYLE_TEX='/vendor/katex/katex.min.css';
let md=null,observer=null,bootPromise=null,cssReady=false,nextRetry=0;
const mathHtmlCache=new Map();
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function loadScript(src,test){
 if(test())return Promise.resolve(true);
 return new Promise(resolve=>{
  const script=document.createElement('script');script.src=src;script.async=true;
  script.onload=()=>resolve(!!test());script.onerror=()=>resolve(false);
  document.head.appendChild(script);
 });
}
function loadStyle(){
 if(cssReady||document.querySelector('link[href="'+STYLE_TEX+'"]')){cssReady=true;return;}
 const link=document.createElement('link');link.rel='stylesheet';link.href=STYLE_TEX;
 link.onload=()=>{cssReady=true;};document.head.appendChild(link);
}
function readBalancedGroup(src,openAt){
 let depth=0;
 for(let i=openAt;i<src.length;i++){
  if(src[i]==='(')depth++;
  else if(src[i]===')'){depth--;if(depth===0)return{inner:src.slice(openAt+1,i),end:i+1};}
 }
 return null;
}
function escapedAt(src,index){
 let n=0;for(let i=index-1;i>=0&&src[i]==='\\';i--)n++;
 return(n&1)===1;
}
function findClose(src,token,from,dollar){
 for(let i=from;i<=src.length-token.length;i++){
  if(src.slice(i,i+token.length)!==token||escapedAt(src,i))continue;
  if(dollar&&(src[i-1]==='$'||src[i+1]==='$'))continue;
  return i;
 }
 return-1;
}
function stripOuterMathDelimiters(value){
 let s=String(value||'').trim();
 const pairs=[['$$','$$'],['\\[','\\]'],['\\(','\\)'],['\\\\[','\\\\]'],['\\\\(','\\\\)'],['$','$']];
 for(const pair of pairs){
  const open=pair[0],close=pair[1];
  if(s.startsWith(open)&&s.endsWith(close)&&s.length>open.length+close.length){
   s=s.slice(open.length,-close.length).trim();break;
  }
 }
 return s;
}
function normalizeTex(tex){
 let s=stripOuterMathDelimiters(tex).replace(/\r\n?/g,'\n').trim();
 s=s.replace(/\\begin\{equation\*?\}/g,'').replace(/\\end\{equation\*?\}/g,'')
  .replace(/\\begin\{displaymath\}/g,'').replace(/\\end\{displaymath\}/g,'')
  .replace(/\\begin\{(?:align|flalign|eqnarray)\*?\}/g,'\\begin{aligned}').replace(/\\end\{(?:align|flalign|eqnarray)\*?\}/g,'\\end{aligned}')
  .replace(/\\begin\{gather\*?\}/g,'\\begin{gathered}').replace(/\\end\{gather\*?\}/g,'\\end{gathered}')
  .replace(/\\begin\{multline\*?\}/g,'\\begin{gathered}').replace(/\\end\{multline\*?\}/g,'\\end{gathered}');
 return s;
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
  const power=/^([A-Za-zΑ-Ωα-ωΔπ]|[0-9]+)\s*\^\s*(\{[^{}\n]{1,80}\}|[+-]?\d{1,5})/u.exec(tail);
  const sub=/^([A-Za-zΑ-Ωα-ωΔπ])_([A-Za-z0-9]+|\{[^{}\n]{1,50}\})/u.exec(tail);
  const supers=/^([A-Za-zΑ-Ωα-ωΔπ0-9])([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)/u.exec(tail);
  const subs=/^([A-Za-zΑ-Ωα-ωΔπ])([₀₁₂₃₄₅₆₇₈₉₊₋]+)/u.exec(tail);
  if(power){const exponent=power[2][0]==='{'?power[2].slice(1,-1):power[2];tex=power[1]+'^{'+exponent+'}';length=power[0].length;}
  else if(sub){const index=sub[2][0]==='{'?sub[2].slice(1,-1):sub[2];tex=sub[1]+'_{'+index+'}';length=sub[0].length;}
  else if(supers){const map={'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁺':'+','⁻':'-'};tex=supers[1]+'^{'+[...supers[2]].map(x=>map[x]).join('')+'}';length=supers[0].length;}
  else if(subs){const map={'₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6','₇':'7','₈':'8','₉':'9','₊':'+','₋':'-'};tex=subs[1]+'_{'+[...subs[2]].map(x=>map[x]).join('')+'}';length=subs[0].length;}
  else return false;
 }
 if(!length)return false;
 if(!silent){const token=state.push('ox_math_inline','math',0);token.content=tex;}
 state.pos+=length;return true;
}
function mathInline(state,silent){
 const src=state.src,pos=state.pos;let open='',close='',dollar=false,singleDollar=false,inlineDisplay=false;
 if(src.slice(pos,pos+3)==='\\\\('&&!escapedAt(src,pos)){open='\\\\(';close='\\\\)';}
 else if(src.slice(pos,pos+3)==='\\\\['&&!escapedAt(src,pos)){open='\\\\[';close='\\\\]';inlineDisplay=true;}
 else if(src.slice(pos,pos+2)==='\\('&&!escapedAt(src,pos)){open='\\(';close='\\)';}
 else if(src.slice(pos,pos+2)==='\\['&&!escapedAt(src,pos)){open='\\[';close='\\]';inlineDisplay=true;}
 else if(src.slice(pos,pos+2)==='$$'&&!escapedAt(src,pos)){open='$$';close='$$';dollar=true;inlineDisplay=true;}
 else if(src[pos]==='$'&&!escapedAt(src,pos)){open='$';close='$';dollar=true;singleDollar=true;}
 else return false;
 const start=pos+open.length,end=findClose(src,close,start,dollar);
 if(end<0||end===start)return false;
 const content=src.slice(start,end).trim();
 if(!content)return false;
 if(singleDollar&&/[0-9]/.test(content)&&/^\d+(?:[.,]\d+)?$/.test(content))return false;
 let tex=normalizeTex(content);
 if(inlineDisplay&&!/\\displaystyle\b/.test(tex))tex='\\displaystyle '+tex;
 if(!silent){const token=state.push('ox_math_inline','math',0);token.content=tex;}
 state.pos=end+close.length;return true;
}
function bracketMath(state,silent){
 const src=state.src,pos=state.pos;
 if(src[pos]!=='['||escapedAt(src,pos))return false;
 let depth=0,end=-1;
 for(let i=pos;i<src.length;i++){
  if(escapedAt(src,i))continue;
  if(src[i]==='[')depth++;
  else if(src[i]===']'&&--depth===0){end=i;break;}
 }
 if(end<0)return false;
 const after=src.slice(end+1).trimStart();
 // Keep Markdown links, reference links, and ordinary square-bracket prose untouched.
 if(after[0]==='('||after[0]==='[')return false;
 const raw=src.slice(pos+1,end),tex=raw.trim();
 if(!tex||tex.length>1800||/[\n\r]/.test(tex))return false;
 const hasTexCommand=/\\(?:frac|dfrac|tfrac|sqrt|root|pi|pm|mp|theta|varphi|phi|int|iint|iiint|sum|prod|lim|sin|cos|tan|log|ln|cdot|times|infty|alpha|beta|gamma|Delta|nabla|partial|rightarrow|leq|geq|neq|approx|left|right|begin|mathrm|text)\b/.test(tex);
 const hasStructuredMath=/(?:[A-Za-z0-9])(?:\^\{[^{}]{1,80}\}|_[A-Za-z0-9{])/.test(tex)&&/[=<>+*/−×÷]/.test(tex);
 if(!hasTexCommand&&!hasStructuredMath)return false;
 if(!silent){const token=state.push('ox_math_inline','math',0);token.content=normalizeTex(tex);}
 state.pos=end+1;return true;
}
function looksLikeMathFence(source){
 const s=String(source||'').trim();
 if(!s||s.length>16000)return false;
 if(/\b(?:function|const|let|var|return|import|export|console\.|class|def|print|public\s+static|SELECT\s+|<\/?[A-Za-z])/i.test(s))return false;
 const command=/\\(?:frac|dfrac|tfrac|sqrt|sum|prod|int|iint|lim|sin|cos|tan|log|ln|cdot|times|infty|alpha|beta|gamma|delta|theta|pi|left|right|begin|end|mathrm|operatorname|mathbb|overline|underline|vec|pm|mp|partial|nabla|boxed|cases|text)\b/i.test(s);
 const structured=/(?:[A-Za-z0-9])(?:\^\{?[\w+-]+|_[A-Za-z0-9{])/.test(s)&&/[=<>+*/−×÷]/.test(s);
 return command||structured;
}
function mathFence(state,startLine,endLine,silent){
 const p=state.bMarks[startLine]+state.tShift[startLine],e=state.eMarks[startLine];
 const first=state.src.slice(p,e),open=/^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(first);
 if(!open)return false;
 const marker=open[1],char=marker[0],minLength=marker.length,info=(open[2]||'').trim();
 if(char==='\x60'&&info.includes('\x60'))return false;
 const language=(info.match(/^([^\s{]+)/)||[])[1]||'';
 const explicit=/^(?:latex|tex|math|mathjax|katex|equation|equations|displaymath)$/i.test(language);
 if(language&&!explicit)return false;
 let closeLine=-1,contentLines=[];
 for(let line=startLine+1;line<endLine;line++){
  const bp=state.bMarks[line]+state.tShift[line],be=state.eMarks[line],value=state.src.slice(bp,be);
  const closing=/^ {0,3}(\x60{3,}|~{3,})\s*$/.exec(value);
  if(closing&&closing[1][0]===char&&closing[1].length>=minLength){closeLine=line;break;}
  contentLines.push(value);
 }
 const nextLine=closeLine>=0?closeLine+1:endLine;
 const source=contentLines.join('\n');
 if(!explicit&&!looksLikeMathFence(source))return false;
 if(!source.trim())return false;
 if(silent)return true;
 const token=state.push('ox_math_block','div',0);
 token.block=true;token.content=normalizeTex(source);token.map=[startLine,nextLine];
 state.line=nextLine;
 return true;
}
function mathBlock(state,startLine,endLine,silent){
 const pos=state.bMarks[startLine]+state.tShift[startLine],max=state.eMarks[startLine];
 const line=state.src.slice(pos,max).trim();let open='',close='',env='';
 if(line.startsWith('$$')){open='$$';close='$$';}
 else if(line.startsWith('\\[')){open='\\[';close='\\]';}
 else{
  const m=/^\\begin\{(equation\*?|displaymath|align\*?|gather\*?|multline\*?|aligned|gathered|split|cases|matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|smallmatrix|array)\}/.exec(line);
  if(!m)return false;env=m[1];open=m[0];close='\\end{'+env+'}';
 }
 let first=line.slice(open.length),chunks=[],lastLine=startLine,at=findClose(first,close,0,false),content='';
 if(at>=0){
  if(first.slice(at+close.length).trim())return false;
  content=first.slice(0,at);
 }else{
  chunks.push(first);let found=false;
  for(let next=startLine+1;next<endLine;next++){
   const p=state.bMarks[next]+state.tShift[next],e=state.eMarks[next],part=state.src.slice(p,e);
   const index=findClose(part,close,0,false);
   if(index>=0){
    if(part.slice(index+close.length).trim())return false;
    chunks.push(part.slice(0,index));found=true;lastLine=next;break;
   }
   chunks.push(part);lastLine=next;
  }
  if(!found)return false;
  content=chunks.join('\n');
 }
 if(env&&!/^(?:equation\*?|displaymath)$/.test(env))content='\\begin{'+env+'}\n'+content+'\n\\end{'+env+'}';
 content=normalizeTex(content);
 if(!content)return false;
 if(silent)return true;
 const token=state.push('ox_math_block','div',0);token.block=true;token.content=content;token.map=[startLine,lastLine+1];state.line=lastLine+1;return true;
}

function findTexGroup(source,openAt){
 if(source[openAt]!=='{')return null;let depth=0;
 for(let i=openAt;i<source.length;i++){if(escapedAt(source,i))continue;if(source[i]==='{')depth++;else if(source[i]==='}'&&--depth===0)return{inner:source.slice(openAt+1,i),end:i+1};}
 return null;
}
function findTexEnvironment(source,name,from=0){
 const re=/\\(begin|end)\{([A-Za-z*]+)\}/g;re.lastIndex=from;let depth=0,start=-1,contentStart=-1,m;
 while((m=re.exec(source))){if(m[2]!==name)continue;if(m[1]==='begin'){if(depth===0){start=m.index;contentStart=re.lastIndex;}depth++;}else if(depth>0){depth--;if(depth===0)return{start,contentStart,end:re.lastIndex,content:source.slice(contentStart,m.index)};}}
 return null;
}
function readTexCommandGroup(source,command){
 const marker='\\'+command,i=source.indexOf(marker);if(i<0)return null;let at=i+marker.length;
 while(/\s/.test(source[at]||''))at++;
 if(source[at]==='['){const e=source.indexOf(']',at+1);if(e>=0)at=e+1;while(/\s/.test(source[at]||''))at++;}
 const group=findTexGroup(source,at);return group?{start:i,end:group.end,value:group.inner}:null;
}
function splitTexRow(row,sep){
 const cells=[];let start=0,depth=0,mode='';
 for(let i=0;i<row.length;i++){
  if(mode){if(mode==='dollar'&&row.slice(i,i+2)==='$'&&!escapedAt(row,i)){mode='';i++;continue;}if(mode==='dollar'&&row[i]==='
 const markdown=new window.markdownit({html:false,linkify:false,breaks:true,typographer:false});
 // Links belong in the dedicated Sources disclosure, not inside assistant message text.
 const stripChatUrls=value=>String(value).replace(/\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'\x60]+/gi,match=>{
  const trailing=match.match(/[.,!?;:،؛؟)\]\}»]+$/)?.[0]||'';
  return trailing;
 });
 const escapeChatText=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 markdown.renderer.rules.text=(tokens,index)=>escapeChatText(stripChatUrls(tokens[index].content));
 markdown.disable(['image']);
 // Run before Markdown's generic text rule consumes a possible math expression.
 markdown.inline.ruler.before('text','ox_plain_math',plainMath);
 markdown.inline.ruler.before('text','ox_math_inline',mathInline);
 markdown.inline.ruler.before('text','ox_bracket_math',bracketMath);
 markdown.block.ruler.before('fence','ox_math_block',mathBlock,{alt:['paragraph','reference','blockquote','list']});
 markdown.block.ruler.before('fence','ox_math_fence',mathFence,{alt:['paragraph','reference','blockquote','list']});
 const options={throwOnError:true,trust:false,strict:'ignore',maxExpand:1000,maxSize:20,output:'htmlAndMathml'};
 const renderMath=(tex,display)=>{
  const source=normalizeTex(tex),key=(display?'d:':'i:')+source;
  const cached=mathHtmlCache.get(key);
  if(cached!==undefined){mathHtmlCache.delete(key);mathHtmlCache.set(key,cached);return cached;}
  let html='',lastError=null;
  const candidates=[source];
  const unwrapped=source.replace(/^\s*\\begin\{(?:aligned|gathered)\}\s*([\s\S]*?)\s*\\end\{(?:aligned|gathered)\}\s*$/,'$1').trim();
  if(unwrapped&&unwrapped!==source)candidates.push(unwrapped);
  for(const candidate of candidates){
   try{
    const rendered=window.katex.renderToString(candidate,Object.assign({},options,{displayMode:!!display}));
    if(!rendered.includes('katex-error')){html=rendered;break;}
    lastError=new Error('KaTeX returned an invalid-expression marker.');
   }catch(error){lastError=error;}
  }
  if(!html){
   const detail=lastError&&lastError.message?lastError.message:'LaTeX could not be parsed';
   html='<span class="ox-math-unparsed" dir="ltr" title="'+esc(detail)+'">'+esc(source).replace(/\n/g,'<br>')+'</span>';
  }
  mathHtmlCache.set(key,html);
  if(mathHtmlCache.size>180)mathHtmlCache.delete(mathHtmlCache.keys().next().value);
  return html;
 };
 // Markdown table cells are parsed inline. Wrap each generated table in a
 // scroll container while retaining real table semantics and attributes.
 markdown.renderer.rules.table_open=(tokens,index,opts,env,self)=>
  '<div class="ox-table-scroll" role="region" tabindex="0" aria-label="جدول قابل پیمایش / Scrollable table">'+self.renderToken(tokens,index,opts);
 markdown.renderer.rules.table_close=(tokens,index,opts,env,self)=>
  self.renderToken(tokens,index,opts)+'</div>\n';
 markdown.renderer.rules.ox_math_inline=(tokens,index)=>renderMath(tokens[index].content,false);
 markdown.renderer.rules.ox_math_block=(tokens,index)=>'<div class="ox-math-display">'+renderMath(tokens[index].content,true)+'</div>\n';
 // Keep Markdown link labels as ordinary text; never emit clickable anchors in chat messages.
 markdown.renderer.rules.link_open=()=>''; 
 markdown.renderer.rules.link_close=()=>'';
 return markdown;
}
async function ensure(){
 if(md)return true;
 if(bootPromise)return bootPromise;
 if(Date.now()<nextRetry)return false;
 bootPromise=(async()=>{
  if(!window.markdownit)await loadScript(SCRIPT_MD,()=>!!window.markdownit);
  if(!window.katex)await loadScript(SCRIPT_TEX,()=>!!window.katex);
  if(!window.markdownit||!window.katex){nextRetry=Date.now()+5000;return false;}
  loadStyle();md=createMarkdown();nextRetry=0;return true;
 })();
 const ok=await bootPromise;bootPromise=null;
 if(ok){scan(document);observe();try{document.dispatchEvent(new CustomEvent('orbitx:message-renderer-ready'));}catch(_){}}
 return ok;
}
function render(el,raw,force=false){
 if(!el)return false;
 const text=String(raw??'');el.dataset.orbitRaw=text;
 if(!ensureReady()){
  el.dataset.orbitxRenderState='pending';el.classList.add('ox-markdown-pending');
  if(!el.classList.contains('obot-streaming'))el.textContent=text;
  return false;
 }
 if(!force&&el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===text)return true;
 try{
  const html=md.render(text);
  el.innerHTML=html;el.dataset.orbitxRendered='1';el.dataset.orbitxRenderedRaw=text;
  el.dataset.orbitxRenderState='ready';el.classList.remove('ox-markdown-pending');el.classList.add('ox-markdown');
  return true;
 }catch(_){
  el.textContent=text;el.dataset.orbitxRenderState='fallback';el.classList.remove('ox-markdown');
  return false;
 }
}
function ensureReady(){if(md)return true;void ensure();return false;}
function candidates(root){
 const base=root&&root.querySelectorAll?root:document,out=[];
 if(base.matches&&base.matches('#botPanel .obot-msg.bot'))out.push(base);
 if(base.querySelectorAll)base.querySelectorAll('#botPanel .obot-msg.bot').forEach(el=>out.push(el));
 return out;
}
function scan(root){
 if(!md){void ensure();return 0;}
 let count=0;
 candidates(root).forEach(el=>{
  if(el.classList.contains('obot-dots')||el.classList.contains('obot-streaming'))return;
  const raw=el.dataset.orbitRaw!==undefined?el.dataset.orbitRaw:el.textContent||'';
  if(!raw.trim())return;
  if(el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===raw)return;
  if(render(el,raw))count++;
 });
 return count;
}
function observe(){
 if(observer)return;
 const log=document.querySelector('#botPanel .obot-log');if(!log)return;
 let queued=false,roots=new Set();
 const queue=node=>{if(!node||node.nodeType!==1)return;const msg=node.matches&&node.matches('.obot-msg.bot')?node:node.closest&&node.closest('.obot-msg.bot');if(msg)roots.add(msg);if(node.querySelectorAll)node.querySelectorAll('.obot-msg.bot').forEach(x=>roots.add(x));if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;const list=[...roots];roots.clear();list.forEach(el=>scan(el));});};
 observer=new MutationObserver(records=>records.forEach(record=>{
  if(record.type==='attributes'){queue(record.target);return;}
  record.addedNodes&&record.addedNodes.forEach(queue);
  if(record.type==='characterData'&&record.target.parentElement)queue(record.target.parentElement);
 }));
 observer.observe(log,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class']});
 scan(log);
}
window.ORBITXMessageRenderer={render,scan,retry:ensure,version:'1.6.0-latex-fence-recovery'};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{void ensure();},{once:true});
else void ensure();
window.addEventListener('load',()=>{void ensure();scan(document);},{once:true});
})();
&&!escapedAt(row,i)){mode='';continue;}if(mode==='paren'&&row.slice(i,i+2)==='\\)'&&!escapedAt(row,i)){mode='';i++;continue;}if(mode==='bracket'&&row.slice(i,i+2)==='\\]'&&!escapedAt(row,i)){mode='';i++;continue;}continue;}
  if(row.slice(i,i+2)==='\\('&&!escapedAt(row,i)){mode='paren';i++;continue;}if(row.slice(i,i+2)==='\\['&&!escapedAt(row,i)){mode='bracket';i++;continue;}if(row.slice(i,i+2)==='$'&&!escapedAt(row,i)){mode='dollar';i++;continue;}if(row[i]==='
 const markdown=new window.markdownit({html:false,linkify:false,breaks:true,typographer:false});
 // Links belong in the dedicated Sources disclosure, not inside assistant message text.
 const stripChatUrls=value=>String(value).replace(/\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'\x60]+/gi,match=>{
  const trailing=match.match(/[.,!?;:،؛؟)\]\}»]+$/)?.[0]||'';
  return trailing;
 });
 const escapeChatText=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 markdown.renderer.rules.text=(tokens,index)=>escapeChatText(stripChatUrls(tokens[index].content));
 markdown.disable(['image']);
 // Run before Markdown's generic text rule consumes a possible math expression.
 markdown.inline.ruler.before('text','ox_plain_math',plainMath);
 markdown.inline.ruler.before('text','ox_math_inline',mathInline);
 markdown.inline.ruler.before('text','ox_bracket_math',bracketMath);
 markdown.block.ruler.before('fence','ox_math_block',mathBlock,{alt:['paragraph','reference','blockquote','list']});
 markdown.block.ruler.before('fence','ox_math_fence',mathFence,{alt:['paragraph','reference','blockquote','list']});
 const options={throwOnError:true,trust:false,strict:'ignore',maxExpand:1000,maxSize:20,output:'htmlAndMathml'};
 const renderMath=(tex,display)=>{
  const source=normalizeTex(tex),key=(display?'d:':'i:')+source;
  const cached=mathHtmlCache.get(key);
  if(cached!==undefined){mathHtmlCache.delete(key);mathHtmlCache.set(key,cached);return cached;}
  let html='',lastError=null;
  const candidates=[source];
  const unwrapped=source.replace(/^\s*\\begin\{(?:aligned|gathered)\}\s*([\s\S]*?)\s*\\end\{(?:aligned|gathered)\}\s*$/,'$1').trim();
  if(unwrapped&&unwrapped!==source)candidates.push(unwrapped);
  for(const candidate of candidates){
   try{
    const rendered=window.katex.renderToString(candidate,Object.assign({},options,{displayMode:!!display}));
    if(!rendered.includes('katex-error')){html=rendered;break;}
    lastError=new Error('KaTeX returned an invalid-expression marker.');
   }catch(error){lastError=error;}
  }
  if(!html){
   const detail=lastError&&lastError.message?lastError.message:'LaTeX could not be parsed';
   html='<span class="ox-math-unparsed" dir="ltr" title="'+esc(detail)+'">'+esc(source).replace(/\n/g,'<br>')+'</span>';
  }
  mathHtmlCache.set(key,html);
  if(mathHtmlCache.size>180)mathHtmlCache.delete(mathHtmlCache.keys().next().value);
  return html;
 };
 // Markdown table cells are parsed inline. Wrap each generated table in a
 // scroll container while retaining real table semantics and attributes.
 markdown.renderer.rules.table_open=(tokens,index,opts,env,self)=>
  '<div class="ox-table-scroll" role="region" aria-label="جدول قابل پیمایش / Scrollable table">'+self.renderToken(tokens,index,opts);
 markdown.renderer.rules.table_close=(tokens,index,opts,env,self)=>
  self.renderToken(tokens,index,opts)+'</div>\n';
 markdown.renderer.rules.ox_math_inline=(tokens,index)=>renderMath(tokens[index].content,false);
 markdown.renderer.rules.ox_math_block=(tokens,index)=>'<div class="ox-math-display">'+renderMath(tokens[index].content,true)+'</div>\n';
 // Keep Markdown link labels as ordinary text; never emit clickable anchors in chat messages.
 markdown.renderer.rules.link_open=()=>''; 
 markdown.renderer.rules.link_close=()=>'';
 return markdown;
}
async function ensure(){
 if(md)return true;
 if(bootPromise)return bootPromise;
 if(Date.now()<nextRetry)return false;
 bootPromise=(async()=>{
  if(!window.markdownit)await loadScript(SCRIPT_MD,()=>!!window.markdownit);
  if(!window.katex)await loadScript(SCRIPT_TEX,()=>!!window.katex);
  if(!window.markdownit||!window.katex){nextRetry=Date.now()+5000;return false;}
  loadStyle();md=createMarkdown();nextRetry=0;return true;
 })();
 const ok=await bootPromise;bootPromise=null;
 if(ok){scan(document);observe();try{document.dispatchEvent(new CustomEvent('orbitx:message-renderer-ready'));}catch(_){}}
 return ok;
}
function render(el,raw,force=false){
 if(!el)return false;
 const text=String(raw??'');el.dataset.orbitRaw=text;
 if(!ensureReady()){
  el.dataset.orbitxRenderState='pending';el.classList.add('ox-markdown-pending');
  if(!el.classList.contains('obot-streaming'))el.textContent=text;
  return false;
 }
 if(!force&&el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===text)return true;
 try{
  const html=md.render(text);
  el.innerHTML=html;el.dataset.orbitxRendered='1';el.dataset.orbitxRenderedRaw=text;
  el.dataset.orbitxRenderState='ready';el.classList.remove('ox-markdown-pending');el.classList.add('ox-markdown');
  return true;
 }catch(_){
  el.textContent=text;el.dataset.orbitxRenderState='fallback';el.classList.remove('ox-markdown');
  return false;
 }
}
function ensureReady(){if(md)return true;void ensure();return false;}
function candidates(root){
 const base=root&&root.querySelectorAll?root:document,out=[];
 if(base.matches&&base.matches('#botPanel .obot-msg.bot'))out.push(base);
 if(base.querySelectorAll)base.querySelectorAll('#botPanel .obot-msg.bot').forEach(el=>out.push(el));
 return out;
}
function scan(root){
 if(!md){void ensure();return 0;}
 let count=0;
 candidates(root).forEach(el=>{
  if(el.classList.contains('obot-dots')||el.classList.contains('obot-streaming'))return;
  const raw=el.dataset.orbitRaw!==undefined?el.dataset.orbitRaw:el.textContent||'';
  if(!raw.trim())return;
  if(el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===raw)return;
  if(render(el,raw))count++;
 });
 return count;
}
function observe(){
 if(observer)return;
 const log=document.querySelector('#botPanel .obot-log');if(!log)return;
 let queued=false,roots=new Set();
 const queue=node=>{if(!node||node.nodeType!==1)return;const msg=node.matches&&node.matches('.obot-msg.bot')?node:node.closest&&node.closest('.obot-msg.bot');if(msg)roots.add(msg);if(node.querySelectorAll)node.querySelectorAll('.obot-msg.bot').forEach(x=>roots.add(x));if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;const list=[...roots];roots.clear();list.forEach(el=>scan(el));});};
 observer=new MutationObserver(records=>records.forEach(record=>{
  if(record.type==='attributes'){queue(record.target);return;}
  record.addedNodes&&record.addedNodes.forEach(queue);
  if(record.type==='characterData'&&record.target.parentElement)queue(record.target.parentElement);
 }));
 observer.observe(log,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class']});
 scan(log);
}
window.ORBITXMessageRenderer={render,scan,retry:ensure,version:'1.6.0-latex-fence-recovery'};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{void ensure();},{once:true});
else void ensure();
window.addEventListener('load',()=>{void ensure();scan(document);},{once:true});
})();
&&!escapedAt(row,i)){mode='dollar';continue;}
  if(!escapedAt(row,i)&&row[i]==='{')depth++;else if(!escapedAt(row,i)&&row[i]==='}')depth=Math.max(0,depth-1);else if(depth===0&&row[i]===sep&&!escapedAt(row,i)){cells.push(row.slice(start,i).trim());start=i+1;}
 }
 cells.push(row.slice(start).trim());return cells;
}
function splitTexRows(source){
 const s=String(source||'').replace(/\\(?:toprule|midrule|bottomrule|hline|hdashline|addlinespace|endhead|endfirsthead|endfoot|endlastfoot)\b(?:\s*\[[^\]]*\])?/g,'').replace(/\\tabularnewline\b/g,'\\\\');
 const rows=[];let start=0,depth=0,mode='';
 for(let i=0;i<s.length;i++){
  if(mode){if(mode==='dollar'&&s.slice(i,i+2)==='$'&&!escapedAt(s,i)){mode='';i++;continue;}if(mode==='dollar'&&s[i]==='
 const markdown=new window.markdownit({html:false,linkify:false,breaks:true,typographer:false});
 // Links belong in the dedicated Sources disclosure, not inside assistant message text.
 const stripChatUrls=value=>String(value).replace(/\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'\x60]+/gi,match=>{
  const trailing=match.match(/[.,!?;:،؛؟)\]\}»]+$/)?.[0]||'';
  return trailing;
 });
 const escapeChatText=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 markdown.renderer.rules.text=(tokens,index)=>escapeChatText(stripChatUrls(tokens[index].content));
 markdown.disable(['image']);
 // Run before Markdown's generic text rule consumes a possible math expression.
 markdown.inline.ruler.before('text','ox_plain_math',plainMath);
 markdown.inline.ruler.before('text','ox_math_inline',mathInline);
 markdown.inline.ruler.before('text','ox_bracket_math',bracketMath);
 markdown.block.ruler.before('fence','ox_math_block',mathBlock,{alt:['paragraph','reference','blockquote','list']});
 markdown.block.ruler.before('fence','ox_math_fence',mathFence,{alt:['paragraph','reference','blockquote','list']});
 const options={throwOnError:true,trust:false,strict:'ignore',maxExpand:1000,maxSize:20,output:'htmlAndMathml'};
 const renderMath=(tex,display)=>{
  const source=normalizeTex(tex),key=(display?'d:':'i:')+source;
  const cached=mathHtmlCache.get(key);
  if(cached!==undefined){mathHtmlCache.delete(key);mathHtmlCache.set(key,cached);return cached;}
  let html='',lastError=null;
  const candidates=[source];
  const unwrapped=source.replace(/^\s*\\begin\{(?:aligned|gathered)\}\s*([\s\S]*?)\s*\\end\{(?:aligned|gathered)\}\s*$/,'$1').trim();
  if(unwrapped&&unwrapped!==source)candidates.push(unwrapped);
  for(const candidate of candidates){
   try{
    const rendered=window.katex.renderToString(candidate,Object.assign({},options,{displayMode:!!display}));
    if(!rendered.includes('katex-error')){html=rendered;break;}
    lastError=new Error('KaTeX returned an invalid-expression marker.');
   }catch(error){lastError=error;}
  }
  if(!html){
   const detail=lastError&&lastError.message?lastError.message:'LaTeX could not be parsed';
   html='<span class="ox-math-unparsed" dir="ltr" title="'+esc(detail)+'">'+esc(source).replace(/\n/g,'<br>')+'</span>';
  }
  mathHtmlCache.set(key,html);
  if(mathHtmlCache.size>180)mathHtmlCache.delete(mathHtmlCache.keys().next().value);
  return html;
 };
 // Markdown table cells are parsed inline. Wrap each generated table in a
 // scroll container while retaining real table semantics and attributes.
 markdown.renderer.rules.table_open=(tokens,index,opts,env,self)=>
  '<div class="ox-table-scroll" role="region" aria-label="جدول قابل پیمایش / Scrollable table">'+self.renderToken(tokens,index,opts);
 markdown.renderer.rules.table_close=(tokens,index,opts,env,self)=>
  self.renderToken(tokens,index,opts)+'</div>\n';
 markdown.renderer.rules.ox_math_inline=(tokens,index)=>renderMath(tokens[index].content,false);
 markdown.renderer.rules.ox_math_block=(tokens,index)=>'<div class="ox-math-display">'+renderMath(tokens[index].content,true)+'</div>\n';
 // Keep Markdown link labels as ordinary text; never emit clickable anchors in chat messages.
 markdown.renderer.rules.link_open=()=>''; 
 markdown.renderer.rules.link_close=()=>'';
 return markdown;
}
async function ensure(){
 if(md)return true;
 if(bootPromise)return bootPromise;
 if(Date.now()<nextRetry)return false;
 bootPromise=(async()=>{
  if(!window.markdownit)await loadScript(SCRIPT_MD,()=>!!window.markdownit);
  if(!window.katex)await loadScript(SCRIPT_TEX,()=>!!window.katex);
  if(!window.markdownit||!window.katex){nextRetry=Date.now()+5000;return false;}
  loadStyle();md=createMarkdown();nextRetry=0;return true;
 })();
 const ok=await bootPromise;bootPromise=null;
 if(ok){scan(document);observe();try{document.dispatchEvent(new CustomEvent('orbitx:message-renderer-ready'));}catch(_){}}
 return ok;
}
function render(el,raw,force=false){
 if(!el)return false;
 const text=String(raw??'');el.dataset.orbitRaw=text;
 if(!ensureReady()){
  el.dataset.orbitxRenderState='pending';el.classList.add('ox-markdown-pending');
  if(!el.classList.contains('obot-streaming'))el.textContent=text;
  return false;
 }
 if(!force&&el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===text)return true;
 try{
  const html=md.render(text);
  el.innerHTML=html;el.dataset.orbitxRendered='1';el.dataset.orbitxRenderedRaw=text;
  el.dataset.orbitxRenderState='ready';el.classList.remove('ox-markdown-pending');el.classList.add('ox-markdown');
  return true;
 }catch(_){
  el.textContent=text;el.dataset.orbitxRenderState='fallback';el.classList.remove('ox-markdown');
  return false;
 }
}
function ensureReady(){if(md)return true;void ensure();return false;}
function candidates(root){
 const base=root&&root.querySelectorAll?root:document,out=[];
 if(base.matches&&base.matches('#botPanel .obot-msg.bot'))out.push(base);
 if(base.querySelectorAll)base.querySelectorAll('#botPanel .obot-msg.bot').forEach(el=>out.push(el));
 return out;
}
function scan(root){
 if(!md){void ensure();return 0;}
 let count=0;
 candidates(root).forEach(el=>{
  if(el.classList.contains('obot-dots')||el.classList.contains('obot-streaming'))return;
  const raw=el.dataset.orbitRaw!==undefined?el.dataset.orbitRaw:el.textContent||'';
  if(!raw.trim())return;
  if(el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===raw)return;
  if(render(el,raw))count++;
 });
 return count;
}
function observe(){
 if(observer)return;
 const log=document.querySelector('#botPanel .obot-log');if(!log)return;
 let queued=false,roots=new Set();
 const queue=node=>{if(!node||node.nodeType!==1)return;const msg=node.matches&&node.matches('.obot-msg.bot')?node:node.closest&&node.closest('.obot-msg.bot');if(msg)roots.add(msg);if(node.querySelectorAll)node.querySelectorAll('.obot-msg.bot').forEach(x=>roots.add(x));if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;const list=[...roots];roots.clear();list.forEach(el=>scan(el));});};
 observer=new MutationObserver(records=>records.forEach(record=>{
  if(record.type==='attributes'){queue(record.target);return;}
  record.addedNodes&&record.addedNodes.forEach(queue);
  if(record.type==='characterData'&&record.target.parentElement)queue(record.target.parentElement);
 }));
 observer.observe(log,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class']});
 scan(log);
}
window.ORBITXMessageRenderer={render,scan,retry:ensure,version:'1.6.0-latex-fence-recovery'};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{void ensure();},{once:true});
else void ensure();
window.addEventListener('load',()=>{void ensure();scan(document);},{once:true});
})();
&&!escapedAt(s,i)){mode='';continue;}if(mode==='paren'&&s.slice(i,i+2)==='\\)'&&!escapedAt(s,i)){mode='';i++;continue;}if(mode==='bracket'&&s.slice(i,i+2)==='\\]'&&!escapedAt(s,i)){mode='';i++;continue;}continue;}
  if(s.slice(i,i+2)==='\\('&&!escapedAt(s,i)){mode='paren';i++;continue;}if(s.slice(i,i+2)==='\\['&&!escapedAt(s,i)){mode='bracket';i++;continue;}if(s.slice(i,i+2)==='$'&&!escapedAt(s,i)){mode='dollar';i++;continue;}if(s[i]==='
 const markdown=new window.markdownit({html:false,linkify:false,breaks:true,typographer:false});
 // Links belong in the dedicated Sources disclosure, not inside assistant message text.
 const stripChatUrls=value=>String(value).replace(/\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'\x60]+/gi,match=>{
  const trailing=match.match(/[.,!?;:،؛؟)\]\}»]+$/)?.[0]||'';
  return trailing;
 });
 const escapeChatText=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 markdown.renderer.rules.text=(tokens,index)=>escapeChatText(stripChatUrls(tokens[index].content));
 markdown.disable(['image']);
 // Run before Markdown's generic text rule consumes a possible math expression.
 markdown.inline.ruler.before('text','ox_plain_math',plainMath);
 markdown.inline.ruler.before('text','ox_math_inline',mathInline);
 markdown.inline.ruler.before('text','ox_bracket_math',bracketMath);
 markdown.block.ruler.before('fence','ox_math_block',mathBlock,{alt:['paragraph','reference','blockquote','list']});
 markdown.block.ruler.before('fence','ox_math_fence',mathFence,{alt:['paragraph','reference','blockquote','list']});
 const options={throwOnError:true,trust:false,strict:'ignore',maxExpand:1000,maxSize:20,output:'htmlAndMathml'};
 const renderMath=(tex,display)=>{
  const source=normalizeTex(tex),key=(display?'d:':'i:')+source;
  const cached=mathHtmlCache.get(key);
  if(cached!==undefined){mathHtmlCache.delete(key);mathHtmlCache.set(key,cached);return cached;}
  let html='',lastError=null;
  const candidates=[source];
  const unwrapped=source.replace(/^\s*\\begin\{(?:aligned|gathered)\}\s*([\s\S]*?)\s*\\end\{(?:aligned|gathered)\}\s*$/,'$1').trim();
  if(unwrapped&&unwrapped!==source)candidates.push(unwrapped);
  for(const candidate of candidates){
   try{
    const rendered=window.katex.renderToString(candidate,Object.assign({},options,{displayMode:!!display}));
    if(!rendered.includes('katex-error')){html=rendered;break;}
    lastError=new Error('KaTeX returned an invalid-expression marker.');
   }catch(error){lastError=error;}
  }
  if(!html){
   const detail=lastError&&lastError.message?lastError.message:'LaTeX could not be parsed';
   html='<span class="ox-math-unparsed" dir="ltr" title="'+esc(detail)+'">'+esc(source).replace(/\n/g,'<br>')+'</span>';
  }
  mathHtmlCache.set(key,html);
  if(mathHtmlCache.size>180)mathHtmlCache.delete(mathHtmlCache.keys().next().value);
  return html;
 };
 // Markdown table cells are parsed inline. Wrap each generated table in a
 // scroll container while retaining real table semantics and attributes.
 markdown.renderer.rules.table_open=(tokens,index,opts,env,self)=>
  '<div class="ox-table-scroll" role="region" aria-label="جدول قابل پیمایش / Scrollable table">'+self.renderToken(tokens,index,opts);
 markdown.renderer.rules.table_close=(tokens,index,opts,env,self)=>
  self.renderToken(tokens,index,opts)+'</div>\n';
 markdown.renderer.rules.ox_math_inline=(tokens,index)=>renderMath(tokens[index].content,false);
 markdown.renderer.rules.ox_math_block=(tokens,index)=>'<div class="ox-math-display">'+renderMath(tokens[index].content,true)+'</div>\n';
 // Keep Markdown link labels as ordinary text; never emit clickable anchors in chat messages.
 markdown.renderer.rules.link_open=()=>''; 
 markdown.renderer.rules.link_close=()=>'';
 return markdown;
}
async function ensure(){
 if(md)return true;
 if(bootPromise)return bootPromise;
 if(Date.now()<nextRetry)return false;
 bootPromise=(async()=>{
  if(!window.markdownit)await loadScript(SCRIPT_MD,()=>!!window.markdownit);
  if(!window.katex)await loadScript(SCRIPT_TEX,()=>!!window.katex);
  if(!window.markdownit||!window.katex){nextRetry=Date.now()+5000;return false;}
  loadStyle();md=createMarkdown();nextRetry=0;return true;
 })();
 const ok=await bootPromise;bootPromise=null;
 if(ok){scan(document);observe();try{document.dispatchEvent(new CustomEvent('orbitx:message-renderer-ready'));}catch(_){}}
 return ok;
}
function render(el,raw,force=false){
 if(!el)return false;
 const text=String(raw??'');el.dataset.orbitRaw=text;
 if(!ensureReady()){
  el.dataset.orbitxRenderState='pending';el.classList.add('ox-markdown-pending');
  if(!el.classList.contains('obot-streaming'))el.textContent=text;
  return false;
 }
 if(!force&&el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===text)return true;
 try{
  const html=md.render(text);
  el.innerHTML=html;el.dataset.orbitxRendered='1';el.dataset.orbitxRenderedRaw=text;
  el.dataset.orbitxRenderState='ready';el.classList.remove('ox-markdown-pending');el.classList.add('ox-markdown');
  return true;
 }catch(_){
  el.textContent=text;el.dataset.orbitxRenderState='fallback';el.classList.remove('ox-markdown');
  return false;
 }
}
function ensureReady(){if(md)return true;void ensure();return false;}
function candidates(root){
 const base=root&&root.querySelectorAll?root:document,out=[];
 if(base.matches&&base.matches('#botPanel .obot-msg.bot'))out.push(base);
 if(base.querySelectorAll)base.querySelectorAll('#botPanel .obot-msg.bot').forEach(el=>out.push(el));
 return out;
}
function scan(root){
 if(!md){void ensure();return 0;}
 let count=0;
 candidates(root).forEach(el=>{
  if(el.classList.contains('obot-dots')||el.classList.contains('obot-streaming'))return;
  const raw=el.dataset.orbitRaw!==undefined?el.dataset.orbitRaw:el.textContent||'';
  if(!raw.trim())return;
  if(el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===raw)return;
  if(render(el,raw))count++;
 });
 return count;
}
function observe(){
 if(observer)return;
 const log=document.querySelector('#botPanel .obot-log');if(!log)return;
 let queued=false,roots=new Set();
 const queue=node=>{if(!node||node.nodeType!==1)return;const msg=node.matches&&node.matches('.obot-msg.bot')?node:node.closest&&node.closest('.obot-msg.bot');if(msg)roots.add(msg);if(node.querySelectorAll)node.querySelectorAll('.obot-msg.bot').forEach(x=>roots.add(x));if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;const list=[...roots];roots.clear();list.forEach(el=>scan(el));});};
 observer=new MutationObserver(records=>records.forEach(record=>{
  if(record.type==='attributes'){queue(record.target);return;}
  record.addedNodes&&record.addedNodes.forEach(queue);
  if(record.type==='characterData'&&record.target.parentElement)queue(record.target.parentElement);
 }));
 observer.observe(log,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class']});
 scan(log);
}
window.ORBITXMessageRenderer={render,scan,retry:ensure,version:'1.6.0-latex-fence-recovery'};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{void ensure();},{once:true});
else void ensure();
window.addEventListener('load',()=>{void ensure();scan(document);},{once:true});
})();
&&!escapedAt(s,i)){mode='dollar';continue;}
  if(!escapedAt(s,i)&&s[i]==='{')depth++;else if(!escapedAt(s,i)&&s[i]==='}')depth=Math.max(0,depth-1);
  if(depth===0&&s.slice(i,i+2)==='\\\\'&&!escapedAt(s,i)){rows.push(s.slice(start,i).trim());i++;start=i+1;if(s[start]==='['){const e=s.indexOf(']',start+1);if(e>=0)start=e+1;}i=start-1;}
 }
 const tail=s.slice(start).trim();if(tail)rows.push(tail);return rows.filter(x=>x);
}
function formatTexCell(value){
 const parts=String(value||'').split(/(\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|\$(?:\\.|[^$])+\$)/g);
 return parts.map((p,i)=>i%2?p:p.replace(/\\textbf\s*\{([^{}]*)\}/g,'**$1**').replace(/\\(?:textit|emph)\s*\{([^{}]*)\}/g,'*$1*').replace(/\\(?:underline|textrm|textnormal|text)\s*\{([^{}]*)\}/g,'$1').replace(/\\multicolumn\s*\{\d+\}\s*\{[^{}]*\}\s*\{([^{}]*)\}/g,'$1').replace(/\\(?:centering|raggedright|raggedleft|small|footnotesize|scriptsize|normalsize|large|Large|arraybackslash)\b/g,'').replace(/\\(?:&|%|#|_|\\\{|\\\})/g,ch=>({'\\&':'&','\\%':'%','\\#':'#','\\_':'_','\\{':'{','\\}':'}'}[ch]||ch)).replace(/\\(?:quad|qquad|enspace|hfill|newline)\b/g,' ').trim()).join('');
}
function texTabularMarkdown(body,caption=''){
 let s=String(body||'').replace(/^\s*\{[^{}]*\}\s*/,'');
 if(/^\s*\{[^{}]*(?:textwidth|linewidth|columnwidth)[^{}]*\}\s*\{/.test(s))s=s.replace(/^\s*\{[^{}]*\}\s*/,'');
 const rows=splitTexRows(s).map(row=>splitTexRow(row,'&').map(formatTexCell));
 if(!rows.length)return '';
 const n=Math.max(1,...rows.map(x=>x.length)),matrix=rows.map(row=>Array.from({length:n},(_,i)=>(row[i]||'').replace(/\|/g,'&#124;')));
 const header=matrix[0],lines=['| '+header.join(' | ')+' |','| '+header.map(()=> '---').join(' |')+' |',...matrix.slice(1).map(row=>'| '+row.join(' | ')+' |')];
 return (caption?'**'+formatTexCell(caption)+'**\n\n':'')+lines.join('\n');
}
function convertTexEnvironment(source,name){
 let from=0,out='',changed=false,env;
 while((env=findTexEnvironment(source,name,from))){
  let body=env.content,caption='';const cap=readTexCommandGroup(body,'caption');if(cap){caption=cap.value;body=body.slice(0,cap.start)+body.slice(cap.end);}
  body=body.replace(/\\label\s*\{[^{}]*\}/g,'');
  let tab=null;for(const n of ['tabular','tabular*','longtable']){const c=findTexEnvironment(body,n);if(c&&(!tab||c.start<tab.start))tab=c;}
  const converted=tab?texTabularMarkdown(tab.content,caption):(caption?'**'+formatTexCell(caption)+'**\n\n':'')+body.replace(/\\(?:centering|toprule|midrule|bottomrule|hline)\b/g,'').trim();
  out+=source.slice(from,env.start)+(converted?'\n\n'+converted+'\n\n':'');from=env.end;changed=true;
 }
 return changed?out+source.slice(from):source;
}
function normalizeLatexDocument(raw){
 let s=String(raw??'');if(/^\s{0,3}(?:\x60{3,}|~{3,})/m.test(s))return s;
 const start=/\\begin\{document\}/.exec(s);if(start){s=s.slice(start.index+start[0].length);const end=s.lastIndexOf('\\end{document}');if(end>=0)s=s.slice(0,end);}
 s=s.replace(/^\s*\\(?:documentclass|usepackage|RequirePackage|newcommand|renewcommand|setlength|geometry|pagestyle|pagenumbering)\b[^\n]*(?:\n|$)/gm,'').replace(/\\(?:maketitle|tableofcontents|newpage|clearpage|centering|noindent)\b/g,'').replace(/\\begin\{center\}|\\end\{center\}/g,'');
 for(const name of ['table','table*','longtable','tabular','tabular*'])s=convertTexEnvironment(s,name);
 return s.trim();
}

function createMarkdown(){
 const markdown=new window.markdownit({html:false,linkify:false,breaks:true,typographer:false});
 // Links belong in the dedicated Sources disclosure, not inside assistant message text.
 const stripChatUrls=value=>String(value).replace(/\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'\x60]+/gi,match=>{
  const trailing=match.match(/[.,!?;:،؛؟)\]\}»]+$/)?.[0]||'';
  return trailing;
 });
 const escapeChatText=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 markdown.renderer.rules.text=(tokens,index)=>escapeChatText(stripChatUrls(tokens[index].content));
 markdown.disable(['image']);
 // Run before Markdown's generic text rule consumes a possible math expression.
 markdown.inline.ruler.before('text','ox_plain_math',plainMath);
 markdown.inline.ruler.before('text','ox_math_inline',mathInline);
 markdown.inline.ruler.before('text','ox_bracket_math',bracketMath);
 markdown.block.ruler.before('fence','ox_math_block',mathBlock,{alt:['paragraph','reference','blockquote','list']});
 markdown.block.ruler.before('fence','ox_math_fence',mathFence,{alt:['paragraph','reference','blockquote','list']});
 const options={throwOnError:true,trust:false,strict:'ignore',maxExpand:1000,maxSize:20,output:'htmlAndMathml'};
 const renderMath=(tex,display)=>{
  const source=normalizeTex(tex),key=(display?'d:':'i:')+source;
  const cached=mathHtmlCache.get(key);
  if(cached!==undefined){mathHtmlCache.delete(key);mathHtmlCache.set(key,cached);return cached;}
  let html='',lastError=null;
  const candidates=[source];
  const unwrapped=source.replace(/^\s*\\begin\{(?:aligned|gathered)\}\s*([\s\S]*?)\s*\\end\{(?:aligned|gathered)\}\s*$/,'$1').trim();
  if(unwrapped&&unwrapped!==source)candidates.push(unwrapped);
  for(const candidate of candidates){
   try{
    const rendered=window.katex.renderToString(candidate,Object.assign({},options,{displayMode:!!display}));
    if(!rendered.includes('katex-error')){html=rendered;break;}
    lastError=new Error('KaTeX returned an invalid-expression marker.');
   }catch(error){lastError=error;}
  }
  if(!html){
   const detail=lastError&&lastError.message?lastError.message:'LaTeX could not be parsed';
   html='<span class="ox-math-unparsed" dir="ltr" title="'+esc(detail)+'">'+esc(source).replace(/\n/g,'<br>')+'</span>';
  }
  mathHtmlCache.set(key,html);
  if(mathHtmlCache.size>180)mathHtmlCache.delete(mathHtmlCache.keys().next().value);
  return html;
 };
 // Markdown table cells are parsed inline. Wrap each generated table in a
 // scroll container while retaining real table semantics and attributes.
 markdown.renderer.rules.table_open=(tokens,index,opts,env,self)=>
  '<div class="ox-table-scroll" role="region" aria-label="جدول قابل پیمایش / Scrollable table">'+self.renderToken(tokens,index,opts);
 markdown.renderer.rules.table_close=(tokens,index,opts,env,self)=>
  self.renderToken(tokens,index,opts)+'</div>\n';
 markdown.renderer.rules.ox_math_inline=(tokens,index)=>renderMath(tokens[index].content,false);
 markdown.renderer.rules.ox_math_block=(tokens,index)=>'<div class="ox-math-display">'+renderMath(tokens[index].content,true)+'</div>\n';
 // Keep Markdown link labels as ordinary text; never emit clickable anchors in chat messages.
 markdown.renderer.rules.link_open=()=>''; 
 markdown.renderer.rules.link_close=()=>'';
 return markdown;
}
async function ensure(){
 if(md)return true;
 if(bootPromise)return bootPromise;
 if(Date.now()<nextRetry)return false;
 bootPromise=(async()=>{
  if(!window.markdownit)await loadScript(SCRIPT_MD,()=>!!window.markdownit);
  if(!window.katex)await loadScript(SCRIPT_TEX,()=>!!window.katex);
  if(!window.markdownit||!window.katex){nextRetry=Date.now()+5000;return false;}
  loadStyle();md=createMarkdown();nextRetry=0;return true;
 })();
 const ok=await bootPromise;bootPromise=null;
 if(ok){scan(document);observe();try{document.dispatchEvent(new CustomEvent('orbitx:message-renderer-ready'));}catch(_){}}
 return ok;
}
function render(el,raw,force=false){
 if(!el)return false;
 const text=String(raw??'');el.dataset.orbitRaw=text;
 if(!ensureReady()){
  el.dataset.orbitxRenderState='pending';el.classList.add('ox-markdown-pending');
  if(!el.classList.contains('obot-streaming'))el.textContent=text;
  return false;
 }
 if(!force&&el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===text)return true;
 try{
  const html=md.render(normalizeLatexDocument(text));
  el.innerHTML=html;el.dataset.orbitxRendered='1';el.dataset.orbitxRenderedRaw=text;
  el.dataset.orbitxRenderState='ready';el.classList.remove('ox-markdown-pending');el.classList.add('ox-markdown');
  return true;
 }catch(_){
  el.textContent=text;el.dataset.orbitxRenderState='fallback';el.classList.remove('ox-markdown');
  return false;
 }
}
function ensureReady(){if(md)return true;void ensure();return false;}
function candidates(root){
 const base=root&&root.querySelectorAll?root:document,out=[];
 if(base.matches&&base.matches('#botPanel .obot-msg.bot'))out.push(base);
 if(base.querySelectorAll)base.querySelectorAll('#botPanel .obot-msg.bot').forEach(el=>out.push(el));
 return out;
}
function scan(root){
 if(!md){void ensure();return 0;}
 let count=0;
 candidates(root).forEach(el=>{
  if(el.classList.contains('obot-dots')||el.classList.contains('obot-streaming'))return;
  const raw=el.dataset.orbitRaw!==undefined?el.dataset.orbitRaw:el.textContent||'';
  if(!raw.trim())return;
  if(el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===raw)return;
  if(render(el,raw))count++;
 });
 return count;
}
function observe(){
 if(observer)return;
 const log=document.querySelector('#botPanel .obot-log');if(!log)return;
 let queued=false,roots=new Set();
 const queue=node=>{if(!node||node.nodeType!==1)return;const msg=node.matches&&node.matches('.obot-msg.bot')?node:node.closest&&node.closest('.obot-msg.bot');if(msg)roots.add(msg);if(node.querySelectorAll)node.querySelectorAll('.obot-msg.bot').forEach(x=>roots.add(x));if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;const list=[...roots];roots.clear();list.forEach(el=>scan(el));});};
 observer=new MutationObserver(records=>records.forEach(record=>{
  if(record.type==='attributes'){queue(record.target);return;}
  record.addedNodes&&record.addedNodes.forEach(queue);
  if(record.type==='characterData'&&record.target.parentElement)queue(record.target.parentElement);
 }));
 observer.observe(log,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class']});
 scan(log);
}
window.ORBITXMessageRenderer={render,scan,retry:ensure,version:'1.6.0-latex-fence-recovery'};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{void ensure();},{once:true});
else void ensure();
window.addEventListener('load',()=>{void ensure();scan(document);},{once:true});
})();
