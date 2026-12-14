(()=>{'use strict';
 const panel=document.getElementById('botPanel'),log=panel&&panel.querySelector('.obot-log');
 if(!log||window.ORBITAI_CHAT_MEMORY)return;
 const KEY='orbitx-chat-history-v1',CK='orbitx-chat-conversation-v2',MAX=120,MAX_TEXT=12000;
 const clean=(role,content)=>({role,content:String(content||'').trim().slice(0,MAX_TEXT)});
 const load=()=>{try{const a=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(a)?a.filter(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string').slice(-MAX).map(x=>clean(x.role,x.content)).filter(x=>x.content):[];}catch(_){return[];}};
 let memory=load(),conversationId='';
 try{conversationId=localStorage.getItem(CK)||'';if(!/^[0-9a-f-]{36}$/i.test(conversationId)){conversationId=crypto.randomUUID();localStorage.setItem(CK,conversationId);}}catch(_){}
 const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(memory.slice(-MAX)));}catch(_){}};
 const remember=(role,content)=>{const item=clean(role,content);if(!item.content||!['user','assistant'].includes(role))return;const last=memory[memory.length-1];if(last&&last.role===item.role&&last.content===item.content)return;memory.push(item);if(memory.length>MAX)memory=memory.slice(-MAX);save();};
 const stop=new Set('the and for with that this from have what when where which who you your are was were been can could would should please tell me about into onto then than also just like want need did do does how why it is a an to of in on at as be or we i من و به از که را با برای این آن اون یک تا در هم چه چی چطور چرا گفتی گفتم قبلا قبلی درباره میشه میخواهم میخوام'.split(' '));
 const terms=v=>{const s=String(v||'').toLowerCase(),words=(s.match(/[\p{L}\p{N}]{2,}/gu)||[]).filter(x=>!stop.has(x)),emoji=(s.match(/[\p{Extended_Pictographic}](?:\uFE0F|\u200D[\p{Extended_Pictographic}]|[\u{1F3FB}-\u{1F3FF}])*/gu)||[]);return words.concat(emoji);};
 const historyFor=query=>{const end=memory.length&&memory[memory.length-1].role==='user'&&memory[memory.length-1].content===String(query||'').trim().slice(0,MAX_TEXT)?memory.length-1:memory.length,start=Math.max(0,end-8),recent=memory.slice(start,end).map((item,i)=>({item,index:start+i})),q=new Set(terms(query)),older=memory.slice(0,start).map((item,index)=>{let score=0;for(const w of new Set(terms(item.content)))if(q.has(w))score++;return{item,index,score};}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.index-a.index).slice(0,2),seen=new Set();return[...older,...recent].sort((a,b)=>a.index-b.index).filter(x=>{const k=x.item.role+'|'+x.item.content;if(seen.has(k))return false;seen.add(k);return true;}).slice(-10).map(x=>x.item);};
 const nativeFetch=window.fetch.bind(window);
 const collectMessage=el=>{if(!el||el.nodeType!==1||el.dataset.orbitMemoryRestored==='1'||el.classList.contains('obot-dots'))return;const role=el.classList.contains('me')?'user':el.classList.contains('bot')?'assistant':'';if(!role)return;const content=String(el.dataset.orbitRaw||el.textContent||'').trim();if(!content||el.dataset.orbitMemorySavedContent===content)return;remember(role,content);el.dataset.orbitMemorySavedContent=content;};
 const observer=new MutationObserver(records=>records.forEach(record=>{
  const target=record.target;
  if(target&&target.nodeType===1){
   const message=target.matches&&target.matches('.obot-msg.me,.obot-msg.bot')?target:target.closest&&target.closest('.obot-msg.me,.obot-msg.bot');
   if(message)collectMessage(message);
  }else if(target&&target.nodeType===3&&target.parentElement){
   const message=target.parentElement.closest&&target.parentElement.closest('.obot-msg.me,.obot-msg.bot');
   if(message)collectMessage(message);
  }
  record.addedNodes&&record.addedNodes.forEach(node=>{
   if(!node||node.nodeType!==1)return;
   if(node.matches&&node.matches('.obot-msg.me,.obot-msg.bot'))collectMessage(node);
   else if(node.querySelectorAll)node.querySelectorAll('.obot-msg.me,.obot-msg.bot').forEach(collectMessage);
  });
 }));
 const observeMemory=()=>observer.observe(log,{childList:true,subtree:true,characterData:true});
 const sameHistory=(a,b)=>a.length===b.length&&a.every((item,i)=>item.role===b[i].role&&item.content===b[i].content);
 let renderToken=0;
 const renderHistory=items=>{
  const token=++renderToken;observer.disconnect();
  log.querySelectorAll('[data-orbit-memory-restored="1"]').forEach(node=>node.remove());
  let index=0;
  const chunk=()=>{
   if(token!==renderToken)return;
   const fragment=document.createDocumentFragment(),end=Math.min(index+8,items.length);
   for(;index<end;index++){
    const item=items[index],node=document.createElement('div');
    node.className='obot-msg '+(item.role==='user'?'me':'bot');
    node.dataset.orbitRaw=item.content;node.dataset.orbitMemoryRestored='1';
    if(item.role==='assistant'&&window.ORBITXMessageRenderer?.render)window.ORBITXMessageRenderer.render(node,item.content,true);else node.textContent=item.content;
    fragment.appendChild(node);
   }
   if(fragment.childNodes.length)log.appendChild(fragment);
   if(index<items.length){requestAnimationFrame(chunk);return;}
   log.scrollTop=log.scrollHeight;observeMemory();
   window.ORBITXMessageRenderer?.refresh?.();
   document.dispatchEvent(new CustomEvent('orbitx:chat-history-restored'));
  };
  requestAnimationFrame(chunk);
 };
 observeMemory();
 renderHistory(memory.slice(-MAX));
 window.fetch=async function(input,init){const url=typeof input==='string'?input:(input&&input.url)||'',method=String(init&&init.method||'GET').toUpperCase();if(url.includes('/api/chat')&&method==='POST'&&init&&typeof init.body==='string'){let payload;try{payload=JSON.parse(init.body);}catch(_){return nativeFetch(input,init);}remember('user',payload.message);payload.history=historyFor(payload.message);if(conversationId)payload.conversationId=conversationId;return nativeFetch(input,Object.assign({},init,{body:JSON.stringify(payload),credentials:'same-origin'}));}return nativeFetch(input,init);};
 const restoreFromDatabase=async()=>{
  try{
   await nativeFetch('/api/memory/bootstrap',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({history:memory.slice(-MAX),conversationId}),credentials:'same-origin'});
   const response=await nativeFetch('/api/memory/conversation?conversationId='+encodeURIComponent(conversationId),{cache:'no-store',credentials:'same-origin'});
   if(!response.ok)return;
   const data=await response.json();
   if(!Array.isArray(data.messages)||!data.messages.length)return;
   const databaseHistory=data.messages.map(item=>clean(item.role,item.content)).filter(item=>item.content);
   let matchedLocalIndex=-1;
   for(let i=memory.length-1;i>=0;i--){
    if(databaseHistory.some(item=>item.role===memory[i].role&&item.content===memory[i].content)){matchedLocalIndex=i;break;}
   }
   const pending=matchedLocalIndex>=0?memory.slice(matchedLocalIndex+1):memory.filter(item=>!databaseHistory.some(saved=>saved.role===item.role&&saved.content===item.content));
   const mergedHistory=[...databaseHistory,...pending].slice(-MAX);
   const changed=!sameHistory(memory,mergedHistory);
   memory=mergedHistory;save();
   if(changed&&!log.querySelector('.obot-dots,.obot-streaming'))renderHistory(memory);
   else window.ORBITXMessageRenderer?.refresh?.();
  }catch(error){console.warn('[ORBIT X] database conversation restore unavailable:',error?.name||'unknown');}
};
void restoreFromDatabase();
 const snapshotAndSave=()=>{
  log.querySelectorAll('.obot-msg.me,.obot-msg.bot').forEach(collectMessage);
  save();
 };
 window.addEventListener('pagehide',snapshotAndSave,{capture:true});
 window.addEventListener('beforeunload',snapshotAndSave,{capture:true});
 window.addEventListener('pageshow',()=>window.ORBITXMessageRenderer?.refresh?.(),{passive:true});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)snapshotAndSave();
  else window.ORBITXMessageRenderer?.refresh?.();
 });
 window.ORBITAI_CHAT_MEMORY={count:()=>memory.length,remember:(role,content)=>remember(role,content),recent:()=>memory.slice(-MAX).map(x=>({...x})),clear:()=>{memory=[];try{localStorage.removeItem(KEY);}catch(_){}nativeFetch('/api/memory',{method:'DELETE',credentials:'same-origin'}).catch(()=>{});log.querySelectorAll('.obot-msg').forEach(x=>x.remove());return true;}};
})();
