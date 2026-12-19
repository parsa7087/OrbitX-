(() => {
'use strict';
const OC=window.OrbitConversation,panel=document.getElementById('botPanel');
if(!OC||!panel||window.OrbitConversationEngine)return;
const log=panel.querySelector('.obot-log');
const T=(fa,en)=>document.documentElement.lang==='en'?en:fa;
const S={wanted:false,starting:false,session:null,sdk:null,generation:0,muted:false,speaker:true,meter:0,seen:new Map(),suppress:false};
function toast(message){
 let el=panel.querySelector('.ob-voice-toast');
 if(!el){el=document.createElement('div');el.className='ob-voice-toast';el.setAttribute('role','status');el.setAttribute('aria-live','polite');el.style.cssText='position:absolute;z-index:95;left:50%;top:calc(env(safe-area-inset-top,0px) + 62px);transform:translateX(-50%);max-width:88%;padding:10px 15px;border-radius:14px;background:rgba(18,22,34,.94);color:#fff;font:500 13px/1.6 inherit;text-align:center;';panel.appendChild(el);}
 el.textContent=message;el.hidden=false;clearTimeout(el._timer);el._timer=setTimeout(()=>el.hidden=true,4800);
}
function addMessage(props){
 if(!log||!props)return;
 const text=String(props.message||props.text||props.content||'').trim();if(!text)return;
 const src=String(props.source||props.role||'').toLowerCase(),role=src==='user'?'user':'assistant';
 const key=role+'|'+text,now=Date.now(),prev=S.seen.get(key);if(prev&&now-prev<1800)return;
 S.seen.set(key,now);if(S.seen.size>100)for(const [k,t] of S.seen)if(now-t>30000)S.seen.delete(k);
 const node=document.createElement('div');node.className='obot-msg '+(role==='user'?'me':'bot');node.dataset.orbitRaw=text;
 if(role==='assistant'&&window.ORBITXMessageRenderer?.render){try{window.ORBITXMessageRenderer.render(node,text);}catch(_){node.textContent=text;}if(!node.textContent)node.textContent=text;}
 else node.textContent=text;
 log.appendChild(node);log.scrollTop=log.scrollHeight;
 try{window.dispatchEvent(new CustomEvent('orbitvoice:message',{detail:{role,text}}));}catch(_){}
}
const setState=mode=>{try{OC.setState(mode||'');}catch(_){}};
function closeUi(){if(!OC.isActive())return;S.suppress=true;try{OC.stop();}catch(_){}S.suppress=false;}
let sdkPromise=null;
function loadSdk(){
 if(S.sdk)return Promise.resolve(S.sdk);
 if(sdkPromise)return sdkPromise;
 sdkPromise=(async()=>{
  let last;
  for(const url of ['https://esm.sh/@elevenlabs/client@1.0.0','https://cdn.jsdelivr.net/npm/@elevenlabs/client@1.0.0/+esm']){
   try{const m=await import(url);if(m?.Conversation?.startSession){S.sdk=m;return m;}}catch(e){last=e;}
  }
  throw last||new Error('SDK_NOT_AVAILABLE');
 })().catch(error=>{sdkPromise=null;throw error;});
 return sdkPromise;
}
function warmVoiceTransport(){
 try{
  for(const origin of ['https://esm.sh','https://cdn.jsdelivr.net','https://api.elevenlabs.io']){
   if(document.head.querySelector('link[rel="preconnect"][href="'+origin+'"]'))continue;
   const link=document.createElement('link');
   link.rel='preconnect';link.href=origin;link.crossOrigin='anonymous';
   document.head.appendChild(link);
  }
 }catch(_){}
 const warm=()=>{void loadSdk().catch(()=>{});};
 if(typeof window.requestIdleCallback==='function')window.requestIdleCallback(warm,{timeout:1200});
 else window.setTimeout(warm,180);
}
async function token(){
 const mem=window.ORBITAI_CHAT_MEMORY;if(mem?.ready?.then)await mem.ready.catch(()=>false);
 const id=typeof mem?.conversationId==='function'?mem.conversationId():'';
 const r=await fetch('/api/voice/token'+(id?'?conversationId='+encodeURIComponent(id):''),{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
 const j=await r.json().catch(()=>({}));if(!r.ok||!j.token){const e=new Error(j.error||'token');e.code=j.code||'VOICE_TOKEN_FAILED';throw e;}return j.token;
}
function explain(e){
 const c=String(e?.code||e?.name||'');
 if(c==='NotAllowedError'||c==='SecurityError')return T('اجازه دسترسی به میکروفون داده نشد. مجوز مرورگر را فعال کن.','Microphone access was denied. Allow it in browser settings.');
 if(c==='NotFoundError'||c==='OverconstrainedError')return T('میکروفونی پیدا نشد.','No microphone was found.');
 if(c==='VOICE_NOT_CONFIGURED')return T('اتصال ElevenLabs هنوز در Render کامل تنظیم نشده است.','ElevenLabs has not been fully configured on Render.');
 if(c==='VOICE_TOKEN_FAILED'||c==='VOICE_TOKEN_UNREACHABLE')return T('دریافت مجوز مکالمه از ElevenLabs ناموفق بود. کلید و مجوز API را بررسی کن.','ElevenLabs could not issue a conversation token. Check API key permissions.');
 if(c==='VOICE_ORIGIN_FORBIDDEN')return T('آدرس وب‌سایت در فهرست مجاز مکالمه صوتی نیست.','This website origin is not allowed.');
 if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)return T('مکالمه زنده فقط روی HTTPS و مرورگر سازگار کار می‌کند.','Live voice requires HTTPS and a supported browser.');
 return T('شروع مکالمه زنده ممکن نشد. دوباره تلاش کن.','Could not start live conversation. Try again.');
}
async function applyMute(){if(S.session)try{await S.session.setMicMuted(S.muted);}catch(_){}}
async function applySpeaker(){if(S.session)try{await S.session.setVolume({volume:S.speaker?1:0});}catch(_){}}
function stopMeter(){clearInterval(S.meter);S.meter=0;try{OC.setLevel(0);OC.setOutputLevel(0);}catch(_){}}
function meter(session){
 stopMeter();let busy=false;
 S.meter=setInterval(async()=>{
  if(busy||S.session!==session)return;busy=true;
  try{
   const [input,output]=await Promise.all([Promise.resolve(session.getInputVolume?.()??0),Promise.resolve(session.getOutputVolume?.()??0)]);
   if(S.session!==session)return;
   OC.setLevel(S.muted?0:Math.min(1,Math.max(0,Number(input)||0)));
   OC.setOutputLevel(S.speaker?Math.min(1,Math.max(0,Number(output)||0)):0);
  }catch(_){try{OC.setLevel(0);OC.setOutputLevel(0);}catch(_){}}
  finally{busy=false;}
 },90);
}
async function stop(){
 S.wanted=false;S.generation++;const c=S.session;S.session=null;S.starting=false;stopMeter();
 if(c)try{await c.endSession();}catch(_){}setState('');
}
async function start(){
 if(S.wanted||S.starting||S.session)return;
 S.wanted=true;S.starting=true;const gen=++S.generation;
 S.muted=!!OC.isMuted?.();S.speaker=OC.isSpeakerOn?!!OC.isSpeakerOn():true;setState('thinking');
 try{
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw Object.assign(new Error('secure_context_required'),{code:'secure_context_required'});
  // The token endpoint is authoritative for readiness; avoid a serial status round-trip.
  const [m,t]=await Promise.all([loadSdk(),token()]);if(gen!==S.generation||!S.wanted)return;
  const conv=await m.Conversation.startSession({
   conversationToken:t,connectionType:'webrtc',
   onConnect:()=>{if(gen!==S.generation)return;S.starting=false;setState('listening');},
   onDisconnect:()=>{if(gen!==S.generation)return;S.session=null;S.starting=false;S.wanted=false;stopMeter();setState('');toast(T('ارتباط مکالمه صوتی قطع شد.','Live voice connection ended.'));closeUi();},
   onError:e=>{if(gen===S.generation){console.warn('[ORBIT X] voice browser error:',String(e?.name||'Error').slice(0,50));toast(explain(e));}},
   onMessage:addMessage,
   onModeChange:m=>{if(gen!==S.generation)return;const mode=String(m?.mode||m||'').toLowerCase();setState(mode==='speaking'?'speaking':mode==='thinking'?'thinking':'listening');}
  });
  if(gen!==S.generation||!S.wanted){try{await conv.endSession();}catch(_){}return;}
  S.session=conv;S.starting=false;await applyMute();await applySpeaker();meter(conv);setState('listening');
 }catch(e){
  if(gen!==S.generation)return;S.starting=false;S.wanted=false;stopMeter();
  console.warn('[ORBIT X] voice start failed:',String(e?.code||e?.name||'Error').slice(0,60));toast(explain(e));closeUi();
 }
}
document.addEventListener('orbitx:conversation',e=>{if(S.suppress)return;if(e.detail?.active)void start();else void stop();});
document.addEventListener('orbitx:conversation-mute',e=>{S.muted=!!e.detail?.muted;void applyMute();});
document.addEventListener('orbitx:conversation-speaker',e=>{S.speaker=!!e.detail?.on;void applySpeaker();if(!S.speaker)try{OC.setOutputLevel(0);}catch(_){}});
window.addEventListener('pagehide',()=>{void stop();},{once:true});
window.OrbitConversationEngine={version:'1.0.1',state:()=>!S.wanted?'idle':S.session?'connected':'connecting',isRunning:()=>S.wanted||!!S.session,stop};
warmVoiceTransport();
if(OC.isActive())void start();
})();
