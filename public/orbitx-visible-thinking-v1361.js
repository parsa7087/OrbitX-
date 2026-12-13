(()=>{'use strict';
if(window.__orbitxVisibleThinkingV1361)return;window.__orbitxVisibleThinkingV1361=true;
const panel=document.getElementById('botPanel'),log=panel&&panel.querySelector('.obot-log');
if(!panel||!log)return;
const fa=()=>!/^en/i.test(document.documentElement.lang||'fa');
let active=null,pollTimer=0,polling=false,pollInFlight=false,pollStartedAt=0;
const labels={
 analyze:['در حال بررسی درخواست...','Reviewing your request...'],
 searching:['در حال جست‌وجوی زمینه‌های مرتبط...','Searching relevant context...'],
 thinking:['در حال فکر کردن...','Thinking...'],
 finalizing:['در حال آماده‌سازی پاسخ...','Preparing the answer...'],
 fallback:['در حال بازیابی پاسخ...','Recovering the response...']
};
function setLabel(key){if(!active||!active.isConnected)return;const n=active.querySelector('.oxvt-label');if(n)n.textContent=(labels[key]||labels.analyze)[fa()?0:1];}
function stopPolling(){polling=false;if(pollTimer)clearTimeout(pollTimer);pollTimer=0;}
function removeActive(preserveThinking=false){
 stopPolling();
 if(!preserveThinking)panel.classList.remove('obot-thinking');
 if(!active)return;
 const n=active;active=null;n.classList.add('oxvt-out');
 setTimeout(()=>{if(n.isConnected)n.remove();},180);
}
document.addEventListener('orbitx:answer-complete',()=>removeActive());
function begin(anchor){
 // The native v1361 dots are replaced just before the network call. Keep the
 // thinking state alive across that hand-off instead of letting the orb go idle.
 removeActive(true);
 panel.classList.add('obot-thinking');
 const n=document.createElement('div');n.className='obot-thinking-status';
 n.setAttribute('role','status');n.setAttribute('aria-live','polite');
 const label=document.createElement('span');label.className='oxvt-label';
 label.textContent=labels.analyze[fa()?0:1];
 const dots=document.createElement('span');dots.className='oxvt-dots';
 dots.innerHTML='<i></i><i></i><i></i>';
 n.append(label,dots);active=n;
 if(anchor&&anchor.parentNode)anchor.insertAdjacentElement('afterend',n);else log.appendChild(n);
}
const style=document.createElement('style');style.id='orbitx-visible-thinking-v1361-css';style.textContent=
'#botPanel .obot-thinking-status{flex:none;align-self:flex-start;display:flex;align-items:center;gap:12px;max-width:88%;min-width:0;margin:2px 0 7px;padding:9px 12px;border:1px solid color-mix(in srgb,var(--a) 28%,var(--line));border-radius:14px;background:color-mix(in srgb,var(--panel) 88%,var(--a) 12%);color:var(--muted);font-size:11px;line-height:1.7;box-shadow:0 5px 18px color-mix(in srgb,var(--a) 8%,transparent);transition:opacity .18s,transform .18s}'+
'#botPanel .obot-thinking-status .oxvt-label{min-width:0;overflow-wrap:anywhere}'+
'#botPanel .obot-thinking-status .oxvt-dots{display:flex;align-items:center;gap:4px;flex:none}'+
'#botPanel .obot-thinking-status .oxvt-dots i{width:5px;height:5px;border-radius:50%;background:var(--a);animation:oxvtPulse1361 1.15s ease-in-out infinite}'+
'#botPanel .obot-thinking-status .oxvt-dots i:nth-child(2){animation-delay:.16s}#botPanel .obot-thinking-status .oxvt-dots i:nth-child(3){animation-delay:.32s}'+
'#botPanel .obot-thinking-status.oxvt-out{opacity:0;transform:translateY(-3px)}'+
'@keyframes oxvtPulse1361{0%,80%,100%{opacity:.35;transform:scale(.72)}40%{opacity:1;transform:scale(1.12)}}'+
'html.orbitx-reduce-motion #botPanel .obot-thinking-status .oxvt-dots i{animation:none!important;opacity:.8}'+
'@media(prefers-reduced-motion:reduce){#botPanel .obot-thinking-status .oxvt-dots i{animation:none;opacity:.8}}';
(document.head||document.documentElement).appendChild(style);
const inspect=node=>{
 if(!node||node.nodeType!==1)return;
 if(node.matches&&node.matches('.obot-dots'))begin(node);
 if(node.matches&&node.matches('.obot-msg.bot:not(.obot-dots)'))removeActive();
 if(node.querySelectorAll){
  node.querySelectorAll('.obot-dots').forEach(begin);
  node.querySelectorAll('.obot-msg.bot:not(.obot-dots)').forEach(()=>removeActive());
 }
};
new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(inspect))).observe(log,{childList:true,subtree:true});
log.querySelectorAll('.obot-dots').forEach(begin);
const baseFetch=window.fetch.bind(window);
function pollStatus(id){
 if(!polling||pollInFlight)return;
 pollInFlight=true;
 baseFetch('/api/chat/status?id='+encodeURIComponent(id),{cache:'no-store',credentials:'same-origin'})
  .then(r=>r.ok?r.json():null).then(data=>{
   if(!data||!polling)return;
   if(data.phase==='searching')setLabel('searching');
   else if(data.phase==='thinking')setLabel('thinking');
   else if(data.phase==='finalizing')setLabel('finalizing');
   else if(data.phase==='failed'){setLabel('fallback');removeActive();return;}
   if(data.phase==='complete'){removeActive();return;}
  }).catch(()=>{}).finally(()=>{
   pollInFlight=false;
   if(polling){
    if(Date.now()-pollStartedAt>105000){removeActive();return;}
    pollTimer=setTimeout(()=>pollStatus(id),650);
   }
  });
}
window.fetch=function(input,init){
 const url=typeof input==='string'?input:(input&&input.url)||'';
 const method=String(init&&init.method||input&&input.method||'GET').toUpperCase();
 if(url.includes('/api/chat')&&method==='POST'){
  const id=crypto.randomUUID();
  const headers=new Headers(init&&init.headers||input&&input.headers||{});
  headers.set('X-Orbit-Request-Id',id);
  const next=Object.assign({},init||{},{headers});
  stopPolling();polling=true;pollStartedAt=Date.now();
  panel.classList.add('obot-thinking');
  setLabel('searching');pollStatus(id);
  return baseFetch(input,next).then(response=>{
   if(!response.ok){setLabel('fallback');removeActive();}
   else response.clone().text().then(()=>removeActive()).catch(()=>{});
   return response;
  }).catch(error=>{setLabel('fallback');removeActive();throw error;});
 }
 return baseFetch(input,init);
};
document.addEventListener('orbitx:languagechange',()=>{if(active)setLabel('analyze');});
addEventListener('pagehide',()=>removeActive());
})();