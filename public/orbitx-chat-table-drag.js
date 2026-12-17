(()=>{'use strict';
const panel=document.getElementById('botPanel');
if(!panel||panel.dataset.oxChatTableDrag==='1')return;
panel.dataset.oxChatTableDrag='1';
const style=document.createElement('style');
style.id='orbitx-v1495-chat-table-drag-css';
style.textContent=`
#botPanel .ob-tbl,#botPanel .ox-math{max-width:100%;min-width:0;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y pinch-zoom;cursor:grab}
#botPanel .ob-tbl{overflow-x:auto!important;overflow-y:hidden!important;scroll-behavior:auto!important}
#botPanel .ob-tbl>table{width:max-content!important;max-width:none!important;table-layout:auto}
#botPanel .ob-tbl.ox-chat-dragging,#botPanel .ox-math.ox-chat-dragging{cursor:grabbing!important;user-select:none!important;-webkit-user-select:none!important;scroll-behavior:auto!important}
#botPanel .ox-chat-dragging *{user-select:none!important;-webkit-user-select:none!important}
`;
(document.head||document.documentElement).appendChild(style);
let active=null;
function prepare(viewport){
 if(!viewport.classList.contains('ob-tbl'))return;
 const table=viewport.querySelector('table');if(!table)return;
 const rows=Array.from(table.rows||[]);
 const columns=Math.max(1,...rows.map(row=>row.cells?row.cells.length:0));
 if((window.innerWidth||document.documentElement.clientWidth||0)<=640){
  table.style.minWidth=Math.min(1200,Math.max(viewport.clientWidth,columns*112))+'px';
 }
}
function region(target){
 if(!target||typeof target.closest!=='function')return null;
 const viewport=target.closest('#botPanel .ob-tbl, #botPanel .ox-math');
 return viewport&&panel.contains(viewport)?viewport:null;
}
function finish(event){
 if(!active||event&&event.pointerId!==active.pointerId)return;
 const state=active;active=null;
 if(state.dragging)state.viewport.classList.remove('ox-chat-dragging');
 try{state.viewport.releasePointerCapture(state.pointerId)}catch(_){}
}
panel.addEventListener('pointerdown',event=>{
 if(event.isPrimary===false||(event.pointerType==='mouse'&&event.button!==0))return;
 const viewport=region(event.target);if(!viewport)return;
 prepare(viewport);
 if(!Number.isFinite(viewport.scrollWidth)||!Number.isFinite(viewport.clientWidth)||viewport.scrollWidth<=viewport.clientWidth+2)return;
 active={viewport,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,startScrollLeft:viewport.scrollLeft||0,rtl:getComputedStyle(viewport).direction==='rtl',dragging:false};
 try{viewport.setPointerCapture(event.pointerId)}catch(_){}
},{capture:true,passive:true});
panel.addEventListener('pointermove',event=>{
 if(!active||event.pointerId!==active.pointerId)return;
 const dx=event.clientX-active.startX,dy=event.clientY-active.startY;
 if(!active.dragging){
  if(Math.abs(dx)<7&&Math.abs(dy)<7)return;
  if(Math.abs(dy)>Math.abs(dx)*1.15){finish(event);return;}
  if(Math.abs(dx)<=Math.abs(dy)*1.15)return;
  active.dragging=true;active.viewport.classList.add('ox-chat-dragging');
 }
 active.viewport.scrollLeft=active.startScrollLeft+(active.rtl?dx:-dx);
 if(event.cancelable&&typeof event.preventDefault==='function')event.preventDefault();
},{capture:true,passive:false});
panel.addEventListener('pointerup',finish,{capture:true,passive:true});
panel.addEventListener('pointercancel',finish,{capture:true,passive:true});
panel.addEventListener('lostpointercapture',finish,{capture:true,passive:true});
})();