'use strict';
const express=require('express');
const rateLimitModule=require('express-rate-limit');
const rateLimit=rateLimitModule.rateLimit||rateLimitModule;
const router=express.Router();
let runtimeReady=false,runtimeFailed=false,tokenIssuedHandler=null;
const runtimeWaiters=new Set();
function resolveRuntimeWaiters(ready){
  for(const finish of [...runtimeWaiters])finish(ready);
}
function waitForRuntimeReady(timeoutMs){
  if(runtimeReady)return Promise.resolve(true);
  if(runtimeFailed)return Promise.resolve(false);
  return new Promise(resolve=>{
    let settled=false,timer;
    const finish=ready=>{
      if(settled)return;
      settled=true;
      clearTimeout(timer);
      runtimeWaiters.delete(finish);
      resolve(ready===true);
    };
    runtimeWaiters.add(finish);
    timer=setTimeout(()=>finish(runtimeReady),timeoutMs);
  });
}
const limiter=rateLimit({windowMs:60000,limit:12,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'تعداد درخواست‌های اتصال صوتی زیاد است. کمی بعد تلاش کنید.',code:'VOICE_TOKEN_RATE_LIMITED'}});
function originAllowed(req){
  if(String(req.get('sec-fetch-site')||'').toLowerCase()==='cross-site')return false;
  const origin=String(req.get('origin')||'').trim();if(!origin)return true;
  const allow=new Set(String(process.env.VOICE_ALLOWED_ORIGINS||'https://orbit-x-ai.onrender.com').split(',').map(x=>x.trim()).filter(Boolean));
  return allow.has(origin);
}
router.setRuntimeReady=value=>{
  runtimeReady=value===true;
  if(runtimeReady){
    runtimeFailed=false;
    resolveRuntimeWaiters(true);
  }
};
router.setRuntimeUnavailable=()=>{
  runtimeReady=false;
  runtimeFailed=true;
  resolveRuntimeWaiters(false);
};
router.setTokenIssuedHandler=fn=>{tokenIssuedHandler=typeof fn==='function'?fn:null;};
router.get('/status',(_req,res)=>{res.set('Cache-Control','no-store');res.json({enabled:runtimeReady,mode:'speech_engine'});});
router.get('/token',limiter,async(req,res)=>{
  res.set('Cache-Control','no-store');res.set('Vary','Origin');
  if(!originAllowed(req))return res.status(403).json({error:'درخواست اتصال صوتی از مبدأ مجاز ارسال نشده است.',code:'VOICE_ORIGIN_FORBIDDEN'});
  if(!runtimeReady){
    const ready=await waitForRuntimeReady(12000);
    if(!ready)return res.status(503).json({error:'سرویس مکالمه زنده هنوز روی سرور آماده نیست.',code:'VOICE_NOT_CONFIGURED'});
  }
  const key=String(process.env.ELEVENLABS_API_KEY||'').trim(),id=String(process.env.ELEVENLABS_SPEECH_ENGINE_ID||'').trim();
  if(!key||!/^seng_[A-Za-z0-9]+$/.test(id))return res.status(503).json({error:'تنظیمات ElevenLabs در سرور کامل نیست.',code:'VOICE_NOT_CONFIGURED'});
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
    const query=new URLSearchParams({agent_id:id});
    const up=await fetch('https://api.elevenlabs.io/v1/convai/conversation/token?'+query,{headers:{'xi-api-key':key},signal:controller.signal});
    let data=null;try{data=await up.json();}catch(_){}
    if(!up.ok||typeof data?.token!=='string'||!data.token){
      console.warn('[ORBIT X] ElevenLabs WebRTC token failed:',{status:up.status});
      return res.status(502).json({error:up.status===401||up.status===403?'ElevenLabs کلید API یا مجوز دریافت توکن را نپذیرفت.':'ElevenLabs نتوانست اتصال مکالمه را آماده کند.',code:'VOICE_TOKEN_FAILED'});
    }
    if(tokenIssuedHandler){try{await tokenIssuedHandler(req,res,data);}catch(error){console.warn('[ORBIT X] voice context setup failed:',String(error?.name||'Error').slice(0,50));}}
    return res.json({token:data.token});
  }catch(error){
    console.warn('[ORBIT X] ElevenLabs token request failed:',error?.name==='AbortError'?'timeout':String(error?.name||'Error').slice(0,50));
    return res.status(502).json({error:error?.name==='AbortError'?'دریافت توکن مکالمه بیش از حد طول کشید.':'ارتباط با ElevenLabs برقرار نشد.',code:'VOICE_TOKEN_UNREACHABLE'});
  }finally{clearTimeout(timer);}
});
module.exports=router;
