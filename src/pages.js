import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { rateLimit } from 'express-rate-limit';

const pageLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // Page assembly may read many files on a cold request. Bound page generation
  // per visitor while keeping API, WebSocket, and static assets independent.
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'تعداد درخواست‌های صفحه در این بازه زیاد است؛ کمی بعد دوباره تلاش کنید.', code: 'PAGE_RATE_LIMITED' }
});

// Serves the assembled ORBIT X pages (/ORBIT_X_v*.html). Each page is built from the text parts in
// client/parts/<version>/ plus small server-side patches, then cached in memory.
// Moved verbatim from server.js; route registration order is unchanged.
export function mountOrbitPages(app, { __dirname }) {
let orbitClientHtml = null;
app.get('/ORBIT_X_v1325_bot_gemini_motion.html', pageLimiter, async (_req, res, next) => {
  try {
    if (orbitClientHtml === null) {
      const partNames = Array.from({ length: 6 }, (_, index) => `part-${String(index + 1).padStart(2, '0')}.txt`);
      const file = (await Promise.all(partNames.map(name => readFile(path.join(__dirname, 'client', 'parts', 'v1346', name), 'utf8')))).join('');
      const disabledConfig = "let ORBIT_REMOTE_CONFIG={endpoint:'',model:'',enabled:false};";
      const activeConfig = "let ORBIT_REMOTE_CONFIG={endpoint:'/api/chat',model:'',enabled:true};";
      if (countOccurrences(file, disabledConfig) !== 1) {
        throw new Error('ORBIT X remote bridge config marker was not found exactly once.');
      }
      const activeHtml = file.replace(disabledConfig, activeConfig);
      const closingHead = '</head>';
      if (countOccurrences(activeHtml, closingHead) !== 1) throw new Error('ORBIT X document head marker was not found exactly once.');
      const rendererAssets = '<link rel="stylesheet" href="/vendor/katex/katex.min.css">' +
        '<link rel="stylesheet" href="/orbitx-message-renderer.css">' +
        '<script defer src="/vendor/markdown-it/markdown-it.umd.min.js"></script>' +
        '<script defer src="/vendor/katex/katex.min.js"></script>' +
        '<script defer src="/orbitx-message-renderer.js"></script>';
      const htmlWithRenderer = activeHtml.replace(closingHead, rendererAssets + closingHead);
      const closingBody = '</body>';
      if (countOccurrences(activeHtml, closingBody) !== 1) {
        throw new Error('ORBIT X chat memory injection point was not found exactly once.');
      }
      orbitClientHtml = htmlWithRenderer.replace(closingBody, "<script id=\"orbitx-chat-memory-bridge\">\n(()=>{\n 'use strict';\n const KEY='orbitx-chat-history-v1',MAX=120,MAX_TEXT=2400;\n const panel=document.getElementById('botPanel');\n const log=panel&&panel.querySelector('.obot-log');\n if(!log)return;\n const clean=(role,content)=>({role,content:String(content||'').trim().slice(0,MAX_TEXT)});\n const load=()=>{\n  try{\n   const data=JSON.parse(localStorage.getItem(KEY)||'[]');\n   return Array.isArray(data)?data.filter(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string').slice(-MAX).map(x=>clean(x.role,x.content)).filter(x=>x.content):[];\n  }catch(_){return [];}\n };\n let memory=load();\n const conversationKey='orbitx-chat-conversation-v2';\n let conversationId='';\n try{conversationId=localStorage.getItem(conversationKey)||'';if(!/^[0-9a-f-]{36}$/i.test(conversationId)){conversationId=crypto.randomUUID();localStorage.setItem(conversationKey,conversationId);}}catch(_){conversationId='';}\n window.fetch('/api/memory/bootstrap',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({history:memory.slice(-MAX),conversationId}),credentials:'same-origin'}).catch(()=>{});\n const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(memory.slice(-MAX)));}catch(_){}};\n const remember=(role,content)=>{\n  const item=clean(role,content);\n  if(!item.content||!['user','assistant'].includes(role))return;\n  const last=memory[memory.length-1];\n  if(last&&last.role===item.role&&last.content===item.content)return;\n  memory.push(item);\n  if(memory.length>MAX)memory=memory.slice(-MAX);\n  save();\n };\n const stop=new Set('the and for with that this from have what when where which who you your are was were been can could would should please tell me about into onto then than also just like want need did do does how why it is a an to of in on at as be or we i من و به از که را با برای این آن اون یک تا در هم چه چی چطور چرا گفتی گفتم قبلا قبلی درباره میشه میخواهم میخوام'.split(' '));\n const terms=value=>(String(value||'').toLowerCase().match(/[\\p{L}\\p{N}]{2,}/gu)||[]).filter(x=>!stop.has(x));\n const historyFor=query=>{\n  const end=(memory.length&&memory[memory.length-1].role==='user'&&memory[memory.length-1].content===String(query||'').trim().slice(0,MAX_TEXT))?memory.length-1:memory.length;\n  const recentStart=Math.max(0,end-8);\n  const recent=memory.slice(recentStart,end).map((item,i)=>({item,index:recentStart+i}));\n  const q=new Set(terms(query));\n  const older=memory.slice(0,recentStart).map((item,index)=>{\n   const words=new Set(terms(item.content));let score=0;\n   for(const word of words)if(q.has(word))score++;\n   return {item,index,score};\n  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.index-a.index).slice(0,2);\n  const chosen=[...older,...recent].sort((a,b)=>a.index-b.index);\n  const seen=new Set();\n  return chosen.filter(x=>{\n   const k=x.item.role+'|'+x.item.content;\n   if(seen.has(k))return false;\n   seen.add(k);return true;\n  }).slice(-10).map(x=>x.item);\n };\n // Restore a readable recent transcript after refresh; older messages remain available as context.\n memory.slice(-20).forEach(item=>{\n  const node=document.createElement('div');\n  node.className='obot-msg '+(item.role==='user'?'me':'bot');\n  node.dataset.orbitRaw=item.content;node.textContent=item.content;\n  node.dataset.orbitMemoryRestored='1';\n  log.appendChild(node);\n });\n if(memory.length)log.scrollTop=log.scrollHeight;\n const collect=node=>{\n  if(!node||node.nodeType!==1)return;\n  const candidates=[];\n  if(node.matches&&node.matches('.obot-msg.me,.obot-msg.bot'))candidates.push(node);\n  if(node.querySelectorAll)node.querySelectorAll('.obot-msg.me,.obot-msg.bot').forEach(x=>candidates.push(x));\n  candidates.forEach(el=>{\n   if(el.classList.contains('obot-dots')||el.dataset.orbitMemoryRestored==='1')return;\n   const role=el.classList.contains('me')?'user':(el.classList.contains('bot')?'assistant':'');\n   if(role)remember(role,el.dataset.orbitRaw||el.textContent||'');\n  });\n };\n const observer=new MutationObserver(records=>records.forEach(record=>{\n  record.addedNodes&&record.addedNodes.forEach(collect);\n  if(record.type==='characterData'&&record.target.parentElement)collect(record.target.parentElement.closest('.obot-msg'));\n }));\n observer.observe(log,{childList:true,subtree:true,characterData:true});\n const nativeFetch=window.fetch.bind(window);\n window.fetch=async function(input,init){\n  const url=typeof input==='string'?input:(input&&input.url)||'';\n  const method=String(init&&init.method||'GET').toUpperCase();\n  if(url.includes('/api/chat')&&method==='POST'&&init&&typeof init.body==='string'){\n   let payload;\n   try{payload=JSON.parse(init.body);}catch(_){return nativeFetch(input,init);}\n   remember('user',payload.message);\n   payload.history=historyFor(payload.message);\n   if(conversationId)payload.conversationId=conversationId;\n   const next=Object.assign({},init,{body:JSON.stringify(payload)});\n   const response=await nativeFetch(input,next);\n   if(response.ok){\n    try{\n     const data=await response.clone().json();\n     if(typeof data.reply==='string'&&data.reply.trim())remember('assistant',data.reply);\n    }catch(_){}\n   }\n   return response;\n  }\n  return nativeFetch(input,init);\n };\n window.ORBITAI_CHAT_MEMORY={\n  count:()=>memory.length,\n  clear:()=>{\n   memory=[];\n   try{localStorage.removeItem(KEY);}catch(_){}\n   try{nativeFetch('/api/memory',{method:'DELETE',credentials:'same-origin'}).catch(()=>{});}catch(_){}\n   log.querySelectorAll('.obot-msg').forEach(x=>x.remove());\n   return true;\n  },\n  recent:()=>memory.slice(-20).map(x=>({...x}))\n };\n})();\n</script>" + closingBody);
    }
    res.set('Cache-Control', 'no-store');
    res.type('html').send(orbitClientHtml);
  } catch (error) {
    next(error);
  }
});


let orbitV1357Html = null;
app.get('/ORBIT_X_v1357.html', pageLimiter, async (_req, res, next) => {
  try {
    if (orbitV1357Html === null) {
      const file = hardenLegacyV1357Html(await readFile(path.join(__dirname, 'public', 'ORBIT_X_v1357.html'), 'utf8'));
      const disabledConfig = "let ORBIT_REMOTE_CONFIG={endpoint:'',model:'',enabled:false};";
      const activeConfig = "let ORBIT_REMOTE_CONFIG={endpoint:'/api/chat',model:'',enabled:true};";
      if (countOccurrences(file, disabledConfig) !== 1) throw new Error('ORBIT X v1357 remote config marker was not found exactly once.');
      const activeHtml = file.replace(disabledConfig, activeConfig);
      const rendererAssets =
        '<link rel="stylesheet" href="/vendor/katex/katex.min.css">' +
        '<link rel="stylesheet" href="/orbitx-message-renderer.css">' +
        '<script defer src="/vendor/markdown-it/markdown-it.umd.min.js"></script>' +
        '<script defer src="/vendor/katex/katex.min.js"></script>' +
        '<script defer src="/orbitx-message-renderer.js"></script>';
      if (countOccurrences(activeHtml, '</head>') !== 1 || countOccurrences(activeHtml, '</body>') !== 1) throw new Error('ORBIT X v1357 HTML injection markers are missing or duplicated.');
      const withRenderer = activeHtml.replace('</head>', rendererAssets + '</head>');
      const memoryBridge = "<script id=\"orbitx-v1357-memory-bridge\">\n(()=>{'use strict';\n const panel=document.getElementById('botPanel'),log=panel&&panel.querySelector('.obot-log');\n if(!log||window.ORBITAI_CHAT_MEMORY)return;\n const KEY='orbitx-chat-history-v1',CK='orbitx-chat-conversation-v2',MAX=120,MAX_TEXT=2400;\n const clean=(role,content)=>({role,content:String(content||'').trim().slice(0,MAX_TEXT)});\n const load=()=>{try{const a=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(a)?a.filter(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string').slice(-MAX).map(x=>clean(x.role,x.content)).filter(x=>x.content):[];}catch(_){return[];}};\n let memory=load(),conversationId='';\n try{conversationId=localStorage.getItem(CK)||'';if(!/^[0-9a-f-]{36}$/i.test(conversationId)){conversationId=crypto.randomUUID();localStorage.setItem(CK,conversationId);}}catch(_){}\n const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(memory.slice(-MAX)));}catch(_){}};\n const remember=(role,content)=>{const item=clean(role,content);if(!item.content||!['user','assistant'].includes(role))return;const last=memory[memory.length-1];if(last&&last.role===item.role&&last.content===item.content)return;memory.push(item);if(memory.length>MAX)memory=memory.slice(-MAX);save();};\n const stop=new Set('the and for with that this from have what when where which who you your are was were been can could would should please tell me about into onto then than also just like want need did do does how why it is a an to of in on at as be or we i من و به از که را با برای این آن اون یک تا در هم چه چی چطور چرا گفتی گفتم قبلا قبلی درباره میشه میخواهم میخوام'.split(' '));\n const terms=v=>{const s=String(v||'').toLowerCase(),words=(s.match(/[\\p{L}\\p{N}]{2,}/gu)||[]).filter(x=>!stop.has(x)),emoji=(s.match(/[\\p{Extended_Pictographic}](?:\\uFE0F|\\u200D[\\p{Extended_Pictographic}]|[\\u{1F3FB}-\\u{1F3FF}])*/gu)||[]);return words.concat(emoji);};\n const historyFor=query=>{const end=memory.length&&memory[memory.length-1].role==='user'&&memory[memory.length-1].content===String(query||'').trim().slice(0,MAX_TEXT)?memory.length-1:memory.length,start=Math.max(0,end-8),recent=memory.slice(start,end).map((item,i)=>({item,index:start+i})),q=new Set(terms(query)),older=memory.slice(0,start).map((item,index)=>{let score=0;for(const w of new Set(terms(item.content)))if(q.has(w))score++;return{item,index,score};}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.index-a.index).slice(0,2),seen=new Set();return[...older,...recent].sort((a,b)=>a.index-b.index).filter(x=>{const k=x.item.role+'|'+x.item.content;if(seen.has(k))return false;seen.add(k);return true;}).slice(-10).map(x=>x.item);};\n const nativeFetch=window.fetch.bind(window);\n const observer=new MutationObserver(records=>records.forEach(record=>record.addedNodes&&record.addedNodes.forEach(node=>{if(!node||node.nodeType!==1)return;const nodes=[];if(node.matches&&node.matches('.obot-msg.me,.obot-msg.bot'))nodes.push(node);if(node.querySelectorAll)node.querySelectorAll('.obot-msg.me,.obot-msg.bot').forEach(x=>nodes.push(x));nodes.forEach(el=>{if(el.dataset.orbitMemoryRestored==='1'||el.classList.contains('obot-dots'))return;const role=el.classList.contains('me')?'user':el.classList.contains('bot')?'assistant':'';if(role)remember(role,el.dataset.orbitRaw||el.textContent||'');});})));\n observer.observe(log,{childList:true,subtree:true});\n memory.slice(-20).forEach(item=>{const node=document.createElement('div');node.className='obot-msg '+(item.role==='user'?'me':'bot');node.dataset.orbitRaw=item.content;node.dataset.orbitMemoryRestored='1';node.textContent=item.content;log.appendChild(node);});\n if(memory.length)log.scrollTop=log.scrollHeight;\n window.fetch=async function(input,init){const url=typeof input==='string'?input:(input&&input.url)||'',method=String(init&&init.method||'GET').toUpperCase();if(url.includes('/api/chat')&&method==='POST'&&init&&typeof init.body==='string'){let payload;try{payload=JSON.parse(init.body);}catch(_){return nativeFetch(input,init);}remember('user',payload.message);payload.history=historyFor(payload.message);if(conversationId)payload.conversationId=conversationId;const response=await nativeFetch(input,Object.assign({},init,{body:JSON.stringify(payload),credentials:'same-origin'}));if(response.ok){try{const data=await response.clone().json();if(typeof data.reply==='string')remember('assistant',data.reply);}catch(_){}}return response;}return nativeFetch(input,init);};\n nativeFetch('/api/memory/bootstrap',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({history:memory.slice(-MAX),conversationId}),credentials:'same-origin'}).catch(()=>{});\n window.ORBITAI_CHAT_MEMORY={count:()=>memory.length,recent:()=>memory.slice(-20).map(x=>({...x})),clear:()=>{memory=[];try{localStorage.removeItem(KEY);}catch(_){}nativeFetch('/api/memory',{method:'DELETE',credentials:'same-origin'}).catch(()=>{});log.querySelectorAll('.obot-msg').forEach(x=>x.remove());return true;}};\n})();\n</script>";
      orbitV1357Html = withRenderer.replace('</body>', memoryBridge + '</body>');
    }
    res.set('Cache-Control', 'no-store');
    res.type('html').send(orbitV1357Html);
  } catch (error) {
    next(error);
  }
});


let orbitV1358Html = null;
app.get('/ORBIT_X_v1358.html', pageLimiter, async (_req, res, next) => {
  try {
    if (orbitV1358Html === null) {
      const file = hardenLegacyV1357Html(await readFile(path.join(__dirname, 'public', 'ORBIT_X_v1357.html'), 'utf8'));
      const disabledConfig = "let ORBIT_REMOTE_CONFIG={endpoint:'',model:'',enabled:false};";
      const activeConfig = "let ORBIT_REMOTE_CONFIG={endpoint:'/api/chat',model:'',enabled:true};";
      if (countOccurrences(file, disabledConfig) !== 1) throw new Error('ORBIT X v1357 remote config marker was not found exactly once.');
      const activeHtml = file.replace(disabledConfig, activeConfig);
      const rendererAssets =
        '<link rel="stylesheet" href="/vendor/katex/katex.min.css">' +
        '<link rel="stylesheet" href="/orbitx-message-renderer.css">' +
        '<script defer src="/vendor/markdown-it/markdown-it.umd.min.js"></script>' +
        '<script defer src="/vendor/katex/katex.min.js"></script>' +
        '<script defer src="/orbitx-message-renderer.js"></script>';
      if (countOccurrences(activeHtml, '</head>') !== 1 || countOccurrences(activeHtml, '</body>') !== 1) throw new Error('ORBIT X v1357 HTML injection markers are missing or duplicated.');
      const withRenderer = activeHtml.replace('</head>', rendererAssets + '</head>');
      const memoryBridge = "<script id=\"orbitx-v1358-memory-bridge\">\n(()=>{'use strict';\n const panel=document.getElementById('botPanel'),log=panel&&panel.querySelector('.obot-log');\n if(!log||window.ORBITAI_CHAT_MEMORY)return;\n const KEY='orbitx-chat-history-v1',CK='orbitx-chat-conversation-v2',MAX=120,MAX_TEXT=2400;\n const clean=(role,content)=>({role,content:String(content||'').trim().slice(0,MAX_TEXT)});\n const load=()=>{try{const a=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(a)?a.filter(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string').slice(-MAX).map(x=>clean(x.role,x.content)).filter(x=>x.content):[];}catch(_){return[];}};\n let memory=load(),conversationId='';\n try{conversationId=localStorage.getItem(CK)||'';if(!/^[0-9a-f-]{36}$/i.test(conversationId)){conversationId=crypto.randomUUID();localStorage.setItem(CK,conversationId);}}catch(_){}\n const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(memory.slice(-MAX)));}catch(_){}};\n const remember=(role,content)=>{const item=clean(role,content);if(!item.content||!['user','assistant'].includes(role))return;const last=memory[memory.length-1];if(last&&last.role===item.role&&last.content===item.content)return;memory.push(item);if(memory.length>MAX)memory=memory.slice(-MAX);save();};\n const stop=new Set('the and for with that this from have what when where which who you your are was were been can could would should please tell me about into onto then than also just like want need did do does how why it is a an to of in on at as be or we i من و به از که را با برای این آن اون یک تا در هم چه چی چطور چرا گفتی گفتم قبلا قبلی درباره میشه میخواهم میخوام'.split(' '));\n const terms=v=>{const s=String(v||'').toLowerCase(),words=(s.match(/[\\p{L}\\p{N}]{2,}/gu)||[]).filter(x=>!stop.has(x)),emoji=(s.match(/[\\p{Extended_Pictographic}](?:\\uFE0F|\\u200D[\\p{Extended_Pictographic}]|[\\u{1F3FB}-\\u{1F3FF}])*/gu)||[]);return words.concat(emoji);};\n const historyFor=query=>{const end=memory.length&&memory[memory.length-1].role==='user'&&memory[memory.length-1].content===String(query||'').trim().slice(0,MAX_TEXT)?memory.length-1:memory.length,start=Math.max(0,end-8),recent=memory.slice(start,end).map((item,i)=>({item,index:start+i})),q=new Set(terms(query)),older=memory.slice(0,start).map((item,index)=>{let score=0;for(const w of new Set(terms(item.content)))if(q.has(w))score++;return{item,index,score};}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.index-a.index).slice(0,2),seen=new Set();return[...older,...recent].sort((a,b)=>a.index-b.index).filter(x=>{const k=x.item.role+'|'+x.item.content;if(seen.has(k))return false;seen.add(k);return true;}).slice(-10).map(x=>x.item);};\n const nativeFetch=window.fetch.bind(window);\n const observer=new MutationObserver(records=>records.forEach(record=>record.addedNodes&&record.addedNodes.forEach(node=>{if(!node||node.nodeType!==1)return;const nodes=[];if(node.matches&&node.matches('.obot-msg.me,.obot-msg.bot'))nodes.push(node);if(node.querySelectorAll)node.querySelectorAll('.obot-msg.me,.obot-msg.bot').forEach(x=>nodes.push(x));nodes.forEach(el=>{if(el.dataset.orbitMemoryRestored==='1'||el.classList.contains('obot-dots'))return;const role=el.classList.contains('me')?'user':el.classList.contains('bot')?'assistant':'';if(role)remember(role,el.dataset.orbitRaw||el.textContent||'');});})));\n observer.observe(log,{childList:true,subtree:true});\n memory.slice(-20).forEach(item=>{const node=document.createElement('div');node.className='obot-msg '+(item.role==='user'?'me':'bot');node.dataset.orbitRaw=item.content;node.dataset.orbitMemoryRestored='1';node.textContent=item.content;log.appendChild(node);});\n if(memory.length)log.scrollTop=log.scrollHeight;\n window.fetch=async function(input,init){const url=typeof input==='string'?input:(input&&input.url)||'',method=String(init&&init.method||'GET').toUpperCase();if(url.includes('/api/chat')&&method==='POST'&&init&&typeof init.body==='string'){let payload;try{payload=JSON.parse(init.body);}catch(_){return nativeFetch(input,init);}remember('user',payload.message);payload.history=historyFor(payload.message);if(conversationId)payload.conversationId=conversationId;const response=await nativeFetch(input,Object.assign({},init,{body:JSON.stringify(payload),credentials:'same-origin'}));if(response.ok){try{const data=await response.clone().json();if(typeof data.reply==='string')remember('assistant',data.reply);}catch(_){}}return response;}return nativeFetch(input,init);};\n nativeFetch('/api/memory/bootstrap',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({history:memory.slice(-MAX),conversationId}),credentials:'same-origin'}).catch(()=>{});\n window.ORBITAI_CHAT_MEMORY={count:()=>memory.length,recent:()=>memory.slice(-20).map(x=>({...x})),clear:()=>{memory=[];try{localStorage.removeItem(KEY);}catch(_){}nativeFetch('/api/memory',{method:'DELETE',credentials:'same-origin'}).catch(()=>{});log.querySelectorAll('.obot-msg').forEach(x=>x.remove());return true;}};\n})();\n</script>";
      orbitV1358Html = withRenderer.replace('</body>', memoryBridge + '<script defer src="/orbitx-visible-thinking-v1358.js"></script>' + '</body>');
    }
    res.set('Cache-Control', 'no-store');
    res.type('html').send(orbitV1358Html);
  } catch (error) {
    next(error);
  }
});



let orbitV1359Html = null;
app.get('/ORBIT_X_v1359.html', pageLimiter, async (_req, res, next) => {
  try {
    if (orbitV1359Html === null) {
      const partNames = Array.from({ length: 74 }, (_, index) => `part-${String(index + 1).padStart(3, '0')}.txt`);
      const originalFile = (await Promise.all(partNames.map(name => readFile(path.join(__dirname, 'client', 'parts', 'v1359', name), 'utf8')))).join('');
      const delayOld = "const delay=window.__orbitxMotion&&window.__orbitxMotion.reduced()?0:(900+Math.round(Math.random()*500));";
      const delayNew = "const delay=window.__orbitxMotion&&window.__orbitxMotion.reduced()?0:90;";
      const oldDelayCount = countOccurrences(originalFile, delayOld);
      const newDelayCount = countOccurrences(originalFile, delayNew);
      if (oldDelayCount === 1) { /* apply the optimized delay below */ }
      else if (oldDelayCount === 0 && newDelayCount === 1) { /* uploaded file already contains the optimized delay */ }
      else throw new Error('ORBIT X artificial delay marker was not found exactly once.');
      const file = oldDelayCount === 1 ? originalFile.replace(delayOld, delayNew) : originalFile;
      const disabledConfig = "let ORBIT_REMOTE_CONFIG={endpoint:'',model:'',enabled:false};";
      const activeConfig = "let ORBIT_REMOTE_CONFIG={endpoint:'/api/chat',model:'',enabled:true};";
      if (countOccurrences(file, disabledConfig) !== 1) throw new Error('ORBIT X v1357 remote config marker was not found exactly once.');
      const activeHtml = file.replace(disabledConfig, activeConfig);
      const rendererAssets =
        '<link rel="stylesheet" href="/vendor/katex/katex.min.css">' +
        '<link rel="stylesheet" href="/orbitx-message-renderer.css">' +
        '<script defer src="/vendor/markdown-it/markdown-it.umd.min.js"></script>' +
        '<script defer src="/vendor/katex/katex.min.js"></script>' +
        '<script defer src="/orbitx-message-renderer.js"></script>';
      if (countOccurrences(activeHtml, '</head>') !== 1 || countOccurrences(activeHtml, '</body>') !== 1) throw new Error('ORBIT X v1357 HTML injection markers are missing or duplicated.');
      const withRenderer = activeHtml.replace('</head>', rendererAssets + '</head>');
      const memoryBridge = "<script id=\"orbitx-v1359-memory-bridge\">\n(()=>{'use strict';\n const panel=document.getElementById('botPanel'),log=panel&&panel.querySelector('.obot-log');\n if(!log||window.ORBITAI_CHAT_MEMORY)return;\n const KEY='orbitx-chat-history-v1',CK='orbitx-chat-conversation-v2',MAX=120,MAX_TEXT=2400;\n const clean=(role,content)=>({role,content:String(content||'').trim().slice(0,MAX_TEXT)});\n const load=()=>{try{const a=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(a)?a.filter(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string').slice(-MAX).map(x=>clean(x.role,x.content)).filter(x=>x.content):[];}catch(_){return[];}};\n let memory=load(),conversationId='';\n try{conversationId=localStorage.getItem(CK)||'';if(!/^[0-9a-f-]{36}$/i.test(conversationId)){conversationId=crypto.randomUUID();localStorage.setItem(CK,conversationId);}}catch(_){}\n const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(memory.slice(-MAX)));}catch(_){}};\n const remember=(role,content)=>{const item=clean(role,content);if(!item.content||!['user','assistant'].includes(role))return;const last=memory[memory.length-1];if(last&&last.role===item.role&&last.content===item.content)return;memory.push(item);if(memory.length>MAX)memory=memory.slice(-MAX);save();};\n const stop=new Set('the and for with that this from have what when where which who you your are was were been can could would should please tell me about into onto then than also just like want need did do does how why it is a an to of in on at as be or we i من و به از که را با برای این آن اون یک تا در هم چه چی چطور چرا گفتی گفتم قبلا قبلی درباره میشه میخواهم میخوام'.split(' '));\n const terms=v=>{const s=String(v||'').toLowerCase(),words=(s.match(/[\\p{L}\\p{N}]{2,}/gu)||[]).filter(x=>!stop.has(x)),emoji=(s.match(/[\\p{Extended_Pictographic}](?:\\uFE0F|\\u200D[\\p{Extended_Pictographic}]|[\\u{1F3FB}-\\u{1F3FF}])*/gu)||[]);return words.concat(emoji);};\n const historyFor=query=>{const end=memory.length&&memory[memory.length-1].role==='user'&&memory[memory.length-1].content===String(query||'').trim().slice(0,MAX_TEXT)?memory.length-1:memory.length,start=Math.max(0,end-8),recent=memory.slice(start,end).map((item,i)=>({item,index:start+i})),q=new Set(terms(query)),older=memory.slice(0,start).map((item,index)=>{let score=0;for(const w of new Set(terms(item.content)))if(q.has(w))score++;return{item,index,score};}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.index-a.index).slice(0,2),seen=new Set();return[...older,...recent].sort((a,b)=>a.index-b.index).filter(x=>{const k=x.item.role+'|'+x.item.content;if(seen.has(k))return false;seen.add(k);return true;}).slice(-10).map(x=>x.item);};\n const nativeFetch=window.fetch.bind(window);\n const observer=new MutationObserver(records=>records.forEach(record=>record.addedNodes&&record.addedNodes.forEach(node=>{if(!node||node.nodeType!==1)return;const nodes=[];if(node.matches&&node.matches('.obot-msg.me,.obot-msg.bot'))nodes.push(node);if(node.querySelectorAll)node.querySelectorAll('.obot-msg.me,.obot-msg.bot').forEach(x=>nodes.push(x));nodes.forEach(el=>{if(el.dataset.orbitMemoryRestored==='1'||el.classList.contains('obot-dots'))return;const role=el.classList.contains('me')?'user':el.classList.contains('bot')?'assistant':'';if(role)remember(role,el.dataset.orbitRaw||el.textContent||'');});})));\n observer.observe(log,{childList:true,subtree:true});\n memory.slice(-20).forEach(item=>{const node=document.createElement('div');node.className='obot-msg '+(item.role==='user'?'me':'bot');node.dataset.orbitRaw=item.content;node.dataset.orbitMemoryRestored='1';node.textContent=item.content;log.appendChild(node);});\n if(memory.length)log.scrollTop=log.scrollHeight;\n window.fetch=async function(input,init){const url=typeof input==='string'?input:(input&&input.url)||'',method=String(init&&init.method||'GET').toUpperCase();if(url.includes('/api/chat')&&method==='POST'&&init&&typeof init.body==='string'){let payload;try{payload=JSON.parse(init.body);}catch(_){return nativeFetch(input,init);}remember('user',payload.message);payload.history=historyFor(payload.message);if(conversationId)payload.conversationId=conversationId;const response=await nativeFetch(input,Object.assign({},init,{body:JSON.stringify(payload),credentials:'same-origin'}));if(response.ok){try{const data=await response.clone().json();if(typeof data.reply==='string')remember('assistant',data.reply);}catch(_){}}return response;}return nativeFetch(input,init);};\n nativeFetch('/api/memory/bootstrap',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({history:memory.slice(-MAX),conversationId}),credentials:'same-origin'}).catch(()=>{});\n window.ORBITAI_CHAT_MEMORY={count:()=>memory.length,recent:()=>memory.slice(-20).map(x=>({...x})),clear:()=>{memory=[];try{localStorage.removeItem(KEY);}catch(_){}nativeFetch('/api/memory',{method:'DELETE',credentials:'same-origin'}).catch(()=>{});log.querySelectorAll('.obot-msg').forEach(x=>x.remove());return true;}};\n})();\n</script>";
      orbitV1359Html = withRenderer.replace('</body>', memoryBridge + '<script defer src="/orbitx-visible-thinking-v1359.js"></script>' + '</body>');
    }
    res.set('Cache-Control', 'no-store');
    res.type('html').send(orbitV1359Html);
  } catch (error) {
    next(error);
  }
});


function countOccurrences(source, needle) {
  if (typeof source !== 'string' || !needle) return 0;
  let count = 0, offset = 0, index;
  while ((index = source.indexOf(needle, offset)) !== -1) {
    count++;
    offset = index + needle.length;
  }
  return count;
}
// The v1357 HTML is a legacy, checked-in snapshot still used by three routes.
// Harden the exact legacy constructs as the HTML is read, and fail closed if
// the source drifts so a future snapshot cannot silently bypass these guards.
function hardenLegacyV1357Html(source) {
  let html = String(source ?? '');
  const replaceExactly = (oldValue, newValue, label) => {
    const count = countOccurrences(html, oldValue);
    if (count !== 1) throw new Error('Legacy v1357 hardening expected one ' + label + ' marker; found ' + count + '.');
    html = html.replace(oldValue, newValue);
  };

  const suffixStart = html.indexOf('const shorter=candidate.replace(');
  const suffixEnd = suffixStart < 0 ? -1 : html.indexOf(';', suffixStart);
  if (suffixStart < 0 || suffixEnd < 0) throw new Error('Legacy v1357 calculator suffix marker is missing.');
  const oldSuffix = html.slice(suffixStart, suffixEnd + 1);
  replaceExactly(oldSuffix, 'const shorter=stripTrailingCalculatorOperators(candidate);', 'calculator suffix');

  const previewState = 'let previewFrame=0,previewVersion=0;';
  const scannerHelpers = [
    "let previewFrame=0,previewVersion=0;",
    "function stripTrailingCalculatorOperators(value) {",
    "  const text = String(value ?? '');",
    "  let end = text.length;",
    "  while (end > 0) {",
    "    while (end > 0 && /\\s/.test(text[end - 1])) end--;",
    "    if (end >= 3 && text.slice(end - 3, end).toLowerCase() === 'mod') { end -= 3; continue; }",
    "    const last = text[end - 1];",
    "    if ('+-*/^%'.includes(last || '')) { end--; continue; }",
    "    break;",
    "  }",
    "  return text.slice(0, end).trim();",
    "}"
  ].join('\n');
  replaceExactly(previewState, scannerHelpers, 'bounded calculator helpers');

  const decoderStart = html.indexOf('function decode(value){');
  const decoderEnd = decoderStart < 0 ? -1 : html.indexOf('\nfunction applyTarget', decoderStart);
  if (decoderStart < 0 || decoderEnd < 0) throw new Error('Legacy v1357 translation decoder boundaries are missing.');
  const oldDecoder = html.slice(decoderStart, decoderEnd);
  if (!oldDecoder.includes(".replace(/&amp;/g") || !oldDecoder.includes(".replace(/&lt;/g")) {
    throw new Error('Legacy v1357 translation decoder did not match the reviewed chained decoder.');
  }
  const newDecoder = [
    "const ONLINE_TRANSLATION_ENTITIES=Object.freeze({amp:'&',quot:'\"', '#39':\"'\",'#x27':\"'\",lt:'<',gt:'>'});",
    "function decode(value){return String(value??'').replace(/&(amp|quot|#39|#x27|lt|gt);/g,(_match,name)=>ONLINE_TRANSLATION_ENTITIES[name]);}"
  ].join('\n');
  replaceExactly(oldDecoder, newDecoder, 'single-pass entity decoder');

  const markerStart = html.indexOf('const marker=/');
  const markerEnd = markerStart < 0 ? -1 : html.indexOf(';', markerStart);
  if (markerStart < 0 || markerEnd < 0) throw new Error('Legacy v1357 marker regexp is missing.');
  const oldMarker = html.slice(markerStart, markerEnd + 1);
  replaceExactly(oldMarker, '', 'HTML marker regexp');
  const markerHelper = [
    '  function isStrayCommentMarker(value) {',
    "    const text = String(value ?? '').trim();",
    "    return text === '<!--' || text === '-->' || (text.startsWith('<') && text.slice(1).trimStart() === '--');",
    '  }',
    '  const cleanTrailingMarkers=()=>{'
  ].join('\n');
  replaceExactly('  const cleanTrailingMarkers=()=>{', markerHelper, 'literal marker helper');
  const markerTests = countOccurrences(html, 'marker.test(value)');
  if (markerTests !== 2) throw new Error('Legacy v1357 marker tests expected twice; found ' + markerTests + '.');
  html = html.replaceAll('marker.test(value)', 'isStrayCommentMarker(value)');

  const iconStart = html.indexOf('const ICON={all:');
  const iconEnd = iconStart < 0 ? -1 : html.indexOf(';\nconst lang', iconStart) + 1;
  if (iconStart < 0 || iconEnd <= iconStart) throw new Error('Legacy v1357 history icon map boundaries are missing.');
  const oldIcon = html.slice(iconStart, iconEnd);
  const newIcon = "const ICON_PATH={all:'M4 7h16M4 12h16M4 17h10',exact:'m5 12.5 4.5 4.5L19 7.5',approx:'M5 9.5c2-2 4-2 7 0s5 2 7 0M5 15.5c2-2 4-2 7 0s5 2 7 0'};";
  replaceExactly(oldIcon, newIcon, 'history icon map');

  const historyStart = html.indexOf("const k=b.dataset.historyFilter,old=b.querySelector('.hx-count')");
  const historyInner = html.indexOf("b.innerHTML='<span class=\"hx-fi\"", historyStart);
  const historyEnd = historyInner < 0 ? -1 : html.indexOf(';', historyInner) + 1;
  if (historyStart < 0 || historyInner < 0 || historyEnd <= historyInner) throw new Error('Legacy v1357 history-filter HTML sink boundaries are missing.');
  const oldHistoryBuild = html.slice(historyStart, historyEnd);
  const newHistoryBuild = [
    "const k=b.dataset.historyFilter,old=b.querySelector('.hx-count'),cnt=old?old.textContent:'';",
    "  if(!Object.hasOwn(ICON_PATH,k)||!Object.hasOwn(t,k))return;",
    "  const ico=document.createElement('span');ico.className='hx-fi';ico.setAttribute('aria-hidden','true');",
    "  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');",
    "  const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',ICON_PATH[k]);svg.append(path);ico.append(svg);",
    "  const label=document.createElement('span');label.className='hx-ft';",
    "  const heading=document.createElement('b');heading.textContent=t[k][0];",
    "  const sub=document.createElement('small');sub.textContent=t[k][1];label.append(heading,sub);",
    "  const count=document.createElement('b');count.className='hx-count';count.textContent=cnt;",
    "  b.replaceChildren(ico,label,count);"
  ].join('\n');
  replaceExactly(oldHistoryBuild, newHistoryBuild, 'history filter HTML sink');

  const meanStart = html.indexOf('m=qn.match(/^(?:میانگین');
  const meanEnd = meanStart < 0 ? -1 : html.indexOf('\n  m=qn.match(/^(?:دایره', meanStart);
  if (meanStart < 0 || meanEnd < 0) throw new Error('Legacy v1357 mean parser boundaries are missing.');
  const oldMean = html.slice(meanStart, meanEnd);
  if (!oldMean.includes('((?:-?\\d+(?:\\.\\d+)?\\s*)+)')) {
    throw new Error('Legacy v1357 mean parser did not match the reviewed nested expression.');
  }
  const newMean = [
    'function parseLegacyMeanValues(query) {',
    '  const match = /^(?:میانگین|متوسط|معدل|average|avg|mean|miangin)\\s+(.+)$/.exec(String(query ?? \'\').trim());',
    '  if (!match) return null;',
    '  const tokens = match[1].trim().split(/\\s+/);',
    '  const numeric = /^-?\\d+(?:\\.\\d+)?$/;',
    '  if (tokens.length < 2 || tokens.length > 256 || tokens.some(token => !numeric.test(token))) return null;',
    '  const values = tokens.map(Number);',
    '  return values.every(Number.isFinite) ? values : null;',
    '}',
    'const meanValues=parseLegacyMeanValues(qn);',
    '  if(meanValues){const a=meanValues,s=a.reduce((x,y)=>x+y,0),mu=s/a.length;',
    "    return{tool:'mean',title:L?'Mean of '+a.length+' numbers':'میانگین '+fmt(a.length)+' عدد',main:fmt(mu),copy:rawNum(mu),",
    "      alts:[[L?'Sum':'جمع',fmt(s)],[L?'Count':'تعداد',fmt(a.length)],['min',fmt(Math.min(...a))],['max',fmt(Math.max(...a))]]};}"
  ].join('\n  ');
  replaceExactly(oldMean, newMean, 'bounded mean parser');

  return html;
}

function patchOrbitV1357AI(source) {
  let html = source;
  // Stop the legacy thinking-text interval as soon as its typing node becomes a streamed answer.
  const oldThinkingTimer = "const iv=setInterval(()=>{if(!el.isConnected){clearInterval(iv);return;}i=(i+1)%V.length;";
  const newThinkingTimer = "const iv=setInterval(()=>{if(!el.isConnected||!el.classList.contains('obot-dots')){clearInterval(iv);if(!log.querySelector('.obot-dots'))panel.classList.remove('obot-thinking');return;}i=(i+1)%V.length;";
  if (countOccurrences(html, oldThinkingTimer) !== 1) throw new Error('ORBIT X thinking timer lifecycle marker is missing or duplicated.');
  html = html.replace(oldThinkingTimer, newThinkingTimer);
  // Restore the canvas scene's adaptive quality controller; the early return had disabled every downshift.
  const oldQualityGate = "function setLvl(n){return;   lvl=n;bad=0;good=0;ema=Math.max(1/60,ema*.7);const L=LADDER[n];Q.dpr=L[0];Q.cells=L[1];Q.lite=n===3;Q.fx=n===3?0:1;dpr=0;resize();}";
  const newQualityGate = "function setLvl(n){if(!Number.isInteger(n)||n<0||n>=LADDER.length||n===lvl)return;lvl=n;bad=0;good=0;ema=Math.max(1/60,ema*.7);const L=LADDER[n];Q.dpr=L[0];Q.cells=L[1];Q.lite=n===3;Q.fx=n===3?0:1;dpr=0;resize();}";
  if (countOccurrences(html, oldQualityGate) !== 1) throw new Error('ORBIT X adaptive-quality marker is missing or duplicated.');
  html = html.replace(oldQualityGate, newQualityGate);
  // Keep word-by-word entrance effects for short replies, but avoid hundreds of animated spans on long answers.
  const oldWordLimit = "if(!t||t.length>2000)return;";
  const newWordLimit = "if(!t||t.length>900)return;";
  if (countOccurrences(html, oldWordLimit) !== 1) throw new Error('ORBIT X response-animation length marker is missing or duplicated.');
  html = html.replace(oldWordLimit, newWordLimit);
  const oldWordCount = "const parts=t.split(/(\\s+)/),n=parts.filter(p=>p.trim()).length;if(!n)return;";
  const newWordCount = "const parts=t.split(/(\\s+)/),n=parts.filter(p=>p.trim()).length;if(!n||n>120)return;";
  if (countOccurrences(html, oldWordCount) !== 1) throw new Error('ORBIT X response-animation word-count marker is missing or duplicated.');
  html = html.replace(oldWordCount, newWordCount);
  const start = html.indexOf('function isLikelyMathInput(value){');
  const end = html.indexOf('/* ORBIT AI v3.2', start);
  if (start < 0 || end < 0) throw new Error('ORBIT X math-intent classifier markers are missing.');
  const classifier = String.raw`function isLikelyMathInput(value){
 const raw=String(value||'').trim();
 const n=orbitMathClean(raw).toLowerCase();
 const hasDigit=/[0-9۰-۹٠-٩]/.test(raw);
 const hasOperator=/(?:[+×÷*/⁄∕／⧸^=<>≤≥≠]|(?<!\w)-(?!\w)|\b(?:plus|minus|times|divided\s+by|to\s+the\s+power|over)\b|جمع|تفریق|ضرب|تقسیم|به\s*توان)/i.test(n);
 const mathDomain=/(?:مشتق|مشتقات|انتگرال|حد|لیمیت|ماتریس|دترمینان|وارون|ترانهاده|معادله|نامعادله|کسر|درصد|میانگین|انحراف\s*معیار|آمار|ریشه|جذر|توان|sin|cos|tan|sqrt|derivative|differentiat|integral|integrat|limit|matrix|determinant|inverse|transpose|equation|inequality|fraction|percent|average|mean|statistics|unit|واحد|متر|سانتی\s*متر|کیلومتر|کیلوگرم|گرم|ثانیه|دقیقه|ساعت)/i.test(n);
 const action=/(?:حساب\s*کن|محاسبه\s*کن|حاصل(?:\s*عبارت)?|چند\s*(?:می?شود|میشه)|حل\s*(?:کن|کنید)|مشتق\s*(?:بگیر|حساب\s*کن)|انتگرال\s*(?:بگیر|حساب\s*کن)|تبدیل\s*(?:کن|کنید)|calculate|compute|evaluate|solve|differentiate|integrate|convert|simplify|factor|expand|find\s+(?:the\s+)?(?:derivative|integral|root|value))/i.test(n);
 const bareExpression=hasDigit&&hasOperator&&raw.length<=100&&/^[\s0-9۰-۹٠-٩a-zA-ZπΠ√∞().,+\-−×÷*/^%=<>≤≥≠]+$/.test(raw);
 const unitConversion=hasDigit&&/(?:\b(?:km|cm|mm|m|kg|g|mg|lb|ft|in|m\/s|km\/h|mph|°c|°f|pa|kpa|bar|j|kj|w|kw|hz)\b|متر|سانتی\s*متر|کیلومتر|کیلوگرم|گرم|ثانیه|دقیقه|ساعت)/i.test(n)&&action;
 return bareExpression||(action&&(mathDomain||hasDigit&&hasOperator))||unitConversion;
}
`;
  html = html.slice(0, start) + classifier + html.slice(end);
  const oldRoute = "let remoteEligible=true;try{remoteEligible=!isLikelyMathInput(q);}catch(_){remoteEligible=false;}if(remoteEligible&&window.ORBITAI?.remoteEnabled?.()){try{body=await orbitRemoteReply(q)||'';}catch(remoteError){console.warn('[ORBIT AI] remote provider unavailable; using local engine:',remoteError);}}if(!body){result=respond(q);";
  const newRoute = "let remoteEligible=navigator.onLine!==false;try{remoteEligible=remoteEligible&&!!window.ORBITAI?.remoteEnabled?.();}catch(_){remoteEligible=false;}if(remoteEligible){try{body=await orbitRemoteReply(q)||'';}catch(remoteError){console.warn('[ORBIT AI] online provider unavailable; falling back to local engine:',remoteError);}}if(!body){result=respond(q);";
  if (countOccurrences(html, oldRoute) !== 1) throw new Error('ORBIT X online-first routing marker was not found exactly once.');
  html = html.replace(oldRoute, newRoute);
  const oldRemote = "async function orbitRemoteReply(message){if(!ORBIT_REMOTE_CONFIG.enabled||!ORBIT_REMOTE_CONFIG.endpoint)return null;const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),18000);try{const response=await fetch(ORBIT_REMOTE_CONFIG.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message,model:ORBIT_REMOTE_CONFIG.model||undefined,language:/[\\u0600-\\u06FF]/.test(message)?'fa':'en',app:'ORBIT X'}),signal:controller.signal});if(!response.ok)throw new Error('سرویس هوش مصنوعی پاسخگو نبود ('+response.status+').');const data=await response.json();const answer=typeof data==='string'?data:(data.reply||data.answer||data.output_text||data.choices?.[0]?.message?.content||data.response||'');if(typeof answer!=='string'||!answer.trim())throw new Error('پاسخ سرویس خالی یا با قالب ناشناخته بود.');return answer.trim();}finally{clearTimeout(timer);}}";
  const newRemote = "async function orbitRemoteReply(message,onChunk){\n if(!ORBIT_REMOTE_CONFIG.enabled||!ORBIT_REMOTE_CONFIG.endpoint)return null;\n const endpoint=ORBIT_REMOTE_CONFIG.endpoint;\n const payload={message,model:ORBIT_REMOTE_CONFIG.model||undefined,language:/[\\u0600-\\u06FF]/.test(message)?'fa':'en',app:'ORBIT X',stream:true};\n const controller=new AbortController();\n let idleTimer=0,hardTimer=0,reader=null;\n const resetIdle=()=>{if(idleTimer)clearTimeout(idleTimer);idleTimer=setTimeout(()=>controller.abort(),35000);};\n hardTimer=setTimeout(()=>controller.abort(),90000);resetIdle();\n const readAnswer=data=>typeof data==='string'?data:(data?.reply||data?.answer||data?.output_text||data?.choices?.[0]?.message?.content||data?.response||'');\n try{\n  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Accept':'text/event-stream, application/json'},body:JSON.stringify(payload),signal:controller.signal,cache:'no-store',credentials:'same-origin'});\n  if(!response.ok)throw new Error('سرویس هوش مصنوعی پاسخگو نبود ('+response.status+').');\n  const contentType=response.headers.get('content-type')||'';\n  if(contentType.includes('text/event-stream')&&response.body&&response.body.getReader){\n   reader=response.body.getReader();\n   const decoder=new TextDecoder();let buffer='',answer='',doneSeen=false;\n   const consume=frame=>{\n    for(const line of frame.split(/\\r?\\n/)){\n     if(!line.startsWith('data:'))continue;\n     const raw=line.slice(5).trimStart();\n     if(raw==='[DONE]'){doneSeen=true;continue;}\n     let packet;try{packet=JSON.parse(raw)}catch(_){continue}\n     if(packet&&packet.error)throw new Error(String(packet.error));\n     if(packet&&typeof packet.delta==='string'&&packet.delta){\n      answer+=packet.delta;\n      if(typeof onChunk==='function'){try{onChunk(answer)}catch(_){}}\n     }\n     if(packet&&packet.done===true)doneSeen=true;\n    }\n   };\n   try{\n    while(!doneSeen){\n     const part=await reader.read();\n     if(part.done){buffer+=decoder.decode();break;}\n     resetIdle();\n     buffer+=decoder.decode(part.value,{stream:true});\n     const frames=buffer.split(/\\r?\\n\\r?\\n/);buffer=frames.pop()||'';\n     for(const frame of frames)consume(frame);\n    }\n    if(buffer.trim())consume(buffer);\n    if(!doneSeen)throw new Error('جریان پاسخ پیش از دریافت علامت تکمیل قطع شد.');\n    if(!answer.trim())throw new Error('پاسخ زندهٔ هوش مصنوعی خالی بود.');\n    return answer.trim();\n   }catch(streamError){\n    try{await reader.cancel()}catch(_){}\n    console.warn('[ORBIT AI] stream interrupted; retrying once as a complete response:',streamError?.name||'stream-error');\n    const retryController=new AbortController(),retryTimer=setTimeout(()=>retryController.abort(),45000);\n    try{\n     const retry=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({...payload,stream:false}),signal:retryController.signal,cache:'no-store',credentials:'same-origin'});\n     if(!retry.ok)throw new Error('بازیابی پاسخ ناموفق بود ('+retry.status+').');\n     const data=await retry.json(),recovered=String(readAnswer(data)||'').trim();\n     if(!recovered)throw new Error('پاسخ بازیابی‌شده خالی بود.');\n     if(typeof onChunk==='function'){try{onChunk(recovered)}catch(_){}}\n     return recovered;\n    }finally{clearTimeout(retryTimer)}\n   }\n  }\n  const data=await response.json(),answer=String(readAnswer(data)||'').trim();\n  if(!answer)throw new Error('پاسخ سرویس خالی یا با قالب ناشناخته بود.');\n  if(typeof onChunk==='function'){try{onChunk(answer)}catch(_){}}\n  return answer;\n }finally{\n  if(idleTimer)clearTimeout(idleTimer);\n  if(hardTimer)clearTimeout(hardTimer);\n  try{reader?.releaseLock()}catch(_){}\n }\n}";
  if (countOccurrences(html, oldRemote) !== 1) throw new Error('ORBIT X remote reply function marker is missing or duplicated.');
  html = html.replace(oldRemote, newRemote);
  const oldSubmit = "function submit(value){let q=String(value||'').trim();if(!q||busy)return;busy=true;const mine=++turn;add('me',q);input.value='';sync();const wait=add('bot obot-dots');wait.innerHTML='<i></i><i></i><i></i>';const delay=window.__orbitxMotion&&window.__orbitxMotion.reduced()?0:90;setTimeout(async()=>{if(mine!==turn)return;(window.__obotDotsOut?window.__obotDotsOut(wait):wait.remove());let result,body='';try{let remoteEligible=navigator.onLine!==false;try{remoteEligible=remoteEligible&&!!window.ORBITAI?.remoteEnabled?.();}catch(_){remoteEligible=false;}if(remoteEligible){try{body=await orbitRemoteReply(q)||'';}catch(remoteError){console.warn('[ORBIT AI] online provider unavailable; falling back to local engine:',remoteError);}}if(!body){result=respond(q);body=typeof result==='string'?result:(result&&typeof result.answer==='string'?result.answer:'');if(result&&Array.isArray(result.steps)&&result.steps.length)body+='\\n\\n'+(lang()==='fa'?'مراحل حل:':'Steps:')+'\\n'+result.steps.map((x,i)=>(i+1)+'. '+String(x)).join('\\n');}if(!body.trim())body=orbitUnknownReply(q);}catch(e){console.warn('[ORBIT AI] recovered request:',e);body=orbitUnknownReply(q);}if(mine!==turn)return;add('bot',body);busy=false;sync();},delay);}";
  const newSubmit = "function submit(value){\n let q=String(value||'').trim();if(!q||busy)return;\n busy=true;const mine=++turn;add('me',q);input.value='';sync();\n const wait=add('bot obot-dots');wait.innerHTML='<i></i><i></i><i></i>';\n let result,body='',live=false,latest='',frame=0,paintTimer=0,lastPaint=0,lastScroll=0,textNode=null,remoteEligible=false;\n if(!log.__oxStreamScrollBound){\n  log.__oxStreamScrollBound=true;\n  log.__oxAutoScroll=log.scrollHeight-log.scrollTop-log.clientHeight<180;\n  log.addEventListener('scroll',()=>{log.__oxAutoScroll=log.scrollHeight-log.scrollTop-log.clientHeight<180;},{passive:true});\n }\n let autoScroll=log.__oxAutoScroll!==false;\n const showPartial=partial=>{\n  latest=String(partial||'');\n  if(!live){\n   live=true;wait.classList.remove('obot-dots');wait.classList.add('obot-streaming');\n   wait.replaceChildren();textNode=document.createTextNode('');wait.appendChild(textNode);\n  }\n  if(frame||paintTimer)return;\n  const paint=()=>{\n   paintTimer=0;\n   frame=requestAnimationFrame(()=>{\n    frame=0;if(mine!==turn||!wait.isConnected)return;\n    if(textNode)textNode.data=latest;\n    const now=performance.now();\n    if(autoScroll&&now-lastScroll>=240){log.scrollTop=log.scrollHeight;lastScroll=now;}\n    lastPaint=now;\n   });\n  };\n  const delay=Math.max(0,90-(performance.now()-lastPaint));\n  if(delay)paintTimer=setTimeout(paint,delay);else paint();\n };\n const run=async()=>{\n  try{\n   remoteEligible=navigator.onLine!==false;\n   try{remoteEligible=remoteEligible&&!!window.ORBITAI?.remoteEnabled?.();}catch(_){remoteEligible=false;}\n   if(remoteEligible){\n    try{body=await orbitRemoteReply(q,showPartial)||'';}\n    catch(remoteError){\n     console.warn('[ORBIT AI] remote stream failed; preserving received text:',remoteError?.name||'stream-error');\n     if(latest.trim())body=latest.trim()+'\\n\\n'+(lang()==='fa'?'ارتباط پیش از تکمیل پاسخ قطع شد؛ متن دریافت‌شده حفظ شد. برای پاسخ کامل دوباره تلاش کنید.':'The connection ended before completion; received text was preserved. Please retry for a complete answer.');\n    }\n   }\n   if(!body){\n    if(remoteEligible){\n     body=lang()==='fa'?'سرویس هوش مصنوعی فعلاً پاسخگو نیست. اتصال Gemini یا سرویس‌دهنده را بررسی کنید و دوباره تلاش کنید.':'The online AI provider is temporarily unavailable. Please retry shortly.';\n    }else{\n     result=respond(q);body=typeof result==='string'?result:(result&&typeof result.answer==='string'?result.answer:'');\n     if(result&&Array.isArray(result.steps)&&result.steps.length)body+='\\n\\n'+(lang()==='fa'?'مراحل حل:':'Steps:')+'\\n'+result.steps.map((x,i)=>(i+1)+'. '+String(x)).join('\\n');\n    }\n   }\n   if(!body.trim())body=remoteEligible?(lang()==='fa'?'سرویس هوش مصنوعی فعلاً پاسخگو نیست.':'The online AI provider is temporarily unavailable.'):orbitUnknownReply(q);\n  }catch(e){\n   console.warn('[ORBIT AI] recovered request:',e?.name||'request-error');\n   body=latest.trim()||(remoteEligible?(lang()==='fa'?'ارتباط با سرویس هوش مصنوعی برقرار نشد؛ دوباره تلاش کنید.':'The online AI provider could not be reached; please retry.'):orbitUnknownReply(q));\n  }finally{\n   if(paintTimer){clearTimeout(paintTimer);paintTimer=0;}\n   if(frame){cancelAnimationFrame(frame);frame=0;}\n   if(mine===turn){\n    const finalBody=String(body||latest||orbitUnknownReply(q)).trim();\n    try{\n     if(live){\n      wait.textContent='';\n      delete wait.dataset.orbitMathRendered;\n      delete wait.dataset.orbitMathRendered;\n      if(window.ORBITXMessageRenderer?.render)window.ORBITXMessageRenderer.render(wait,finalBody);else wait.textContent=finalBody;\n      wait.dataset.orbitRaw=finalBody;\n      wait.classList.remove('obot-streaming','obot-dots');\n     }else{\n      (window.__obotDotsOut?window.__obotDotsOut(wait):wait.remove());\n      add('bot',finalBody);\n     }\n    }catch(renderError){\n     console.warn('[ORBIT AI] final renderer recovered:',renderError?.name||'render-error');\n     if(wait.isConnected){wait.textContent=finalBody;wait.classList.remove('obot-dots','obot-streaming');wait.dataset.orbitRaw=finalBody;}\n     else add('bot',finalBody);\n    }\n    try{window.ORBITAI_CHAT_MEMORY?.remember?.('assistant',finalBody);}catch(_){}\n    panel.classList.remove('obot-thinking','obot-typing');document.dispatchEvent(new Event('orbitx:answer-complete'));\n    busy=false;sync();\n   }else if(wait.isConnected&&wait.classList.contains('obot-dots'))wait.remove();\n  }\n };\n void run();\n}";
  if (countOccurrences(html, oldSubmit) !== 1) throw new Error('ORBIT X chat submit marker is missing or duplicated.');
  html = html.replace(oldSubmit, newSubmit);
  const oldHalo = " /* 30 fps when calm, full rate when something happens */\n if(!busy&&now-last<32){raf=requestAnimationFrame(tick);return;}";
  const newHalo = " /* Touch devices use a bounded frame rate even while the bot is thinking. */\n const mobilePerf=matchMedia('(max-width:760px), (pointer:coarse)').matches;\n const frameFloor=mobilePerf?(busy?34:48):(!busy?32:0);\n if(frameFloor&&now-last<frameFloor){raf=requestAnimationFrame(tick);return;}";
  if (countOccurrences(html, oldHalo) !== 1) throw new Error('ORBIT X mobile halo performance marker is missing or duplicated.');
  return html.replace(oldHalo, newHalo);
}


function patchOrbitV1360Startup(source) {
  let html = source;
  const replaceOnce = (before, after, label) => {
    const count = countOccurrences(html, before);
    if (count !== 1) throw new Error('ORBIT X startup optimization marker "' + label + '" expected once; found ' + count + '.');
    html = html.replace(before, after);
  };

  // Keep the branded entry scene, but remove its artificial multi-second wait.
  replaceOnce('const minimum=reduced?460:3600;', 'const minimum=reduced?220:700;', 'entry minimum');
  replaceOnce('nowMs()-readyAt<1500', 'nowMs()-readyAt<550', 'entry ready grace');
  replaceOnce('hardStop=setTimeout(()=>finish(false),reduced?1400:3900);',
    'hardStop=setTimeout(()=>finish(false),reduced?900:2200);', 'entry hard stop');

  // Shorten the canvas intro and exit while retaining the same animation sequence.
  replaceOnce('var T_FIN=2300,FIN_MS=950,P_END=2150,EXIT_MS=1040;',
    'var T_FIN=1050,FIN_MS=420,P_END=980,EXIT_MS=560;', 'canvas intro timing');
  replaceOnce('var D=760,o={duration:D', 'var D=420,o={duration:D', 'canvas exit duration');
  replaceOnce('setTimeout(done,D+500)', 'setTimeout(done,D+220)', 'canvas exit fallback');
  replaceOnce('t-start>450', 't-start>260', 'canvas frame readiness');

  // Scale decorative canvas work down on touch/mobile devices only.
  replaceOnce('var QUALITY=1;',
    "var QUALITY=1;try{if(window.matchMedia&&window.matchMedia('(max-width:760px), (pointer:coarse)').matches)QUALITY=.62;}catch(_){}",
    'mobile particle quality');
  replaceOnce(
    "function isLow(){return html.classList.contains('orbitx-low-performance')||html.classList.contains('orbitx-adaptive-low-end')||html.classList.contains('orbitx-reduce-motion');}",
    "function isLow(){return html.classList.contains('orbitx-low-performance')||html.classList.contains('orbitx-adaptive-low-end')||html.classList.contains('orbitx-reduce-motion')||!!(window.matchMedia&&window.matchMedia('(max-width:760px), (pointer:coarse)').matches);}",
    'mobile 3d canvas quality'
  );
  return html;
}

let orbitV1360Html = null;
app.get('/ORBIT_X_v1360.html', pageLimiter, async (_req, res, next) => {
  try {
    if (orbitV1360Html === null) {
      const originalFile = await readFile(path.join(__dirname, 'public', 'ORBIT_X_v1357.html'), 'utf8');
      const delayOld = "const delay=window.__orbitxMotion&&window.__orbitxMotion.reduced()?0:(900+Math.round(Math.random()*500));";
      const delayNew = "const delay=window.__orbitxMotion&&window.__orbitxMotion.reduced()?0:90;";
      if (countOccurrences(originalFile, delayOld) !== 1) throw new Error('ORBIT X artificial delay marker was not found exactly once.');
      const delayedFile = originalFile.replace(delayOld, delayNew);
      const file = hardenLegacyV1357Html(patchOrbitV1360Startup(patchOrbitV1357AI(delayedFile)));
      const disabledConfig = "let ORBIT_REMOTE_CONFIG={endpoint:'',model:'',enabled:false};";
      const activeConfig = "let ORBIT_REMOTE_CONFIG={endpoint:'/api/chat',model:'',enabled:true};";
      if (countOccurrences(file, disabledConfig) !== 1) throw new Error('ORBIT X v1357 remote config marker was not found exactly once.');
      const activeHtml = file.replace(disabledConfig, activeConfig);
      const rendererAssets =
        '<link rel="stylesheet" href="/vendor/katex/katex.min.css">' +
        '<link rel="stylesheet" href="/orbitx-message-renderer.css">' +
        '<script defer src="/vendor/markdown-it/markdown-it.umd.min.js"></script>' +
        '<script defer src="/vendor/katex/katex.min.js"></script>' +
        '<script defer src="/orbitx-message-renderer.js"></script>';
      if (countOccurrences(activeHtml, '</head>') !== 1 || countOccurrences(activeHtml, '</body>') !== 1) throw new Error('ORBIT X v1357 HTML injection markers are missing or duplicated.');
      const withRenderer = activeHtml.replace('</head>', rendererAssets + '</head>');
      const memoryBridge = "<script id=\"orbitx-v1360-memory-bridge\">\n(()=>{'use strict';\n const panel=document.getElementById('botPanel'),log=panel&&panel.querySelector('.obot-log');\n if(!log||window.ORBITAI_CHAT_MEMORY)return;\n const KEY='orbitx-chat-history-v1',CK='orbitx-chat-conversation-v2',MAX=120,MAX_TEXT=8000;\n const clean=(role,content)=>({role,content:String(content||'').trim().slice(0,MAX_TEXT)});\n const load=()=>{try{const a=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(a)?a.filter(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string').slice(-MAX).map(x=>clean(x.role,x.content)).filter(x=>x.content):[];}catch(_){return[];}};\n let memory=load(),conversationId='';\n try{conversationId=localStorage.getItem(CK)||'';if(!/^[0-9a-f-]{36}$/i.test(conversationId)){conversationId=crypto.randomUUID();localStorage.setItem(CK,conversationId);}}catch(_){}\n const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(memory.slice(-MAX)));}catch(_){}};\n const remember=(role,content)=>{const item=clean(role,content);if(!item.content||!['user','assistant'].includes(role))return;const last=memory[memory.length-1];if(last&&last.role===item.role&&last.content===item.content)return;memory.push(item);if(memory.length>MAX)memory=memory.slice(-MAX);save();};\n const stop=new Set('the and for with that this from have what when where which who you your are was were been can could would should please tell me about into onto then than also just like want need did do does how why it is a an to of in on at as be or we i من و به از که را با برای این آن اون یک تا در هم چه چی چطور چرا گفتی گفتم قبلا قبلی درباره میشه میخواهم میخوام'.split(' '));\n const terms=v=>{const s=String(v||'').toLowerCase(),words=(s.match(/[\\p{L}\\p{N}]{2,}/gu)||[]).filter(x=>!stop.has(x)),emoji=(s.match(/[\\p{Extended_Pictographic}](?:\\uFE0F|\\u200D[\\p{Extended_Pictographic}]|[\\u{1F3FB}-\\u{1F3FF}])*/gu)||[]);return words.concat(emoji);};\n const historyFor=query=>{const end=memory.length&&memory[memory.length-1].role==='user'&&memory[memory.length-1].content===String(query||'').trim().slice(0,MAX_TEXT)?memory.length-1:memory.length,start=Math.max(0,end-8),recent=memory.slice(start,end).map((item,i)=>({item,index:start+i})),q=new Set(terms(query)),older=memory.slice(0,start).map((item,index)=>{let score=0;for(const w of new Set(terms(item.content)))if(q.has(w))score++;return{item,index,score};}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.index-a.index).slice(0,2),seen=new Set();return[...older,...recent].sort((a,b)=>a.index-b.index).filter(x=>{const k=x.item.role+'|'+x.item.content;if(seen.has(k))return false;seen.add(k);return true;}).slice(-10).map(x=>x.item);};\n const nativeFetch=window.fetch.bind(window);\n const collectMessage=el=>{if(!el||el.nodeType!==1||el.dataset.orbitMemoryRestored==='1'||el.classList.contains('obot-dots'))return;const role=el.classList.contains('me')?'user':el.classList.contains('bot')?'assistant':'';if(role)remember(role,el.dataset.orbitRaw||el.textContent||'');};\n const observer=new MutationObserver(records=>records.forEach(record=>record.addedNodes&&record.addedNodes.forEach(node=>{if(!node||node.nodeType!==1)return;if(node.matches&&node.matches('.obot-msg.me,.obot-msg.bot'))collectMessage(node);else if(node.querySelectorAll)node.querySelectorAll('.obot-msg.me,.obot-msg.bot').forEach(collectMessage);})));\n const observeMemory=()=>observer.observe(log,{childList:true,subtree:true});\n const sameHistory=(a,b)=>a.length===b.length&&a.every((item,i)=>item.role===b[i].role&&item.content===b[i].content);\n let renderToken=0;\n const renderHistory=items=>{\n  const token=++renderToken;observer.disconnect();\n  log.querySelectorAll('[data-orbit-memory-restored=\"1\"]').forEach(node=>node.remove());\n  let index=0;\n  const chunk=()=>{\n   if(token!==renderToken)return;\n   const fragment=document.createDocumentFragment(),end=Math.min(index+8,items.length);\n   for(;index<end;index++){\n    const item=items[index],node=document.createElement('div');\n    node.className='obot-msg '+(item.role==='user'?'me':'bot');\n    node.dataset.orbitRaw=item.content;node.dataset.orbitMemoryRestored='1';\n    if(item.role==='assistant'&&window.ORBITXMessageRenderer?.render)window.ORBITXMessageRenderer.render(node,item.content);else node.textContent=item.content;\n    fragment.appendChild(node);\n   }\n   if(fragment.childNodes.length)log.appendChild(fragment);\n   if(index<items.length){requestAnimationFrame(chunk);return;}\n   log.scrollTop=log.scrollHeight;observeMemory();\n  };\n  requestAnimationFrame(chunk);\n };\n observeMemory();\n renderHistory(memory.slice(-MAX));\n window.fetch=async function(input,init){const url=typeof input==='string'?input:(input&&input.url)||'',method=String(init&&init.method||'GET').toUpperCase();if(url.includes('/api/chat')&&method==='POST'&&init&&typeof init.body==='string'){let payload;try{payload=JSON.parse(init.body);}catch(_){return nativeFetch(input,init);}remember('user',payload.message);payload.history=historyFor(payload.message);if(conversationId)payload.conversationId=conversationId;return nativeFetch(input,Object.assign({},init,{body:JSON.stringify(payload),credentials:'same-origin'}));}return nativeFetch(input,init);};\n const restoreFromDatabase=async()=>{\n  try{\n   await nativeFetch('/api/memory/bootstrap',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({history:memory.slice(-MAX),conversationId}),credentials:'same-origin'});\n   const response=await nativeFetch('/api/memory/conversation?conversationId='+encodeURIComponent(conversationId),{cache:'no-store',credentials:'same-origin'});\n   if(!response.ok)return;\n   const data=await response.json();\n   if(!Array.isArray(data.messages)||!data.messages.length)return;\n   const databaseHistory=data.messages.map(item=>clean(item.role,item.content)).filter(item=>item.content);\n   let matchedLocalIndex=-1;\n   for(let i=memory.length-1;i>=0;i--){\n    if(databaseHistory.some(item=>item.role===memory[i].role&&item.content===memory[i].content)){matchedLocalIndex=i;break;}\n   }\n   const pending=matchedLocalIndex>=0?memory.slice(matchedLocalIndex+1):memory.filter(item=>!databaseHistory.some(saved=>saved.role===item.role&&saved.content===item.content));\n   const mergedHistory=[...databaseHistory,...pending].slice(-MAX);\n   const changed=!sameHistory(memory,mergedHistory);\n   memory=mergedHistory;save();\n   if(changed&&!log.querySelector('.obot-dots,.obot-streaming'))renderHistory(memory);\n  }catch(error){console.warn('[ORBIT X] database conversation restore unavailable:',error?.name||'unknown');}\n};\nvoid restoreFromDatabase();\n window.ORBITAI_CHAT_MEMORY={count:()=>memory.length,remember:(role,content)=>remember(role,content),recent:()=>memory.slice(-MAX).map(x=>({...x})),clear:()=>{memory=[];try{localStorage.removeItem(KEY);}catch(_){}nativeFetch('/api/memory',{method:'DELETE',credentials:'same-origin'}).catch(()=>{});log.querySelectorAll('.obot-msg').forEach(x=>x.remove());return true;}};\n})();\n</script>";
      orbitV1360Html = withRenderer.replace('</body>', memoryBridge + '<script defer src="/orbitx-visible-thinking-v1359.js"></script>' + '</body>');
    }
    res.set('Cache-Control', 'private, no-cache');
    res.type('html').send(orbitV1360Html);
  } catch (error) {
    next(error);
  }
});

let orbitV1361Html = null;
app.get('/ORBIT_X_v1361.html', pageLimiter, async (_req, res, next) => {
  try {
    if (orbitV1361Html === null) {
      const partNames = Array.from({ length: 15 }, (_, index) => `part-${String(index + 1).padStart(3, '0')}.txt`);
      const parts = await Promise.all(partNames.map(name => readFile(path.join(__dirname, 'client', 'parts', 'v1361', name), 'utf8')));
      orbitV1361Html = parts.join('');
      if (!orbitV1361Html.trimStart().startsWith('<!DOCTYPE html>') || !orbitV1361Html.includes("endpoint:'/api/chat'")) throw new Error('ORBIT X v1361 assembled page failed integrity checks.');

      // Reconnect the prior live status animation and keep the v1361 orb active
      // throughout the real server request, including the hand-off after the dots leave.
      // Load after the assembled page so this wraps the final conversation-memory fetch bridge.
      const statusScript = '<script src="/orbitx-visible-thinking-v1361.js"></script>';
      if (countOccurrences(orbitV1361Html, 'orbitx-visible-thinking-v1361.js') !== 0) {
        throw new Error('ORBIT X v1361 processing-status script is already present or duplicated.');
      }
      orbitV1361Html += '\n' + statusScript + '\n';
    }
    res.set('Cache-Control', 'no-store');
    res.type('html').send(orbitV1361Html);
  } catch (error) { next(error); }
});

let orbitV1428Html = null;
const ORBIT_V1428_PART_COUNT = 77;
app.get('/ORBIT_X_v1428.html', pageLimiter, async (_req, res, next) => {
  try {
    if (orbitV1428Html === null) {
      const partNames = Array.from({ length: ORBIT_V1428_PART_COUNT }, (_, index) => 'part-' + String(index + 1).padStart(3, '0') + '.txt');
      const parts = await Promise.all(partNames.map(name => readFile(path.join(__dirname, 'client', 'parts', 'v1428', name), 'utf8')));
      orbitV1428Html = parts.join('');

      // v1428 already owns its renderer tags in part-005. Validate and version those
      // exact tags instead of injecting a second copy into the document head.
      const rendererAssets = [
        '<link rel="stylesheet" href="/vendor/katex/katex.min.css?v=0.19.1">',
        '<link rel="stylesheet" href="/orbitx-message-renderer.css?v=2.1.0-code-touch-lifecycle">',
        '<script defer src="/vendor/markdown-it/markdown-it.umd.min.js?v=15.0.3"></script>',
        '<script defer src="/vendor/katex/katex.min.js?v=0.19.1"></script>',
        '<script defer src="/orbitx-latex-document-renderer.js?v=1.1.0-mixed-doc-math-env"></script>',
        '<script defer src="/orbitx-message-renderer.js?v=2.0.0-advanced-math-persistence"></script>',
        '<script defer src="/orbitx-memory-bridge-v1428.js?v=1.5.0-tombstone-conversation-rebind"></script>'
      ];
      for (const asset of rendererAssets) {
        if (countOccurrences(orbitV1428Html, asset) !== 1) {
          throw new Error('ORBIT X v1428 renderer asset must appear exactly once: ' + asset);
        }
      }
      if (!orbitV1428Html.trimStart().startsWith('<!DOCTYPE html>') ||
          !orbitV1428Html.includes("[[1,'GapGPT','/api/chat/gapgpt'") ||
          !orbitV1428Html.includes("[2,'Groq','/api/chat'") ||
          !orbitV1428Html.includes("[3,'Cloudflare','/api/chat/cloudflare'") ||
          !orbitV1428Html.includes('orbitx-bot-think-v1423') ||
          !orbitV1428Html.includes('orbitx-memory-bridge-v1428.js')) {
        throw new Error('ORBIT X v1428 assembled page failed integration checks.');
      }
    }
    res.set('Cache-Control', 'no-store');
    res.type('html').send(orbitV1428Html);
  } catch (error) { next(error); }
});


function patchOrbitV1495Images(source) {
  const swap = (html, find, replacement) => {
    if (countOccurrences(html, find) !== 1) {
      throw new Error('ORBIT X v1495 image patch point is invalid: ' + find.slice(0, 60));
    }
    return html.replace(find, () => replacement);
  };
  const boxStart = source.indexOf('if(generatedImage?.image&&out){const box=');
  const boxEndMarker = 'box.append(img,save);out.append(box);}';
  const boxEnd = source.indexOf(boxEndMarker);
  if (boxStart < 0 || boxEnd < boxStart) throw new Error('ORBIT X v1495 legacy image box was not found.');
  let html = source.slice(0, boxStart) + source.slice(boxEnd + boxEndMarker.length);
  html = swap(html,
    'if(sources.length&&out)out.dataset.websrc=JSON.stringify(sources);busy=false;',
    'if(sources.length&&out)out.dataset.websrc=JSON.stringify(sources);if(generatedImage?.image&&out)window.OrbitImages?.attach(out,generatedImage,q);busy=false;');
  html = swap(html,
    'const extra=window.OrbitPlus?.take()||{attachments:[],tools:[]};',
    'const extra=window.OrbitPlus?.take()||{attachments:[],tools:[]};window.OrbitImages?.intent(q,extra);');
  // Chat history must save the image marker together with the caption.
  html = swap(html,
    'const textOf=m=>{if(m.dataset&&m.dataset.src!=null)return m.dataset.src;',
    'const textOf=m=>{if(m.dataset&&m.dataset.orbitRaw)return m.dataset.orbitRaw;if(m.dataset&&m.dataset.src!=null)return m.dataset.src;');
  // History preview and "copy chat" show the text without the marker.
  html = swap(html, 'd.textContent=m.t;d.dir=', 'd.textContent=window.OrbitImages?.strip(m.t)??m.t;d.dir=');
  html = swap(html, "L('من: ','Me: '):'ORBIT AI: ')+m.t)", "L('من: ','Me: '):'ORBIT AI: ')+(window.OrbitImages?.strip(m.t)??m.t))");
  return swap(html, '</body>', '<script src="/orbitx-image-studio.js?v=1.0.0"></script>\n</body>');
}

let orbitV1495Html = null;
let orbitV1495HtmlPromise = null;
const ORBIT_V1495_PART_COUNT = 70;
app.get('/ORBIT_X_v1495.html', pageLimiter, async (_req, res, next) => {
  try {
    if (orbitV1495Html === null) {
      // Share one in-flight assembly across the startup warm-up and concurrent visitors.
      if (!orbitV1495HtmlPromise) {
        orbitV1495HtmlPromise = (async () => {
      const partNames = Array.from({ length: ORBIT_V1495_PART_COUNT }, (_, index) => 'part-' + String(index + 1).padStart(3, '0') + '.txt');
      const parts = await Promise.all(partNames.map(name => readFile(path.join(__dirname, 'client', 'parts', 'v1495', name), 'utf8')));
      orbitV1495Html = parts.join('');

      // v1495 bundles its own KaTeX and Markdown-it runtime. Do not inject a second renderer.
      const requiredMarkers = [
        "const ORBIT_PROVIDER_ENDPOINTS=Object.freeze({gemini:'/api/chat/gemini',gapgpt:'/api/chat/gapgpt',groq:'/api/chat',cloudflare:'/api/chat/cloudflare'});",
        "if(endpoint==='/api/chat/gapgpt')payload.stream=true;",
        '/*! markdown-it 14.2.0',
        'orbitx-memory-bridge-v1428.js'
      ];
      for (const marker of requiredMarkers.slice(0, 3)) {
        if (!orbitV1495Html.includes(marker)) throw new Error('ORBIT X v1495 required client marker is missing: ' + marker);
      }
      if (!orbitV1495Html.trimStart().startsWith('<!DOCTYPE html>') ||
          countOccurrences(orbitV1495Html, 'let ORBIT_REMOTE_CONFIG=') !== 1 ||
          countOccurrences(orbitV1495Html, 'const ORBIT_PROVIDER_ENDPOINTS=') !== 1 ||
          countOccurrences(orbitV1495Html, '</body>') !== 1 ||
          countOccurrences(orbitV1495Html, '</html>') !== 1 ||
          !orbitV1495Html.includes('katex')) {
        throw new Error('ORBIT X v1495 client integrity or provider mapping check failed.');
      }

      // Generated images: the bundled formatter rewrites each bot message, which removed an
      // image placed inside it. orbitx-image-studio.js keeps the image outside the message.
      orbitV1495Html = patchOrbitV1495Images(orbitV1495Html);

      const chatTableDragScript = '<script src="/orbitx-file-studio.js?v=1.0.4"></script>\n<script src="/orbitx-chat-table-drag.js?v=1.0.0"></script>';
      if (countOccurrences(orbitV1495Html, 'orbitx-chat-table-drag.js') !== 0 ||
          countOccurrences(orbitV1495Html, '</body>') !== 1) {
        throw new Error('ORBIT X v1495 chat table drag injection point is invalid or duplicated.');
      }
      orbitV1495Html = orbitV1495Html.replace('</body>', chatTableDragScript + '\n</body>');

      // Keeps sent attachments visible after refresh; must load after the page scripts.
      orbitV1495Html = orbitV1495Html.replace('</body>', '<script src="/orbitx-attachment-store.js?v=1.0.0"></script>\n</body>');

      // Conversation-mode button (appearance step); loads after the page scripts so the composer exists.
      orbitV1495Html = orbitV1495Html.replace('</body>', '<script src="/orbitx-conversation-mode.js?v=4"></script>\n</body>');

      // Add ElevenLabs realtime transport to the current conversation panel without creating a second UI.
      const orbitVoiceScript = '<script type="module" src="/orbit-voice.js?v=1.5.5"></script>';
      if (countOccurrences(orbitV1495Html, 'orbit-voice.js') !== 0 || countOccurrences(orbitV1495Html, '</body>') !== 1) {
        throw new Error('ORBIT X voice client injection point is invalid or duplicated.');
      }
      orbitV1495Html = orbitV1495Html.replace('</body>', orbitVoiceScript + '\n</body>');

      // Attach the existing Neon conversation bridge after the page scripts have initialized.
      const memoryBridge = '<script src="/orbitx-memory-bridge-v1428.js?v=1.5.1-upload-nonblocking"></script>';
      if (countOccurrences(orbitV1495Html, 'orbitx-memory-bridge-v1428.js') !== 0) {
        throw new Error('ORBIT X v1495 memory bridge must be injected exactly once by the server.');
      }
      orbitV1495Html += '\n' + memoryBridge + '\n';
      if (countOccurrences(orbitV1495Html, memoryBridge) !== 1) {
        throw new Error('ORBIT X v1495 memory bridge injection failed.');
      }
      return orbitV1495Html;
        })().catch(error => {
          orbitV1495Html = null;
          orbitV1495HtmlPromise = null;
          throw error;
        });
      }
      await orbitV1495HtmlPromise;
    }
    res.set('Cache-Control', 'no-store');
    res.type('html').send(orbitV1495Html);
  } catch (error) {
    next(error);
  }
});
}
