/* ORBIT X chat horizontal scrolling for tables, code and KaTeX (v2)
 * - Touch: native horizontal scrolling (the page CSS forces touch-action:pan-y on everything
 *   in the chat log, so scrollable regions must opt back in to pan-x).
 * - Keyboard open (html.obot-kb): the page sets touch-action:none and scrolls the log in JS,
 *   so horizontal gestures are handled here.
 * - Mouse: click-and-drag.
 * - Formulas wider than their line get their own scroll box (.ox-math-wide).
 */
(()=>{'use strict';
const panel=document.getElementById('botPanel');
if(!panel||panel.dataset.oxChatTableDrag==='1')return;
panel.dataset.oxChatTableDrag='1';
const root=document.documentElement;
const SCROLLERS='.ob-tbl, pre.ob-code, div.ox-math, span.ox-math.ox-math-wide, p.ob-p';
const style=document.createElement('style');
style.id='orbitx-v1495-chat-table-drag-css';
const P='html body #botPanel#botPanel .obot-log .obot-msg.bot';
const touchSel=['.ob-tbl','pre.ob-code','div.ox-math','span.ox-math.ox-math-wide','p.ob-p.ox-x-scroll']
 .map(s=>`html:not(.obot-kb) body #botPanel#botPanel .obot-log .obot-msg.bot ${s},html:not(.obot-kb) body #botPanel#botPanel .obot-log .obot-msg.bot ${s} *`).join(',');
style.textContent=`
${touchSel}{touch-action:pan-x pan-y pinch-zoom!important}
${P} :is(.ob-tbl,pre.ob-code,div.ox-math,span.ox-math.ox-math-wide){max-width:100%;min-width:0;overflow-x:auto!important;overflow-y:hidden!important;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;scroll-behavior:auto!important;scrollbar-width:thin}
${P} span.ox-math.ox-math-wide{display:block;box-sizing:border-box;width:100%;direction:ltr;text-align:left;padding:3px 1px 6px}
${P} span.ox-math.ox-math-wide .katex-display{margin:0;width:max-content;min-width:100%}
${P} .ob-tbl>table{width:max-content!important;min-width:100%!important;max-width:none!important;table-layout:auto}
${P} .ob-tbl :is(th,td):has(.ox-math){max-width:none}
/* markdown lists share the class name .ox-list with an unrelated panel list; undo its styles here */
${P} :is(ul,ol).ox-list{overflow:visible!important;overscroll-behavior:auto!important}
${P} :is(ul,ol).ox-list strong{display:inline!important;-webkit-line-clamp:none!important;overflow:visible!important;unicode-bidi:isolate}
${P} :is(ul,ol).ox-list p{display:block!important;-webkit-line-clamp:none!important}
${P} :is(ul,ol).ox-list p:not(:has(.ox-math)){overflow:visible!important}
${P} .ox-chat-dragging,${P} .ox-chat-dragging *{cursor:grabbing!important;user-select:none!important;-webkit-user-select:none!important}
`;
(document.head||root).appendChild(style);

/* ---- formulas wider than their container ---- */
function naturalWidth(math){
 let left=Infinity,right=-Infinity;
 math.querySelectorAll('.katex-html .base, .katex-html .tag').forEach(b=>{
  const r=b.getBoundingClientRect();if(!r.width)return;
  left=Math.min(left,r.left);right=Math.max(right,r.right);
 });
 return right>left?right-left:0;
}
function measure(){
 panel.querySelectorAll('.obot-msg.bot span.ox-math').forEach(m=>{
  if(m.closest('.ob-tbl'))return; /* the table itself scrolls */
  const host=m.parentElement&&m.parentElement.closest('p,li,h1,h2,h3,h4,h5,h6,blockquote,.obot-msg');
  if(!host||!host.clientWidth)return; /* hidden */
  const cs=getComputedStyle(host);
  const room=host.clientWidth-(parseFloat(cs.paddingLeft)||0)-(parseFloat(cs.paddingRight)||0);
  const w=naturalWidth(m);
  if(w)m.classList.toggle('ox-math-wide',w>room+1);
 });
 panel.querySelectorAll('.obot-msg.bot p.ob-p').forEach(p=>{
  p.classList.toggle('ox-x-scroll',p.scrollWidth>p.clientWidth+2&&/auto|scroll/.test(getComputedStyle(p).overflowX));
 });
}
let queued=0;
function schedule(){if(queued)return;queued=requestAnimationFrame(()=>{queued=0;measure();});}
const log=panel.querySelector('.obot-log');
if(log){
 new MutationObserver(schedule).observe(log,{childList:true,subtree:true});
 if(window.ResizeObserver)new ResizeObserver(schedule).observe(log);
}
new MutationObserver(schedule).observe(panel,{attributes:true,attributeFilter:['class']});
addEventListener('resize',schedule,{passive:true});
if(document.fonts){
 if(document.fonts.ready)document.fonts.ready.then(schedule);
 if(document.fonts.addEventListener)document.fonts.addEventListener('loadingdone',schedule);
}
schedule();

/* ---- gesture handling ---- */
function region(target){
 if(!target||typeof target.closest!=='function')return null;
 for(let el=target.closest(SCROLLERS);el&&panel.contains(el);el=el.parentElement&&el.parentElement.closest(SCROLLERS)){
  if(el.scrollWidth>el.clientWidth+2&&/auto|scroll/.test(getComputedStyle(el).overflowX))return el;
 }
 return null;
}
function begin(el,x,y){return{el,x,y,left:el.scrollLeft||0,dragging:false};}
/* returns true while this is a horizontal drag. Content follows the finger in LTR and RTL alike. */
function move(s,x,y){
 const dx=x-s.x,dy=y-s.y;
 if(!s.dragging){
  if(Math.abs(dx)<6&&Math.abs(dy)<6)return false;
  if(Math.abs(dx)<=Math.abs(dy)){s.dead=true;return false;}
  s.dragging=true;s.el.classList.add('ox-chat-dragging');
 }
 s.el.scrollLeft=s.left-dx;
 return true;
}
function end(s){if(s&&s.dragging)s.el.classList.remove('ox-chat-dragging');}

let touch=null;
addEventListener('touchstart',e=>{
 end(touch);touch=null;
 if(!root.classList.contains('obot-kb')||e.touches.length!==1)return;
 const el=region(e.target);if(el)touch=begin(el,e.touches[0].clientX,e.touches[0].clientY);
},{capture:true,passive:true});
addEventListener('touchmove',e=>{
 if(!touch||touch.dead||e.touches.length!==1)return;
 if(move(touch,e.touches[0].clientX,e.touches[0].clientY)){
  if(e.cancelable)e.preventDefault();
  e.stopImmediatePropagation(); /* keep the page's vertical log scroller out of it */
 }
},{capture:true,passive:false});
const touchDone=()=>{end(touch);touch=null;};
addEventListener('touchend',touchDone,{capture:true,passive:true});
addEventListener('touchcancel',touchDone,{capture:true,passive:true});

let mouse=null;
panel.addEventListener('pointerdown',e=>{
 if(e.pointerType!=='mouse'||e.button!==0||e.target.closest('button'))return;
 const el=region(e.target);if(el)mouse=begin(el,e.clientX,e.clientY);
},{capture:true,passive:true});
addEventListener('pointermove',e=>{
 if(!mouse||mouse.dead||e.pointerType!=='mouse')return;
 if(move(mouse,e.clientX,e.clientY)&&e.cancelable)e.preventDefault();
},{capture:true,passive:false});
const mouseDone=()=>{end(mouse);mouse=null;};
addEventListener('pointerup',mouseDone,{capture:true,passive:true});
addEventListener('pointercancel',mouseDone,{capture:true,passive:true});
})();