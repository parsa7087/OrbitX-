(()=>{'use strict';
 const panel=document.getElementById('botPanel'),log=panel&&panel.querySelector('.obot-log');
 if(!log||window.ORBITAI_CHAT_MEMORY)return;
 const PREFIX='orbitx-chat-history-v2:',MAP_KEY='orbitx-chat-conversation-map-v1',DELETED_KEY='orbitx-chat-deleted-conversations-v1',MAX=120,MAX_TEXT=12000;
 const validUUID=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
 const clean=(role,content)=>({role,content:String(content||'').trim().slice(0,MAX_TEXT)});
 const normalizeHistory=items=>(Array.isArray(items)?items:[]).map(item=>{
  const role=item?.role||(item?.r==='me'?'user':item?.r==='bot'?'assistant':'');
  return clean(role,item?.content??item?.t??'');
 }).filter(item=>['user','assistant'].includes(item.role)&&item.content).slice(-MAX);
 const readJSON=(key,fallback)=>{try{const value=JSON.parse(localStorage.getItem(key)||'null');return value&&typeof value==='object'?value:fallback;}catch(_){return fallback;}};
 const writeJSON=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true;}catch(_){return false;}};
 const readDeleted=()=>{const value=readJSON(DELETED_KEY,[]);return new Set(Array.isArray(value)?value.map(String):[]);};
 const writeDeleted=values=>writeJSON(DELETED_KEY,[...values].slice(-500));
 let deletedIds=readDeleted();
 const loadedMap=readJSON(MAP_KEY,{});
 let conversationMap=loadedMap&&!Array.isArray(loadedMap)?loadedMap:{};
 const makeUUID=()=>{
  try{if(typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function')return crypto.randomUUID();}catch(_){}
  const bytes=new Uint8Array(16);
  try{crypto.getRandomValues(bytes);}catch(_){for(let i=0;i<16;i++)bytes[i]=Math.floor(Math.random()*256);}
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const hex=[...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');
  return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
 };
 const resolveConversationId=(appId,map,deleted,createUUID,allowDeleted=false)=>{
  const key=String(appId||'').trim()||'initial-chat';
  const mapped=map[key];
  let id=validUUID(mapped)?mapped:(validUUID(key)?key:'');
  let changed=false;
  if(!id){id=createUUID();map[key]=id;changed=true;}
  if(!allowDeleted&&deleted.has(id)){id=createUUID();map[key]=id;changed=true;}
  return {key,id,changed};
 };
 const uuidFor=(appId,allowDeleted=false)=>{
  const resolved=resolveConversationId(appId,conversationMap,deletedIds,makeUUID,allowDeleted);
  const keys=Object.keys(conversationMap);
  if(keys.length>300)for(const old of keys.slice(0,keys.length-300))delete conversationMap[old];
  if(resolved.changed||keys.length>300)writeJSON(MAP_KEY,conversationMap);
  return resolved.id;
 };
 let appChatId=String(window.__orbitxCurrentChatId||'initial-chat');
 let conversationId=uuidFor(appChatId);
 let memory=normalizeHistory(readJSON(PREFIX+conversationId,[]));
 const save=()=>writeJSON(PREFIX+conversationId,memory.slice(-MAX));
 const remember=(role,content)=>{
  const item=clean(role,content);
  if(!item.content||!['user','assistant'].includes(role))return null;
  const last=memory[memory.length-1];
  if(last&&last.role===item.role&&last.content===item.content)return last;
  memory.push(item);
  if(memory.length>MAX)memory=memory.slice(-MAX);
  save();
  return item;
 };
 const stop=new Set('the and for with that this from have what when where which who you your are was were been can could would should please tell me about into onto then than also just like want need did do does how why it is a an to of in on at as be or we i من و به از که را با برای این آن اون یک تا در هم چه چی چطور چرا گفتی گفتم قبلا قبلی درباره میشه میخواهم میخوام'.split(' '));
 const terms=value=>(String(value||'').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)||[]).filter(word=>!stop.has(word));
 const historyFor=query=>{
  const end=memory.length&&memory[memory.length-1].role==='user'&&memory[memory.length-1].content===String(query||'').trim().slice(0,MAX_TEXT)?memory.length-1:memory.length;
  const start=Math.max(0,end-8),recent=memory.slice(start,end).map((item,index)=>({item,index:start+index})),queryTerms=new Set(terms(query));
  const older=memory.slice(0,start).map((item,index)=>{
   let score=0;for(const word of new Set(terms(item.content)))if(queryTerms.has(word))score++;
   return{item,index,score};
  }).filter(item=>item.score>0).sort((a,b)=>b.score-a.score||b.index-a.index).slice(0,2);
  const seen=new Set();
  return[...older,...recent].sort((a,b)=>a.index-b.index).filter(entry=>{
   const key=entry.item.role+'|'+entry.item.content;
   if(seen.has(key))return false;
   seen.add(key);return true;
  }).slice(-10).map(entry=>entry.item);
 };
 const nativeFetch=window.fetch.bind(window);
 const identityAppId=appChatId,identityConversationId=conversationId;
 const identityReady=(async()=>{
  for(let attempt=0;attempt<2;attempt++){
   try{
    const response=await nativeFetch('/api/memory/bootstrap',{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({history:[],conversationId:identityConversationId}),
     credentials:'same-origin',cache:'no-store'
    });
    // The signed identity cookie is set before database bootstrap is attempted.
    if(response.ok){
     const payload=await response.json().catch(()=>({}));
     if(payload.conversationReplaced&&validUUID(payload.conversationId)){
      deletedIds.add(identityConversationId);writeDeleted(deletedIds);
      conversationMap[identityAppId]=payload.conversationId;writeJSON(MAP_KEY,conversationMap);
      if(appChatId===identityAppId&&conversationId===identityConversationId){
       conversationId=payload.conversationId;memory=[];
       try{localStorage.removeItem(PREFIX+identityConversationId);}catch(_){}
       save();
      }
     }
     return payload.enabled!==false;
    }
    if(response.status>=400)return true;
   }catch(error){
    if(attempt===1)console.warn('[ORBIT X] persistent identity handshake unavailable:',String(error?.name||'Error'));
   }
   if(attempt===0)await new Promise(resolve=>setTimeout(resolve,180));
  }
  return false;
 })();
 const nodeRecords=new WeakMap(),pendingTimers=new Map();
 const recordMessage=element=>{
  if(!element||element.nodeType!==1||!element.isConnected||window.__oxRestoring||
     element.dataset.orbitMemoryRestored==='1'||element.dataset.bt||
     element.classList.contains('obot-dots'))return;
  const role=element.classList.contains('me')?'user':element.classList.contains('bot')?'assistant':'';
  if(!role)return;
  const imageId=String(element.dataset.oxImg||'');
  const imageSource=String(element.dataset.src??element.textContent??'').trim();
  const content=imageId.length>=6&&imageId.length<=32&&/^[a-z0-9]+$/.test(imageId)
   ?imageSource.replace(/\\s*⟦oximg:[a-z0-9]{6,32}⟧/g,'')+' ⟦oximg:'+imageId+'⟧'
   :String(element.dataset.orbitRaw||element.textContent||'').trim();
  if(!content)return;
  const record=nodeRecords.get(element);
  if(record&&record.conversationId===conversationId&&memory.includes(record.item)){
   if(record.item.content!==content){record.item.content=content;save();}
   return;
  }
  const item=remember(role,content);
  if(item)nodeRecords.set(element,{conversationId,item});
 };
 const scheduleMessage=element=>{
  if(!element||element.nodeType!==1||element.dataset.orbitMemoryRestored==='1'||element.dataset.bt||element.classList.contains('obot-dots'))return;
  const previous=pendingTimers.get(element);if(previous)clearTimeout(previous);
  const owner=conversationId;
  const timer=setTimeout(()=>{
   pendingTimers.delete(element);
   if(owner===conversationId)recordMessage(element);
  },220);
  pendingTimers.set(element,timer);
 };
 const cancelPending=()=>{for(const timer of pendingTimers.values())clearTimeout(timer);pendingTimers.clear();};
 const snapshotAndSave=()=>{
  cancelPending();
  log.querySelectorAll('.obot-msg.me,.obot-msg.bot').forEach(recordMessage);
  save();
 };
 const observer=new MutationObserver(records=>records.forEach(record=>{
  const target=record.target;let message=null;
  if(target&&target.nodeType===1)message=target.matches?.('.obot-msg.me,.obot-msg.bot')?target:target.closest?.('.obot-msg.me,.obot-msg.bot');
  else if(target&&target.nodeType===3)message=target.parentElement?.closest?.('.obot-msg.me,.obot-msg.bot')||null;
  if(message)scheduleMessage(message);
  record.addedNodes?.forEach(node=>{
   if(!node||node.nodeType!==1)return;
   if(node.matches?.('.obot-msg.me,.obot-msg.bot'))scheduleMessage(node);
   else node.querySelectorAll?.('.obot-msg.me,.obot-msg.bot').forEach(scheduleMessage);
  });
 }));
 observer.observe(log,{childList:true,subtree:true,characterData:true});
 window.addEventListener('orbitx:conversation-switching',snapshotAndSave,{capture:true});
 let restoreSequence=0;
 const loadServerConversations=async()=>{
  await identityReady;
  try{
   const response=await nativeFetch('/api/memory/conversations',{credentials:'same-origin',cache:'no-store'});
   if(!response.ok)return;
   const payload=await response.json();
   const conversations=(Array.isArray(payload?.conversations)?payload.conversations:[]).filter(item=>!deletedIds.has(String(item?.id||'')));
   window.dispatchEvent(new CustomEvent('orbitx:server-conversations-loaded',{detail:{conversations}}));
  }catch(error){console.warn('[ORBIT X] server conversation list could not be loaded:',String(error?.name||'Error'));}
 };
 const restoreConversation=async(appId,history)=>{
  cancelPending();
  appChatId=String(appId||window.__orbitxCurrentChatId||'initial-chat');
  const previousConversationId=uuidFor(appChatId,true);
  const wasDeleted=deletedIds.has(previousConversationId);
  conversationId=wasDeleted?uuidFor(appChatId):previousConversationId;
  if(wasDeleted){memory=[];try{localStorage.removeItem(PREFIX+previousConversationId);}catch(_){}}
  else memory=Array.isArray(history)?normalizeHistory(history):normalizeHistory(readJSON(PREFIX+conversationId,[]));
  save();
  document.dispatchEvent(new CustomEvent('orbitx:chat-history-restored',{detail:{conversationId,appChatId}}));
  const requestedId=conversationId,sequence=++restoreSequence;
  try{
   await identityReady;
   if(sequence!==restoreSequence||requestedId!==conversationId)return;
   const response=await nativeFetch('/api/memory/conversation?conversationId='+encodeURIComponent(requestedId),{credentials:'same-origin',cache:'no-store'});
   if(!response.ok||sequence!==restoreSequence||requestedId!==conversationId)return;
   const payload=await response.json();
   if(payload?.deleted){
    deletedIds.add(requestedId);writeDeleted(deletedIds);
    const replacementId=makeUUID();conversationMap[appChatId]=replacementId;writeJSON(MAP_KEY,conversationMap);
    conversationId=replacementId;memory=[];
    try{localStorage.removeItem(PREFIX+requestedId);}catch(_){}
    save();
    document.dispatchEvent(new CustomEvent('orbitx:chat-history-restored',{detail:{conversationId,appChatId,deleted:true}}));
    return;
   }
   const messages=Array.isArray(payload?.messages)?payload.messages:[];
   if(!messages.length)return;
   memory=normalizeHistory(messages);
   save();
   window.dispatchEvent(new CustomEvent('orbitx:server-conversation-restored',{detail:{id:appChatId,messages}}));
  }catch(error){console.warn('[ORBIT X] server conversation could not be restored:',String(error?.name||'Error'));}
 };
 window.addEventListener('orbitx:conversation-change',event=>{
  const detail=event?.detail||{};
  void restoreConversation(detail.id||window.__orbitxCurrentChatId,detail.history);
 });
 const readJSONStringField=(source,name)=>{
  const token=JSON.stringify(name);let at=source.indexOf(token);
  while(at>=0){
   let pos=at+token.length;
   while(pos<source.length&&/\s/.test(source[pos]))pos++;
   if(source[pos++]!==':'){at=source.indexOf(token,at+token.length);continue;}
   while(pos<source.length&&/\s/.test(source[pos]))pos++;
   if(source[pos]!=='"'){at=source.indexOf(token,at+token.length);continue;}
   const start=pos++;let escaped=false;
   for(;pos<source.length;pos++){
    const ch=source[pos];
    if(escaped){escaped=false;continue;}
    if(ch==='\\'){escaped=true;continue;}
    if(ch==='"')break;
   }
   if(pos>=source.length)return null;
   try{return JSON.parse(source.slice(start,pos+1));}catch(_){return null;}
  }
  return null;
 };
 const appendJSONFields=(source,fields)=>{
  const body=String(source||'').trim();
  if(!body.startsWith('{')||!body.endsWith('}'))return source;
  const inner=body.slice(1,-1).trim();
  const extra=Object.entries(fields).map(([key,value])=>JSON.stringify(key)+':'+JSON.stringify(value)).join(',');
  return '{'+inner+(inner?',':'')+extra+'}';
 };
 window.fetch=async function(input,init){
  const url=typeof input==='string'?input:(input&&input.url)||'';
  const pathname=url.split('?')[0].split('#')[0];
  const method=String(init&&init.method||'GET').toUpperCase();
  if(pathname==='/api/images/cloudflare'&&method==='POST'&&init&&typeof init.body==='string'){
   let payload;
   try{payload=JSON.parse(init.body);}catch(_){return nativeFetch(input,init);}
   restoreSequence++;
   await identityReady;
   remember('user',payload.prompt);
   payload.conversationId=conversationId;
   payload.language=document.documentElement.lang==='en'?'en':'fa';
   return nativeFetch(input,Object.assign({},init,{body:JSON.stringify(payload),credentials:'same-origin'}));
  }
  if((pathname==='/api/chat'||pathname==='/api/chat/cloudflare'||pathname==='/api/chat/gapgpt'||pathname==='/api/chat/gemini')&&method==='POST'&&init&&typeof init.body==='string'){
   const message=readJSONStringField(init.body,'message');
   if(typeof message!=='string')return nativeFetch(input,init);
   restoreSequence++;
   await identityReady;
   const requestConversationId=conversationId;
   const requestAppId=appChatId;
   remember('user',message);
   const body=appendJSONFields(init.body,{
    history:historyFor(message),
    conversationId:requestConversationId
   });
   const response=await nativeFetch(input,Object.assign({},init,{body,credentials:'same-origin'}));
   const reboundId=response.headers?.get?.('X-ORBITX-Conversation-ID')||'';
   if(validUUID(reboundId)){
    deletedIds.add(requestConversationId);writeDeleted(deletedIds);
    conversationMap[requestAppId]=reboundId;writeJSON(MAP_KEY,conversationMap);
    if(appChatId===requestAppId&&conversationId===requestConversationId){conversationId=reboundId;save();}
   }
   return response;
  }
  return nativeFetch(input,init);
 };
 const deleteConversation=async (appId,chat)=>{
  const target=uuidFor(appId,true),next=new Set(deletedIds);next.add(target);deletedIds=next;writeDeleted(deletedIds);
  try{
   await identityReady;
   const response=await nativeFetch('/api/memory/conversation/'+encodeURIComponent(target),{method:'DELETE',credentials:'same-origin',cache:'no-store'});
   if(!response.ok)throw new Error('Conversation deletion request failed: '+response.status);
   const payload=await response.json().catch(()=>({}));
   if(chat&&payload.conversation){
    if(!chat.title&&payload.conversation.title)chat.title=String(payload.conversation.title);
    if(Array.isArray(payload.conversation.messages)&&payload.conversation.messages.length)chat.msgs=payload.conversation.messages.map(item=>({r:item.role==='user'?'me':'bot',t:String(item.content||'')})).filter(item=>item.t);
   }
   if(String(appId)===appChatId){restoreSequence++;cancelPending();memory=[];try{localStorage.removeItem(PREFIX+target);}catch(_){}}
   return true;
  }catch(error){deletedIds.delete(target);writeDeleted(deletedIds);console.warn('[ORBIT X] persistent conversation deletion failed:',String(error?.name||'Error'));return false;}
 };
 const restoreDeletedConversation=async(appId,chat)=>{
  const target=uuidFor(appId,true),history=normalizeHistory((Array.isArray(chat?.msgs)?chat.msgs:[]).map(item=>({role:item?.r==='me'?'user':'assistant',content:item?.t||''})));
  if(!history.length)return false;
  try{
   await identityReady;
   const response=await nativeFetch('/api/memory/conversation/'+encodeURIComponent(target)+'/restore',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({title:String(chat?.title||''),messages:history})});
   if(!response.ok)throw new Error('Conversation restore request failed: '+response.status);
   deletedIds.delete(target);writeDeleted(deletedIds);
   if(String(appId)===appChatId){memory=history;save();}
   return true;
  }catch(error){console.warn('[ORBIT X] persistent conversation undo failed:',String(error?.name||'Error'));return false;}
 };
 const clear=async()=>{
  const ok=await deleteConversation(appChatId);if(!ok)return false;
  log.querySelectorAll('.obot-msg').forEach(element=>element.remove());
  return true;
 };
 window.addEventListener('pagehide',snapshotAndSave,{capture:true});
 window.addEventListener('beforeunload',snapshotAndSave,{capture:true});
 window.addEventListener('pageshow',()=>window.ORBITXMessageRenderer?.refresh?.(),{passive:true});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)snapshotAndSave();
  else window.ORBITXMessageRenderer?.refresh?.();
 });
 window.ORBITAI_CHAT_MEMORY={ready:identityReady,conversationId:()=>conversationId,count:()=>memory.length,remember:(role,content)=>remember(role,content),recent:()=>memory.slice(-MAX).map(item=>({...item})),deleteConversation,restoreDeletedConversation,clear};
 void (async()=>{
  await identityReady;
  await loadServerConversations();
  await restoreConversation(appChatId,memory);
 })();
})();