(()=>{'use strict';
if(window.__orbitxVisibleThinkingV1358)return;window.__orbitxVisibleThinkingV1358=true;
const panel=document.getElementById('botPanel'),log=panel&&panel.querySelector('.obot-log');
if(!log)return;
const fa=()=>!/^en/i.test(document.documentElement.lang||'fa');
let active=null;
const labels={start:['در حال بررسی درخواست...','Reviewing your request...'],remote:['در حال پردازش با هوش مصنوعی...','Processing with AI...'],ready:['در حال آماده‌سازی پاسخ نهایی...','Preparing the final answer...'],fallback:['در حال آماده‌سازی پاسخ جایگزین...','Preparing a fallback response...']};
function setLabel(key){if(!active||!active.isConnected)return;const n=active.querySelector('.oxvt-label');if(n)n.textContent=labels[key][fa()?0:1];}
function removeActive(){if(!active)return;const n=active;active=null;n.classList.add('oxvt-out');setTimeout(()=>n.remove(),180);}
function begin(anchor){
 removeActive();
 const n=document.createElement('div');n.className='obot-thinking-status';n.setAttribute('role','status');n.setAttribute('aria-live','polite');
 const label=document.createElement('span');label.className='oxvt-label';label.textContent=labels.start[fa()?0:1];
 const dots=document.createElement('span');dots.className='oxvt-dots';dots.innerHTML='<i></i><i></i><i></i>';
 n.append(label,dots);active=n;
 if(anchor&&anchor.parentNode)anchor.insertAdjacentElement('afterend',n);else log.appendChild(n);
}
const style=document.createElement('style');style.id='orbitx-visible-thinking-v1358-css';style.textContent=
'#botPanel .obot-thinking-status{flex:none;align-self:flex-start;display:flex;align-items:center;gap:12px;max-width:88%;min-width:0;margin:2px 0 7px;padding:9px 12px;border:1px solid color-mix(in srgb,var(--a) 28%,var(--line));border-radius:14px;background:color-mix(in srgb,var(--panel) 88%,var(--a) 12%);color:var(--muted);font-size:11px;line-height:1.7;box-shadow:0 5px 18px color-mix(in srgb,var(--a) 8%,transparent);transition:opacity .18s,transform .18s}'+
'#botPanel .obot-thinking-status .oxvt-label{min-width:0;overflow-wrap:anywhere}'+
'#botPanel .obot-thinking-status .oxvt-dots{display:flex;align-items:center;gap:4px;flex:none}'+
'#botPanel .obot-thinking-status .oxvt-dots i{width:5px;height:5px;border-radius:50%;background:var(--a);animation:oxvtPulse 1.15s ease-in-out infinite}'+
'#botPanel .obot-thinking-status .oxvt-dots i:nth-child(2){animation-delay:.16s}#botPanel .obot-thinking-status .oxvt-dots i:nth-child(3){animation-delay:.32s}'+
'#botPanel .obot-thinking-status.oxvt-out{opacity:0;transform:translateY(-3px)}'+
'@keyframes oxvtPulse{0%,80%,100%{opacity:.35;transform:scale(.72)}40%{opacity:1;transform:scale(1.12)}}'+
'@media(prefers-reduced-motion:reduce){#botPanel .obot-thinking-status .oxvt-dots i{animation:none;opacity:.8}}';
(document.head||document.documentElement).appendChild(style);
const inspect=node=>{
 if(!node||node.nodeType!==1)return;
 if(node.matches&&node.matches('.obot-dots'))begin(node);
 if(node.matches&&node.matches('.obot-msg.bot:not(.obot-dots)'))removeActive();
 if(node.querySelectorAll){node.querySelectorAll('.obot-dots').forEach(begin);node.querySelectorAll('.obot-msg.bot:not(.obot-dots)').forEach(removeActive);}
};
new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(inspect))).observe(log,{childList:true,subtree:true});
log.querySelectorAll('.obot-dots').forEach(begin);
const baseFetch=window.fetch.bind(window);
window.fetch=function(input,init){
 const url=typeof input==='string'?input:(input&&input.url)||'';
 const method=String(init&&init.method||input&&input.method||'GET').toUpperCase();
 if(url.includes('/api/chat')&&method==='POST'){
  setLabel('remote');
  return baseFetch(input,init).then(response=>{setLabel('ready');return response;}).catch(error=>{setLabel('fallback');throw error;});
 }
 return baseFetch(input,init);
};
document.addEventListener('orbitx:languagechange',()=>{if(active)setLabel('start');});
})();