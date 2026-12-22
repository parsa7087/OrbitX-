(()=>{'use strict';
const SCRIPT_MD='/vendor/markdown-it/markdown-it.umd.min.js?v=15.0.3';
const SCRIPT_TEX='/vendor/katex/katex.min.js?v=0.19.1';
const STYLE_TEX='/vendor/katex/katex.min.css?v=0.19.1';
let md=null,observer=null,observedLog=null,bootPromise=null,cssReady=false,nextRetry=0,touchPolicyObserver=null,policyPanel=null,tableDragPanel=null,mountObserver=null,refreshQueued=false;
const pendingRenders=new Map();
const renderQueue=new Map();
let renderQueueScheduled=false;
const RENDER_BATCH_LIMIT=2,RENDER_FRAME_BUDGET_MS=7,RENDER_SCAN_LIMIT=16;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nextFrame=fn=>typeof requestAnimationFrame==='function'?requestAnimationFrame(fn):fn();
function loadScript(src,test){if(test())return Promise.resolve(true);return new Promise(resolve=>{const script=document.createElement('script');script.src=src;script.async=true;script.onload=()=>resolve(!!test());script.onerror=()=>resolve(false);document.head.appendChild(script);});}
function loadStyle(){if(cssReady||document.querySelector('link[href="'+STYLE_TEX+'"]')){cssReady=true;return;}const link=document.createElement('link');link.rel='stylesheet';link.href=STYLE_TEX;link.onload=()=>{cssReady=true;};document.head.appendChild(link);}
function queueRefresh(){if(refreshQueued)return;refreshQueued=true;nextFrame(()=>nextFrame(()=>{syncChatTouchPolicy();observe();enqueueScan(document);scheduleRenderQueue();refreshQueued=false;}));}
function dragRegion(target,panel){if(!target||typeof target.closest!=='function')return null;const table=target.closest('.ox-table-scroll');if(table)return{viewport:table,dragClass:'ox-table-dragging'};const code=target.closest('pre');if(code&&typeof code.closest==='function'&&code.closest('.obot-msg.bot.ox-markdown'))return{viewport:code,dragClass:'ox-code-dragging'};return null;}
function attachTableDrag(panel){
 if(!panel||tableDragPanel===panel||typeof panel.addEventListener!=='function')return;tableDragPanel=panel;let active=null;
 const finish=event=>{if(!active||event&&event.pointerId!==active.pointerId)return;const state=active;active=null;if(state.dragging&&state.viewport.classList)state.viewport.classList.remove(state.dragClass);try{if(typeof state.viewport.releasePointerCapture==='function')state.viewport.releasePointerCapture(state.pointerId);}catch(_){}};
 panel.addEventListener('pointerdown',event=>{if(event.isPrimary===false||event.pointerType==='mouse'&&event.button!==0)return;const found=dragRegion(event.target,panel),viewport=found&&found.viewport;if(!viewport||typeof panel.contains==='function'&&!panel.contains(viewport))return;if(!Number.isFinite(viewport.scrollWidth)||!Number.isFinite(viewport.clientWidth)||viewport.scrollWidth<=viewport.clientWidth+2)return;active={viewport,dragClass:found.dragClass,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,startScrollLeft:viewport.scrollLeft||0,dragging:false};try{if(typeof viewport.setPointerCapture==='function')viewport.setPointerCapture(event.pointerId);}catch(_){}},{passive:true});
 panel.addEventListener('pointermove',event=>{if(!active||event.pointerId!==active.pointerId)return;const dx=event.clientX-active.startX,dy=event.clientY-active.startY;if(!active.dragging){if(Math.abs(dx)<7&&Math.abs(dy)<7)return;if(Math.abs(dy)>Math.abs(dx)*1.15){finish(event);return;}if(Math.abs(dx)<=Math.abs(dy)*1.15)return;active.dragging=true;if(active.viewport.classList)active.viewport.classList.add(active.dragClass);}active.viewport.scrollLeft=active.startScrollLeft-dx;if(event.cancelable&&typeof event.preventDefault==='function')event.preventDefault();},{passive:false});
 panel.addEventListener('pointerup',finish,{passive:true});panel.addEventListener('pointercancel',finish,{passive:true});panel.addEventListener('lostpointercapture',finish,{passive:true});
}
function syncChatTouchPolicy(){if(typeof document.getElementById!=='function')return;const panel=document.getElementById('botPanel');if(!panel)return;attachTableDrag(panel);if(policyPanel!==panel){if(touchPolicyObserver)touchPolicyObserver.disconnect();touchPolicyObserver=null;policyPanel=panel;}if(touchPolicyObserver||typeof MutationObserver==='undefined')return;const body=document.body;if(!body||!panel.classList||!body.classList)return;const update=()=>{const active=panel.classList.contains('active');if(active)body.classList.add('orbitx-chat-pan-both');else body.classList.remove('orbitx-chat-pan-both');};update();touchPolicyObserver=new MutationObserver(update);touchPolicyObserver.observe(panel,{attributes:true,attributeFilter:['class']});}
function watchChatMounts(){const root=document.documentElement;if(mountObserver||!root||typeof MutationObserver==='undefined')return;const isChatMount=node=>{if(!node||node.nodeType!==1)return false;if(node.id==='botPanel'||node.matches&&node.matches('.obot-log'))return true;return !!(node.querySelector&&node.querySelector('#botPanel,.obot-log'));};mountObserver=new MutationObserver(records=>{if(records.some(record=>[...(record.addedNodes||[]),...(record.removedNodes||[])].some(isChatMount)))queueRefresh();});mountObserver.observe(root,{childList:true,subtree:true});}
function readBalancedGroup(src,openAt){return readBalancedPair(src,openAt,'(',')');}
function readBalancedPair(src,openAt,openChar,closeChar){
 if(src[openAt]!==openChar)return null;let depth=0;
 for(let i=openAt;i<src.length;i++){if(escapedAt(src,i))continue;if(src[i]===openChar)depth++;else if(src[i]===closeChar){depth--;if(depth===0)return{inner:src.slice(openAt+1,i),end:i+1};}}
 return null;
}
function readBalancedTexGroup(src,openAt){return readBalancedPair(src,openAt,'{','}');}
function escapedAt(src,index){
 let n=0;for(let i=index-1;i>=0&&src[i]==='\\';i--)n++;
 return(n&1)===1;
}
function findClose(src,token,from,dollar){
 for(let i=from;i<=src.length-token.length;i++){
  if(src.slice(i,i+token.length)!==token||escapedAt(src,i))continue;
  if(dollar&&token==='$'&&(src[i-1]==='$'||src[i+1]==='$'))continue;
  if(dollar&&token==='$$'&&(src[i-1]==='$'||src[i+2]==='$'))continue;
  return i;
 }
 return-1;
}
function looksLikeInlineMath(source){
 const s=String(source||'').trim();
 if(!s||s.length>6000||/^\d+(?:[.,]\d+)?$/.test(s))return false;
 if(/\\(?:[A-Za-z]+|[,;! ])/.test(s))return true;
 if(/[=<>+*/^_≤≥≠≈±×÷∑∫√∞∂∇∈∉⊂⊆∪∩·]/.test(s))return true;
 if(/[Α-Ωα-ω]/u.test(s))return true;
 if(/^[A-Za-z]$/u.test(s))return true;
 if(/^[A-Za-z]{2}$/u.test(s)&&/[bcdfghjklmnpqrstvwxyz]{2}/i.test(s))return true;
 return false;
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
  .replace(/\\begin\{alignat\*?\}(\s*\{\d+\})/g,'\\begin{alignedat}$1').replace(/\\end\{alignat\*?\}/g,'\\end{alignedat}')
  .replace(/\\begin\{(?:align|flalign|eqnarray)\*?\}/g,'\\begin{aligned}').replace(/\\end\{(?:align|flalign|eqnarray)\*?\}/g,'\\end{aligned}')
  .replace(/\\begin\{gather\*?\}/g,'\\begin{gathered}').replace(/\\end\{gather\*?\}/g,'\\end{gathered}')
  .replace(/\\begin\{multline\*?\}/g,'\\begin{gathered}').replace(/\\end\{multline\*?\}/g,'\\end{gathered}')
  .replace(/\\begin\{split\}/g,'\\begin{aligned}').replace(/\\end\{split\}/g,'\\end{aligned}')
  .replace(/\\label\s*\{[^{}]*\}/g,'').replace(/\\(?:nonumber|notag)\b/g,'');
 return s;
}
function bareTexMath(state,silent){
 const src=state.src,pos=state.pos,tail=src.slice(pos);
 if(!tail||/[\u0600-\u06FF]/.test(tail[0]))return false;
 if(tail.startsWith('\\\\(')||tail.startsWith('\\\\[')||tail.startsWith('\\(')||tail.startsWith('\\['))return false;
 // Scan a complete TeX expression rather than stopping at words inside
 // command arguments such as \operatorname{index} or \text{...}.
 let cursor=0,commands=0,operators=0,started=false,groups=0;
 const mathCommands=new Set(['frac','dfrac','tfrac','sqrt','root','int','iint','iiint','oint','sum','prod','lim','binom','operatorname']);
 const functionNames=new Set(['sin','cos','tan','cot','sec','csc','sinh','cosh','tanh','log','ln','exp','max','min','det','tr','rank','dim','ker','im','arg','sup','inf','lim','Re','Im','Pr','gcd','deg']);
 const max=Math.min(tail.length,2400);
 if(tail.startsWith('\\\\(')||tail.startsWith('\\\\['))cursor=3;
 else if(tail.startsWith('\\(')||tail.startsWith('\\['))cursor=2;
 while(cursor<max){
  if(tail.startsWith('\\\\(',cursor)||tail.startsWith('\\\\[',cursor)||tail.startsWith('\\(',cursor)||tail.startsWith('\\[',cursor)){
   if(cursor===0)return false;
   break;
  }
  const rest=tail.slice(cursor),ch=tail[cursor];
  if(/^<br\s*\/?>/i.test(rest)){cursor+=rest.match(/^<br\s*\/?>/i)[0].length;continue;}
  if(/[ \t\r\n]/.test(ch)){
   let next=cursor;while(next<max&&/[ \t\r\n]/.test(tail[next]))next++;
   const following=tail.slice(next);
   if(!following||/[\u0600-\u06FF]/.test(following[0]))break;
   if(/^\\(?:[A-Za-z]+|[^A-Za-z])/.test(following)||
      /^<br\s*\/?>/i.test(following)||
      /^[0-9]/.test(following)||
      /^[=+\-*/<>≤≥≠≈±−×÷]/u.test(following)){
    cursor=next;continue;
   }
   const word=/^[A-Za-zΑ-Ωα-ω]+/u.exec(following);
   if(word&&word[0].length===1){cursor=next;continue;}
   if(word&&functionNames.has(word[0])){cursor=next;continue;}
   break;
  }
  if(ch==='\\'){
   if(tail.startsWith('\\)',cursor)||tail.startsWith('\\]',cursor)){cursor+=2;started=true;continue;}
   if(tail.startsWith('\\\\)',cursor)||tail.startsWith('\\\\]',cursor)){cursor+=3;started=true;continue;}
   const command=/^\\([A-Za-z]+|[^A-Za-z])/.exec(rest);
   if(!command)break;
   const name=command[1]||'';
   commands++;
   if(mathCommands.has(name)||['wedge','vee','times','cdot','otimes','oplus','pm','mp','leq','geq','neq','approx','equiv','in','notin','to','mapsto','partial','nabla','forall','exists','propto','infty','sum','prod','int','oint'].includes(name))operators++;
   cursor+=command[0].length;started=true;continue;
  }
  if(ch==='{'){
   const group=readBalancedTexGroup(tail,cursor);
   if(!group)return false;
   groups++;started=true;
   if(/[=+*/^_<>≤≥≠≈±−×÷∂∇∈∉⊂⊆∪∩⋅·∑∏∫√∞]/u.test(group.inner))operators++;
   cursor=group.end;continue;
  }
  if(/[A-Za-zΑ-Ωα-ω]/u.test(ch)){
   const word=/^[A-Za-zΑ-Ωα-ω]+/u.exec(rest)[0];
   if(word.length>1&&!functionNames.has(word)&&!/^[A-Z]{2,}$/.test(word))break;
   cursor+=word.length;started=true;continue;
  }
  if(/[0-9]/.test(ch)){cursor++;started=true;continue;}
  if('{}_^=+*/()[]|.,:<>−×÷\-≤≥≠≈±∼∝∂∇∈∉⊂⊆∪∩⋅·∑∏∫√∞&!'.includes(ch)){
   if('^_=+*/<>−×÷\-≤≥≠≈±∼∝∂∇∈∉⊂⊆∪∩⋅·∑∏∫√∞'.includes(ch))operators++;
   cursor++;started=true;continue;
  }
  break;
 }
 let end=cursor;
 while(end>0&&/[ \t\r\n.,;:]/.test(tail[end-1]))end--;
 if(!started||end<3)return false;
 let candidate=tail.slice(0,end)
  .replace(/<br\s*\/?>/gi,' ')
  .replace(/(?:\\\\|\\)[)\]]/g,'')
  .trim();
 if(candidate.startsWith('\\\\(')||candidate.startsWith('\\\\['))candidate=candidate.slice(3);
 else if(candidate.startsWith('\\(')||candidate.startsWith('\\['))candidate=candidate.slice(2);
 if(commands===0||operators===0||!/[A-Za-zΑ-Ωα-ω]/u.test(candidate))return false;
 const hasStrongOperator=/[=+*/^_<>≤≥≠≈±−×÷∼∝∂∇∈∉⊂⊆∪∩⋅·∑∏∫√∞]/u.test(candidate);
 const hasGroupedStructure=groups>0||/[{}]/.test(candidate);
 if(!hasStrongOperator&&!hasGroupedStructure)return false;
 let braces=0,parens=0,brackets=0;
 for(let i=0;i<candidate.length;i++){
  if(candidate[i]==='\\'){
   const cmd=/^\\(?:[A-Za-z]+|[^A-Za-z])/.exec(candidate.slice(i));
   if(cmd){i+=cmd[0].length-1;continue;}
  }
  if(candidate[i]==='{')braces++;else if(candidate[i]==='}')braces--;
  else if(candidate[i]==='(')parens++;else if(candidate[i]===')')parens--;
  else if(candidate[i]==='[')brackets++;else if(candidate[i]===']')brackets--;
  if(braces<0||parens<0||brackets<0)return false;
 }
 if(braces!==0||parens!==0||brackets!==0)return false;
 if(!silent){const token=state.push('ox_math_inline','math',0);token.content=normalizeTex(candidate);}
 state.pos+=end;return true;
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
  const base=/^(?:[A-Za-zΑ-Ωα-ωΔπ]|\\\\[A-Za-z]+|[0-9]+)/u.exec(tail);
  if(!base){
   // Find script notation embedded in ordinary Persian/English prose before Markdown's text rule consumes it.
   const limit=Math.min(tail.length,240);
   for(let scan=1;scan<limit;scan++){
    if(/[\\r\\n\\x60]/.test(tail[scan]))break;
    const prev=tail[scan-1]||'';
    if(/[A-Za-zΑ-Ωα-ω0-9]/u.test(prev))continue;
    const candidate=tail.slice(scan);
    const head=/^(?:[A-Za-zΑ-Ωα-ωΔπ]|\\\\[A-Za-z]+|[0-9]+)/u.exec(candidate);
    if(!head)continue;
    let p=head[0].length;while(p<candidate.length&&/\\s/.test(candidate[p]))p++;
    if(candidate[p]!=='^'&&candidate[p]!=='_')continue;
    let q=p+1;while(q<candidate.length&&/\\s/.test(candidate[q]))q++;
    if(candidate[q]==='{'){
     const group=readBalancedTexGroup(src,pos+scan+q);
     if(!group||!group.inner.trim())continue;
    }else if(!/^(?:[+-]?\\d+|[A-Za-zΑ-Ωα-ωΔπ]|\\\\[A-Za-z]+)/u.test(candidate.slice(q)))continue;
    if(!silent){const prefix=state.push('text','',0);prefix.content=src.slice(pos,pos+scan);}
    state.pos+=scan;
    return plainMath(state,silent);
   }
   return false;
  }
  let cursor=base[0].length,scriptCount=0,body=base[0];
  while(scriptCount<2){
   let p=cursor;while(p<tail.length&&/\s/.test(tail[p]))p++;
   const operator=tail[p];if(operator!=='^'&&operator!=='_')break;
   let value='',next=p+1;while(next<tail.length&&/\s/.test(tail[next]))next++;
   if(tail[next]==='{'){
    const group=readBalancedTexGroup(src,pos+next);
    if(!group||!group.inner.trim())break;
    value=group.inner;cursor=group.end-pos;
   }else{
    const atom=/^(?:[+-]?\d+|[A-Za-zΑ-Ωα-ωΔπ]|\\[A-Za-z]+)/u.exec(tail.slice(next));
    if(!atom)break;value=atom[0];cursor=next+atom[0].length;
   }
   body+=operator==='^'?'^{'+value+'}':'_{'+value+'}';scriptCount++;
  }
  if(scriptCount){tex=body;length=cursor;}
  else{
   const supers=/^([A-Za-zΑ-Ωα-ωΔπ0-9])([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)/u.exec(tail);
   const subs=/^([A-Za-zΑ-Ωα-ωΔπ])([₀₁₂₃₄₅₆₇₈₉₊₋]+)/u.exec(tail);
   if(supers){const map={'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁺':'+','⁻':'-'};tex=supers[1]+'^{'+[...supers[2]].map(x=>map[x]).join('')+'}';length=supers[0].length;}
   else if(subs){const map={'₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6','₇':'7','₈':'8','₉':'9','₊':'+','₋':'-'};tex=subs[1]+'_{'+[...subs[2]].map(x=>map[x]).join('')+'}';length=subs[0].length;}
   else return false;
  }
 }
 if(!length)return false;
 const before=src[pos-1]||'',after=src[pos+length]||'';
 if(/[A-Za-zΑ-Ωα-ω0-9]/u.test(before)||/[A-Za-zΑ-Ωα-ω0-9]/u.test(after))return false;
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
 if(singleDollar&&!looksLikeInlineMath(content))return false;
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
 const pos=state.bMarks[startLine]+state.tShift[startLine],max=state.eMarks[startLine],line=state.src.slice(pos,max).trim();let open='',close='',env='',envArg='';
 if(line.startsWith('$$')){open='$$';close='$$';}else if(line.startsWith('\\[')){open='\\[';close='\\]';}else{const m=/^\\begin\{(equation\*?|displaymath|align\*?|alignat\*?|flalign\*?|eqnarray\*?|gather\*?|multline\*?|aligned|alignedat|gathered|split|cases|matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|smallmatrix|array)\}(\s*\{\d+\})?/.exec(line);if(!m)return false;env=m[1];envArg=m[2]||'';open=m[0];close='\\end{'+env+'}';}
 let first=line.slice(open.length),chunks=[],lastLine=startLine,at=findClose(first,close,0,false),content='';if(at>=0){if(first.slice(at+close.length).trim())return false;content=first.slice(0,at);}else{chunks.push(first);let found=false;for(let next=startLine+1;next<endLine;next++){const p=state.bMarks[next]+state.tShift[next],e=state.eMarks[next],part=state.src.slice(p,e),index=findClose(part,close,0,false);if(index>=0){if(part.slice(index+close.length).trim())return false;chunks.push(part.slice(0,index));found=true;lastLine=next;break;}chunks.push(part);lastLine=next;}if(!found)return false;content=chunks.join('\n');}
 if(env&&!/^(?:equation\*?|displaymath)$/.test(env))content='\\begin{'+env+'}'+envArg+'\n'+content+'\n\\end{'+env+'}';content=normalizeTex(content);if(!content)return false;if(silent)return true;const token=state.push('ox_math_block','div',0);token.block=true;token.content=content;token.map=[startLine,lastLine+1];state.line=lastLine+1;return true;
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
 markdown.inline.ruler.before('text','ox_bare_tex_math',bareTexMath);
 markdown.block.ruler.before('fence','ox_math_block',mathBlock,{alt:['paragraph','reference','blockquote','list']});
 markdown.block.ruler.before('fence','ox_math_fence',mathFence,{alt:['paragraph','reference','blockquote','list']});
 const options={throwOnError:true,trust:false,strict:'ignore',maxExpand:1000,maxSize:20,output:'htmlAndMathml'};
 const renderMath=(tex,display,env)=>{
  const source=normalizeTex(tex),context=env||(env={});
  const macros=context.orbitMathMacros||(context.orbitMathMacros={});
  const cache=context.orbitMathCache||(context.orbitMathCache=new Map());
  if(/\\(?:gdef|def|newcommand|renewcommand|providecommand|let)\b/.test(source)){
   context.orbitMathRevision=(context.orbitMathRevision||0)+1;cache.clear();
  }
  const key=(context.orbitMathRevision||0)+'|'+(display?'d:':'i:')+source;
  const cached=cache.get(key);
  if(cached!==undefined){cache.delete(key);cache.set(key,cached);return cached;}
  let html='',lastError=null;
  const candidates=[source];
  const unwrapped=source.replace(/^\s*\\begin\{(?:aligned|alignedat|gathered)\}(?:\s*\{\d+\})?\s*([\s\S]*?)\s*\\end\{(?:aligned|alignedat|gathered)\}\s*$/,'$1').trim();
  if(unwrapped&&unwrapped!==source)candidates.push(unwrapped);
  for(const candidate of candidates){
   try{
    const rendered=window.katex.renderToString(candidate,Object.assign({},options,{displayMode:!!display,macros}));
    if(!rendered.includes('katex-error')){html=rendered;break;}
    lastError=new Error('KaTeX returned an invalid-expression marker.');
   }catch(error){lastError=error;}
  }
  if(!html){
   const detail=lastError&&lastError.message?lastError.message:'LaTeX could not be parsed';
   html='<span class="ox-math-unparsed" dir="ltr" title="'+esc(detail)+'">'+esc(source).replace(/\n/g,'<br>')+'</span>';
  }
  cache.set(key,html);
  if(cache.size>240)cache.delete(cache.keys().next().value);
  return html;
 };
 // Markdown table cells are parsed inline. Wrap each generated table in a
 // scroll container while retaining real table semantics and attributes.
 markdown.renderer.rules.table_open=(tokens,index,opts,env,self)=>
  '<div class="ox-table-scroll" role="region" tabindex="0" aria-label="جدول قابل پیمایش / Scrollable table">'+self.renderToken(tokens,index,opts);
 markdown.renderer.rules.table_close=(tokens,index,opts,env,self)=>
  self.renderToken(tokens,index,opts)+'</div>\n';
 markdown.renderer.rules.ox_math_inline=(tokens,index,opts,env)=>renderMath(tokens[index].content,false,env);
 markdown.renderer.rules.ox_math_block=(tokens,index,opts,env)=>'<div class="ox-math-display">'+renderMath(tokens[index].content,true,env)+'</div>\n';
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
 if(ok){syncChatTouchPolicy();observe();flushPendingRenders();watchChatMounts();try{document.dispatchEvent(new CustomEvent('orbitx:message-renderer-ready'));}catch(_){}}
 return ok;
}
// Markdown images are disabled, so any media inside a message was added by the app and must survive re-rendering.
function isKeptChild(child){return !!(child.hasAttribute&&(child.hasAttribute('data-orbitx-preserve')||/^(IMG|FIGURE|PICTURE|VIDEO|CANVAS)$/.test(child.tagName)||child.querySelector('img,picture,video,canvas')));}
function messageText(el){return Array.from(el.childNodes||[]).filter(node=>!(node.nodeType===1&&isKeptChild(node))).map(node=>node.textContent||'').join('');}
function render(el,raw,force=false){
 if(!el)return false;
 const text=String(raw??'');renderQueue.delete(el);pendingRenders.delete(el);el.dataset.orbitRaw=text;
 // Preserve explicitly marked media nodes across Markdown DOM replacement.
 const preservedChildren=Array.from(el.children||[]).filter(isKeptChild);
 const restorePreservedChildren=()=>{for(const child of preservedChildren){if(child.parentNode!==el)el.appendChild(child);}};
 if(!ensureReady()){
  pendingRenders.set(el,{raw:text,force:!!force});
  el.dataset.orbitxRenderState='pending';el.classList.add('ox-markdown-pending');
  if(!el.classList.contains('obot-streaming'))el.textContent=text;
  restorePreservedChildren();
  return false;
 }
 pendingRenders.delete(el);
 if(!force&&el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===text&&renderedDOMIntact(el,text))return true;
 try{
  const adapter=window.ORBITXLatexDocument;
  const prepared=adapter&&typeof adapter.preprocess==='function'?adapter.preprocess(text):text;
  const renderEnv={orbitMathMacros:{},orbitMathCache:new Map(),orbitMathRevision:0};
  const html=md.render(prepared,renderEnv);
  el.innerHTML=html;restorePreservedChildren();el.dataset.orbitxRendered='1';el.dataset.orbitxRenderedRaw=text;
  el.dataset.orbitxRenderState='ready';el.classList.remove('ox-markdown-pending');el.classList.add('ox-markdown');
  return true;
 }catch(_){
  el.textContent=text;restorePreservedChildren();el.dataset.orbitxRendered='1';el.dataset.orbitxRenderedRaw=text;el.dataset.orbitxRenderState='fallback';el.classList.remove('ox-markdown');
  return false;
 }
}
function ensureReady(){if(md)return true;void ensure();return false;}
// ORBITX-CHAT-RENDER-QUEUE-BEGIN
// History and restored messages are rendered incrementally so Markdown/KaTeX work
// cannot monopolize the first frame after opening a conversation.
function queueRender(el,raw,force=false){
 if(!el)return false;
 const text=String(raw??'');
 if(!text.trim())return false;
 if(!md)return render(el,text,force);
 if(el.dataset)el.dataset.orbitRaw=text;
 if(!force&&el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===text&&renderedDOMIntact(el,text)){
  renderQueue.delete(el);pendingRenders.delete(el);return true;
 }
 pendingRenders.delete(el);
 renderQueue.set(el,{raw:text,force:!!force});
 scheduleRenderQueue();
 return true;
}
function scheduleRenderQueue(){
 if(renderQueueScheduled||!renderQueue.size||!md||document.hidden)return;
 renderQueueScheduled=true;
 nextFrame(drainRenderQueue);
}
function drainRenderQueue(){
 renderQueueScheduled=false;
 if(!md||document.hidden||!renderQueue.size)return;
 // Map insertion order is already newest-first (enqueueScan reverses DOM order).
 // Consume only the next few entries; never copy/sort the full backlog per frame.
 const iterator=renderQueue.entries(),started=performance.now();
 let processed=0,visited=0;
 while(processed<RENDER_BATCH_LIMIT&&visited<RENDER_SCAN_LIMIT){
  const next=iterator.next();if(next.done)break;
  const [el,state]=next.value;visited++;
  if(renderQueue.get(el)!==state)continue;
  renderQueue.delete(el);
  if(!el||el.isConnected===false||el.dataset?.orbitRaw!==state.raw){pendingRenders.delete(el);continue;}
  render(el,state.raw,state.force);processed++;
  if(performance.now()-started>=RENDER_FRAME_BUDGET_MS)break;
 }
 if(renderQueue.size)scheduleRenderQueue();
}
function cancelQueuedRenders(root){
 const contains=el=>!root||el===root||!!(root.contains&&root.contains(el));
 let removed=0;
 for(const el of renderQueue.keys())if(contains(el)){renderQueue.delete(el);removed++;}
 for(const el of pendingRenders.keys())if(contains(el)){pendingRenders.delete(el);removed++;}
 return removed;
}
// ORBITX-CHAT-RENDER-QUEUE-END
function candidates(root){const base=root&&root.querySelectorAll?root:document,out=[];if(base.matches&&base.matches('#botPanel .obot-msg.bot'))out.push(base);if(base.querySelectorAll)base.querySelectorAll('#botPanel .obot-msg.bot').forEach(el=>out.push(el));return out;}
function containsMathSource(source){
 if(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\\\\\([\s\S]*?\\\\\)|\\\\\[[\s\S]*?\\\\\]|\$\$[\s\S]*?\$\$|\\begin\{(?:equation|align|alignat|flalign|eqnarray|gather|multline|aligned|cases|matrix|pmatrix|bmatrix)/.test(source))return true;
 let cursor=0;
 while((cursor=source.indexOf('$',cursor))>=0){
  if(escapedAt(source,cursor)||source[cursor+1]==='$'||source[cursor-1]==='$'){cursor++;continue;}
  const close=findClose(source,'$',cursor+1,true);
  if(close<0)break;
  if(looksLikeInlineMath(source.slice(cursor+1,close)))return true;
  cursor=close+1;
 }
 return /[A-Za-zΑ-Ωα-ω0-9]\s*[\^_]\s*(?:\{[^{}]{1,160}\}|\w+)/.test(source);
}
function renderedDOMIntact(el,raw){
 if(!el)return false;if(el.dataset&&el.dataset.orbitxRenderState==='fallback')return true;if(!el.classList||!el.classList.contains('ox-markdown'))return false;if(el.childNodes&&el.childNodes.length===0)return false;
 const has=selector=>{try{return !!(el.querySelector&&el.querySelector(selector));}catch(_){return false;}};
 const source=String(raw||''),outsideCode=source.replace(/\x60{3,}[\s\S]*?\x60{3,}|~{3,}[\s\S]*?~{3,}/g,'').replace(/\x60[^\x60\n]*\x60/g,'');
 const hasCode=/(?:^|\n)\s*(?:\x60{3,}|~{3,})/.test(source);if(hasCode&&!has('pre > code'))return false;
 const hasTable=/(?:^|\n)\s*\|[^\n]+\|\s*\r?\n\s*\|?\s*:?-{3,}/.test(outsideCode)||/\\begin\{(?:tabular\*?|longtable|table\*?)\}/.test(outsideCode);if(hasTable&&!has('.ox-table-scroll table'))return false;
 const hasMath=containsMathSource(outsideCode);if(hasMath&&!has('.katex,.ox-math-unparsed'))return false;
 return true;
}
function flushPendingRenders(){
 for(const [el,state] of pendingRenders){
  if(!el||el.isConnected===false||el.dataset&&el.dataset.orbitRaw!==state.raw){pendingRenders.delete(el);continue;}
  if(md)queueRender(el,state.raw,state.force);
 }
}
function enqueueScan(root,force=false){
 if(!md){void ensure();return 0;}
 let count=0;
 const list=candidates(root).reverse();
 list.forEach(el=>{
  if(el.classList.contains('obot-dots')||el.classList.contains('obot-streaming'))return;
  const raw=el.dataset.orbitRaw!==undefined?el.dataset.orbitRaw:messageText(el);
  if(!raw.trim())return;
  if(!force&&el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===raw&&renderedDOMIntact(el,raw))return;
  if(queueRender(el,raw,force))count++;
 });
 return count;
}
function scan(root,force=false){if(!md){void ensure();return 0;}let count=0;candidates(root).forEach(el=>{if(el.classList.contains('obot-dots')||el.classList.contains('obot-streaming'))return;const raw=el.dataset.orbitRaw!==undefined?el.dataset.orbitRaw:messageText(el);if(!raw.trim())return;if(!force&&el.dataset.orbitxRendered==='1'&&el.dataset.orbitxRenderedRaw===raw&&renderedDOMIntact(el,raw))return;if(render(el,raw,force))count++;});return count;}
function observe(){
 const log=document.querySelector('#botPanel .obot-log');if(!log){if(observer)observer.disconnect();observer=null;observedLog=null;return;}if(observer&&observedLog===log)return;if(observer)observer.disconnect();observer=null;observedLog=log;
 let queued=false,roots=new Set();
 const queue=node=>{
  if(node&&node.nodeType===3)node=node.parentElement;
  if(!node||node.nodeType!==1)return;
  const msg=node.matches&&node.matches('.obot-msg.bot')?node:node.closest&&node.closest('.obot-msg.bot');
  if(msg)roots.add(msg);
  else if(node.querySelectorAll)node.querySelectorAll('.obot-msg.bot').forEach(x=>roots.add(x));
  if(queued)return;queued=true;
  nextFrame(()=>{
   queued=false;
   const list=[...roots];roots.clear();
   // Sort only the changed roots once per mutation batch, not the entire
   // render backlog on every animation frame.
   list.sort((a,b)=>{
    if(a===b)return 0;
    if(a?.isConnected===false)return 1;
    if(b?.isConnected===false)return -1;
    try{const position=a.compareDocumentPosition(b);return position&4?1:position&2?-1:0;}catch(_){return 0;}
   });
   list.forEach(el=>enqueueScan(el));
  });
 };
 observer=new MutationObserver(records=>records.forEach(record=>{if(record.type==='attributes'){queue(record.target);return;}if(record.type==='childList'){const target=record.target;if(target&&target.nodeType===1&&(target.matches&&target.matches('.obot-msg.bot')||target.closest&&target.closest('.obot-msg.bot')))queue(target);record.addedNodes&&record.addedNodes.forEach(queue);return;}if(record.type==='characterData'&&record.target.parentElement)queue(record.target.parentElement);}));
 observer.observe(log,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class']});enqueueScan(log);
}
window.ORBITXMessageRenderer={render,scan,enqueue:enqueueScan,cancelQueued:cancelQueuedRenders,retry:ensure,refresh:queueRefresh,version:'2.2.0-optimized-history-queue'};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{void ensure();},{once:true});
else void ensure();
window.addEventListener('load',()=>{void ensure();enqueueScan(document);},{once:true});
window.addEventListener('pageshow',queueRefresh);
window.addEventListener('focus',queueRefresh);
window.addEventListener('popstate',queueRefresh);
window.addEventListener('hashchange',queueRefresh);
let resizePolicyQueued=false;
function queueTouchPolicy(){if(resizePolicyQueued)return;resizePolicyQueued=true;nextFrame(()=>{resizePolicyQueued=false;syncChatTouchPolicy();});}
window.addEventListener('resize',queueTouchPolicy,{passive:true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)queueRefresh();});
document.addEventListener('orbitx:chat-history-restored',queueRefresh);
document.addEventListener('orbitx:navigation-complete',queueRefresh);
})();