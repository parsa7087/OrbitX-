/* SVG prop set (no emoji) */
(()=>{'use strict';
if(window.__oxArtSet)return;window.__oxArtSet=true;
const p=(d,f,x='')=>`<path d="${d}" fill="${f}" ${x}/>`,l=(d,c,w=2.4)=>p(d,'none',`stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`),
o=(x,y,r,f,e='')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${e}/>`;
const G='#ffd257',R='#ff5c8a',C='#65eadb',V='#8da8ff',W='#fff',D='#1b2340',O='#ff8a3d';
const star=(x,y,r,f)=>p(`M${x} ${y-r}Q${x} ${y} ${x+r} ${y}Q${x} ${y} ${x} ${y+r}Q${x} ${y} ${x-r} ${y}Q${x} ${y} ${x} ${y-r}Z`,f);
const note=c=>o(7,18,3.4,c)+o(17,16,3.4,c)+l('M10.4 18V6l10-2v12',c)+l('M10.4 9l10-2',c);
const ART={
question:l('M8 8c0-6 9-6 9 0 0 4-5 3.5-5 8',G,3.4)+o(12,21,2,G),
bang:p('M9.5 3h5l-1 12h-3z',G,`stroke="${G}" stroke-width="2" stroke-linejoin="round"`)+o(12,20.5,2.3,G),
zed:l('M6 6h12L6 18h12',V,3.2),note:note(C),notes:note(V),
spark:star(10,13,9,G)+star(19,5,4.5,W),
hat:p('M7 5h10l1 12H6z',D,`stroke="${V}" stroke-width="1"`)+p('M6.4 13h11.2l.2 3H6.2z',R)+`<ellipse cx="12" cy="18.5" rx="10" ry="2.6" fill="${D}" stroke="${V}"/>`,
fire:p('M12 2c2 5 7 7 7 13a7 7 0 01-14 0c0-4 3-5 3-8 2 1 3 3 3 4 2-2 2-5 1-9z',O)+p('M12 12c3 3 3.5 4 3.5 6a3.5 3.5 0 01-7 0c0-2 1.500-3 3.500-6z',G),
ghost:p('M5 21V11a7 7 0 0114 0v10l-2.400-2-2.300 2-2.300-2-2.300 2-2.300-2z','#e8eeff')+o(9.500,11,1.500,D)+o(14.500,11,1.500,D),
heart:p('M12 21S3 15 3 8.500C3 4 9 2.500 12 7c3-4.500 9-3 9 1.500C21 15 12 21 12 21z',R)+l('M6.500 8c.500-2 2-2.500 3-2',W,1.600),
puff:o(8,14,5,'#cfd8f5')+o(14,11,6,'#e8eeff')+o(18,15,4,'#cfd8f5'),
phones:l('M0 16v-3a12 12 0 0124 0v3',V,2)+`<rect x="-3" y="12" width="5.5" height="9" rx="2.7" fill="${C}"/><rect x="21.5" y="12" width="5.5" height="9" rx="2.7" fill="${C}"/>`,
disco:l('M12 1v4',V,1.200)+o(12,13,8,V)+l('M4.500 10h15M4.500 16h15M12 5c-5 4-5 12 0 16M12 5c5 4 5 12 0 16',W,.800)+star(19,5,3.500,W),
shades:'<g transform="translate(0 1.4)">'+p('M2 9h9v3a4.500 4.500 0 01-9 0zM13 9h9v3a4.500 4.500 0 01-9 0z','#05070f',`stroke="${C}" stroke-width="1"`)+l('M11 10h2',C,1.400)+l('M4 11l3-1M15 11l3-1',W,1)+'</g>',
crown:p('M3 18L2 7l6 4 4-7 4 7 6-4-1 11z',G,`stroke="${G}" stroke-width="1.500" stroke-linejoin="round"`)+o(12,14,1.800,R)+o(7,15,1.200,C)+o(17,15,1.200,C),
party:p('M3 21L8 8l8 8z',V)+l('M6 14l4 4',G,1.600)+l('M13 8c0-3 2-4 4-4M16 12c3-1 4 0 5 1',C,1.600)+o(19,8,1.500,R)+o(11,4,1.300,G),
confetti:`<rect x="3" y="5" width="5" height="3" rx="1" fill="${R}" transform="rotate(30 5 6)"/><rect x="14" y="3" width="3" height="6" rx="1" fill="${C}" transform="rotate(35 15 6)"/>`+o(19,13,2,G)+star(8,16,5,V)+l('M13 14q4 2 2 6',G,1.800),
planet:o(12,12,7,O)+l('M7 9q5 2 10 0',G,1.600)+`<ellipse cx="12" cy="13" rx="11" ry="3.200" fill="none" stroke="${C}" stroke-width="1.600" transform="rotate(-18 12 12)"/>`,
fly:p('M12 12C8 2 0 4 3 10c1 3 5 3 9 2-5 0-8 3-6 7 3 4 6-2 6-7z',V)+p('M12 12c4-10 12-8 9-2-1 3-5 3-9 2 5 0 8 3 6 7-3 4-6-2-6-7z',C)+l('M12 8v10M12 8l-2-4M12 8l2-4',W,1.200),
plus:l('M12 4v16M4 12h16',C,3.600),times:l('M6 6l12 12M18 6L6 18',R,3.600),div:l('M4 12h16',G,3.400)+o(12,5,2.300,G)+o(12,19,2.300,G),pi:l('M4 8q2-2 5-2h11M9 6q0 9-4 13M15 6v10q0 4 4 2',V,2.600),
bulb:p('M12 2a7 7 0 014 12.700V17H8v-2.300A7 7 0 0112 2z',G)+l('M9 20h6M10 22.500h4',V,1.800)+l('M9 8q1-3 3-3',W,1.500),
lens:o(10,10,7,'#65eadb33',`stroke="${C}" stroke-width="2.600"`)+l('M15 15l6 6',V,3.600)+l('M7 9q1-2.500 3-2.500',W,1.400),
cup:p('M4 9h13v6a6.500 6.500 0 01-13 0z','#e8eeff')+l('M17 11h1a3 3 0 010 6h-2','#e8eeff',2)+p('M5 10h11v2H5z',O)+l('M8 6q-2-2 0-4M13 6q-2-2 0-4',V,1.500),
rain:o(8,10,5,V)+o(14,8,6,V)+o(18,11,4,V)+p('M8 10h10v5H8z',V)+l('M8 18l-1 3M13 18l-1 3M18 18l-1 3',C,2),
rainbow:l('M3 18a9 9 0 0118 0',R,2.400)+l('M5.600 18a6.400 6.400 0 0112.800 0',G,2.400)+l('M8.200 18a3.800 3.800 0 017.600 0',C,2.400),
bolt:p('M14 2L4 14h6l-1 8 11-13h-7z',G,`stroke="${O}" stroke-width="1.200" stroke-linejoin="round"`),
magnet:p('M4 3h5v9a3 3 0 006 0V3h5v9a8 8 0 01-16 0z',R)+p('M4 3h5v4H4zM15 3h5v4h-5z','#e8eeff'),
gift:`<rect x="3" y="10" width="18" height="11" rx="2" fill="${V}"/><rect x="2" y="7" width="20" height="5" rx="1.500" fill="${C}"/>`+l('M12 7v14',G,2.600)+l('M12 7C6 7 6 1 9 3zM12 7c6 0 6-6 3-4z',G,2)};
const FROM={'❔':'question','✨':'spark','🎩':'hat','🔥':'fire','👻':'ghost','❤':'heart','💨':'puff','🎵':'note','🎶':'notes','♪':'note','♫':'notes','🎧':'phones','🪩':'disco','🕶':'shades','👑':'crown','🎉':'party','🎊':'confetti','🪐':'planet','🦋':'fly','➕':'plus','✖':'times','➗':'div','π':'pi','💡':'bulb','🔍':'lens','☕':'cup','🌧':'rain','🌈':'rainbow','⚡':'bolt','🧲':'magnet','🎁':'gift'};
for(const k of Object.keys(FROM))FROM[k+'\uFE0F']=FROM[k];
const old=window.__oxArt;
window.__oxArt=Object.assign({},old,{FROM:Object.assign({},old&&old.FROM,FROM),
 svg:(n,s)=>ART[n]?`<svg viewBox="0 0 24 24" width="${s}" height="${s}" style="overflow:visible;filter:drop-shadow(0 2px 3px #0007)">${ART[n]}</svg>`:old?old.svg(n,s):''});

})();
/* ORBIT X — NPC motion + SVG art, v2. Load after the bot scripts. Additive: edits no existing code. */
(()=>{'use strict';
if(window.__oxNpcMotion)return;window.__oxNpcMotion=true;
const calm=()=>document.documentElement.classList.contains('orbitx-reduce-motion')||matchMedia('(prefers-reduced-motion: reduce)').matches;
let tries=0;
const boot=()=>{
const panel=document.getElementById('botPanel'),orb=panel&&panel.querySelector('.obot-orb'),
 rig=orb&&orb.querySelector('.ox-rig'),log=panel&&panel.querySelector('.obot-log');
if(!rig||!log){if(++tries<60)setTimeout(boot,500);return;}
const face=rig.querySelector('.obot-face'),ring=rig.querySelector('.obot-ring');
if(!face)return;
const css=document.createElement('style');
css.textContent=`#botPanel .ox-life{position:absolute;inset:0;display:grid;place-items:center;transform-style:preserve-3d;transform-origin:50% 80%}
#botPanel .ox-life>*{grid-area:1/1}
#botPanel .ox-life>.obot-ring{width:100%;height:100%}
#botPanel .obot-orb{touch-action:none}
.oxm-layer{position:fixed;overflow:hidden;pointer-events:none;z-index:2147483000;contain:strict}
.oxm-layer i{position:absolute;left:0;top:0;display:block;border-radius:50%;will-change:transform,opacity}`;
document.head.append(css);
const life=document.createElement('div');life.className='ox-life';
if(ring)life.append(ring);life.append(face);rig.prepend(life);
const ant=()=>face.querySelector('.obot-ant'),eyes=()=>face.querySelectorAll('b');

/* ── springs: [position, velocity, target, stiffness, damping] ── */
const S={x:[0,0,0,170,13],y:[0,0,0,170,15],q:[0,0,0,220,13],r:[0,0,0,120,13],c:[0,0,0,70,15],a:[0,0,0,85,4.6]};
let raf=0,last=0,t=0,pose='',antPose='';
const kick=(k,v)=>{S[k][1]+=v;wake();};
function frame(now){
 raf=0;if(document.hidden||!panel.classList.contains('active')||calm()){life.style.transform='';return;}
 const dt=Math.min(.033,(now-(last||now))/1000||.016);last=now;t+=dt;
 for(let n=0;n<3;n++){const h=dt/3;
  S.a[2]=Math.max(-28,Math.min(28,-S.x[1]*.22-S.r[1]*.12+S.y[1]*.08));
  for(const k in S){const s=S[k];s[1]+=((s[2]-s[0])*s[3]-s[1]*s[4])*h;s[0]+=s[1]*h;}}
 const breath=Math.sin(t*2.1)*.016,sway=Math.sin(t*.9)*.9;
 const stretch=Math.max(-.2,Math.min(.24,S.q[0]+Math.abs(S.y[1])*.0011));
 const p=`translate3d(${S.x[0].toFixed(2)}px,${(S.y[0]+Math.sin(t*2.1+1)*.7).toFixed(2)}px,0) rotate(${(S.r[0]+sway).toFixed(2)}deg) scale(${(1-stretch*.75-breath*.6).toFixed(4)},${(1+stretch+breath).toFixed(4)})`;
 if(p!==pose)life.style.transform=pose=p;
 const a=ant(),ap=`rotate(${S.a[0].toFixed(1)}deg)`;
 if(a&&ap!==antPose)a.style.transform=antPose=ap;
 sample();charge();
 raf=requestAnimationFrame(frame);
}
const wake=()=>{if(!raf){last=0;raf=requestAnimationFrame(frame);}};

/* ── mood changes: soft eye swap, and no snap back when a mood ends ── */
let held=null,mood=orb.dataset.mood||'';
function sample(){if(!orb.dataset.mood)return;const c=getComputedStyle(orb);held={translate:c.translate,rotate:c.rotate,scale:c.scale};}
new MutationObserver(()=>{
 const m=orb.dataset.mood||'';if(m===mood)return;mood=m;if(calm()){held=null;return;}
 eyes().forEach(b=>b.animate([{scale:'1 .08'},{scale:'.96 1.12',offset:.6},{scale:'1 1'}],{duration:420,easing:'cubic-bezier(.33,0,.2,1)'}));
 orb.animate([Object.assign({offset:0},held||{translate:'0px 0px',rotate:'0deg',scale:'1'})],{duration:560,easing:'cubic-bezier(.33,0,.2,1)'});
 if(!m)held=null;
 kick('q',m?1:-.6);kick('a',m?100:-60);
}).observe(orb,{attributes:true,attributeFilter:['data-mood']});

/* ── rubber drag: pull the robot, let go, it wobbles back ── */
let grab=null;
const rub=(d,m)=>m*Math.tanh(d/m);
orb.addEventListener('pointerdown',e=>{grab={x:e.clientX,y:e.clientY,id:e.pointerId};kick('q',-2.2);});
addEventListener('pointermove',e=>{if(!grab||e.pointerId!==grab.id)return;
 const dx=e.clientX-grab.x,dy=e.clientY-grab.y;
 S.x[2]=rub(dx*.45,20);S.y[2]=rub(dy*.45,16);S.r[2]=rub(dx*.35,18);S.q[2]=rub(Math.abs(dy)*.003,.18)-rub(Math.abs(dx)*.0015,.09);wake();},{passive:true});
const drop=()=>{if(!grab)return;grab=null;for(const k of 'xyrq')S[k][2]=0;kick('a',180);};
addEventListener('pointerup',drop);addEventListener('pointercancel',drop);

/* ── inertia from scrolling, little bounces while you type ── */
let top=log.scrollTop,side=1;
log.addEventListener('scroll',()=>{const d=Math.max(-40,Math.min(40,log.scrollTop-top));top=log.scrollTop;kick('y',d*.9);kick('a',d*1.6*side);},{passive:true});
panel.addEventListener('input',e=>{if(e.target.tagName!=='TEXTAREA')return;side=-side;kick('y',14);kick('r',side*16);kick('q',-.45);});

/* ── energy comet, clipped to the bot panel so it never crosses app bars ── */
const center=el=>{const r=el.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,r};};
const shown=el=>{const r=el.getBoundingClientRect();return r.width>0&&r.bottom>0&&r.top<innerHeight;};
function layer(){
 const P=panel.getBoundingClientRect(),L=document.createElement('div');L.className='oxm-layer';
 const x=Math.max(0,P.left),y=Math.max(0,P.top),w=Math.min(innerWidth,P.right)-x,h=Math.min(innerHeight,P.bottom)-y;
 L.style.cssText=`left:${x}px;top:${y}px;width:${w}px;height:${h}px`;document.body.append(L);return{L,x,y,w,h};
}
const tone=()=>{const c=getComputedStyle(panel),a=c.getPropertyValue('--a').trim()||'#65eadb';return[a,c.getPropertyValue('--b').trim()||a];};
function comet(from,to,done){
 const{L,x,y,w,h}=layer(),[A,B]=tone(),cv=document.createElement('canvas'),d=Math.min(2,devicePixelRatio||1);
 cv.width=w*d;cv.height=h*d;cv.style.cssText=`width:${w}px;height:${h}px`;L.append(cv);const g=cv.getContext('2d');g.scale(d,d);
 const x0=from.x-x,y0=from.y-y,x1=to.x-x,y1=to.y-y,cx=Math.max(24,Math.min(w-24,(x0+x1)/2+(x0<x1?-1:1)*w*.32)),cy=(y0+y1)/2;
 const ease=u=>{u=Math.max(0,Math.min(1,u));return u<.5?4*u*u*u:1-Math.pow(2-2*u,3)/2;};
 const at=u=>{const v=1-u;return[v*v*x0+2*v*u*cx+u*u*x1,v*v*y0+2*v*u*cy+u*u*y1];};
 const dust=[];let t0=0,prevT=0,hit=false;
 const dot=(px,py,r,c,a)=>{g.globalAlpha=Math.max(0,a);g.fillStyle=c;g.beginPath();g.arc(px,py,Math.max(0,r),0,6.2832);g.fill();};
 const step=now=>{
  if(!t0)t0=prevT=now;const k=(now-t0)/760,dt=Math.min(.033,(now-prevT)/1000);prevT=now;
  g.clearRect(0,0,w,h);const pts=[];for(let n=0;n<=34;n++)pts.push(at(ease(k-n*.0085)));const head=pts[0],tail=pts[34],l=[],r=[];
  pts.forEach((q,n)=>{const a=pts[Math.max(0,n-1)],b=pts[Math.min(34,n+1)],dx=a[0]-b[0],dy=a[1]-b[1],len=Math.hypot(dx,dy)||1,hw=6*Math.pow(1-n/34,1.4);
   l.push([q[0]-dy/len*hw,q[1]+dx/len*hw]);r.unshift([q[0]+dy/len*hw,q[1]-dx/len*hw]);});
  if(Math.hypot(head[0]-tail[0],head[1]-tail[1])>1){const gr=g.createLinearGradient(head[0],head[1],tail[0],tail[1]);gr.addColorStop(0,A);gr.addColorStop(.6,B);gr.addColorStop(1,'transparent');
   g.globalAlpha=.92;g.fillStyle=gr;g.beginPath();l.concat(r).forEach((q,n)=>n?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1]));g.closePath();g.fill();}
  if(k<1){g.shadowColor=A;g.shadowBlur=18;dot(head[0],head[1],7,'#fff',1);g.shadowBlur=0;
   dust.push({x:head[0],y:head[1],vx:(Math.random()-.5)*70,vy:(Math.random()-.5)*70,l:1});}
  for(const p of dust){p.l-=dt*2.2;p.x+=p.vx*dt;p.y+=p.vy*dt;dot(p.x,p.y,2.4*p.l,B,p.l);}
  if(k>=1){if(!hit){hit=true;done&&done(A);}const u=Math.min(1,(k-1)/.8),e=1-Math.pow(1-u,3);
   g.globalAlpha=1-u;g.strokeStyle=A;g.lineWidth=2.5*(1-u)+.3;g.beginPath();g.arc(x1,y1,8+34*e,0,6.2832);g.stroke();}
  if(k<1.8)requestAnimationFrame(step);else L.remove();
 };
 requestAnimationFrame(step);
}
const look=(p)=>{const o=center(orb);orb.style.setProperty('--lx',Math.max(-1,Math.min(1,(p.x-o.x)/120)).toFixed(2));
 orb.style.setProperty('--ly',Math.max(-1,Math.min(1,(p.y-o.y)/120)).toFixed(2));
 setTimeout(()=>{orb.style.setProperty('--lx',0);orb.style.setProperty('--ly',0);},600);};
const gulp=()=>{kick('q',-4.2);kick('y',70);kick('a',260);
 eyes().forEach(b=>b.animate([{scale:'1 1'},{scale:'1.35 .2',offset:.3},{scale:'1 1'}],{duration:420,easing:'ease-out'}));};
function sent(){S.c[2]=0;const btn=panel.querySelector('.obot-send');if(!btn||!shown(btn)||!shown(orb))return;
 const from=center(btn);look(from);kick('y',-55);comet(from,center(orb),gulp);}
function reply(msg){if(!msg.isConnected||!shown(msg)||!shown(orb))return;
 const r=msg.getBoundingClientRect(),to={x:getComputedStyle(msg).direction==='rtl'?r.right-22:r.left+22,y:Math.min(r.top+18,innerHeight-40)};
 kick('q',3.2);kick('y',-80);kick('r',to.x<center(orb).x?-70:70);look(to);
 comet(center(orb),to,A=>msg.animate([{boxShadow:`0 0 0 0 ${A}`},{boxShadow:`0 0 26px -3px ${A}`,offset:.3},{boxShadow:'0 0 0 0 transparent'}],{duration:900,easing:'ease-out'}));}
let ready=false;setTimeout(()=>ready=true,1500);
new MutationObserver(list=>{
 if(!ready||window.__oxRestoring||calm()||!panel.classList.contains('active'))return;
 const added=list.flatMap(m=>[...m.addedNodes]).filter(n=>n.nodeType===1&&n.classList.contains('obot-msg')&&!n.classList.contains('obot-dots'));
 if(!added.length||added.length>2)return; /* bulk inserts are chat switches */
 for(const n of added){if(n.classList.contains('me'))sent();else if(n.classList.contains('bot'))setTimeout(()=>reply(n),120);}
}).observe(log,{childList:true});

/* ── charge ring: fills smoothly as you type ── */
orb.insertAdjacentHTML('beforeend','<svg class="oxm-charge" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="37" pathLength="100"/></svg>');
const meter=orb.querySelector('.oxm-charge');let shownC=-1;
css.textContent+=`#botPanel .oxm-charge{position:absolute;inset:-8px;width:calc(100% + 16px);height:calc(100% + 16px);pointer-events:none;rotate:-90deg;overflow:visible;opacity:0}
#botPanel .oxm-charge circle{fill:none;stroke:var(--a);stroke-width:3;stroke-linecap:round;stroke-dasharray:100;filter:drop-shadow(0 0 4px var(--a))}`;
function charge(){const v=Math.max(0,Math.min(100,S.c[0]));if(Math.abs(v-shownC)<.1)return;shownC=v;
 meter.style.opacity=Math.min(1,v/8);meter.firstChild.style.strokeDashoffset=100-v;}
panel.addEventListener('input',e=>{if(e.target.tagName==='TEXTAREA'){S.c[2]=Math.min(100,e.target.value.length*3);wake();}});

/* ── tap anywhere: soft ripple, and the robot looks there ── */
panel.addEventListener('pointerdown',e=>{if(calm()||e.target.closest('button,textarea,a,.obot-orb'))return;
 look({x:e.clientX,y:e.clientY});kick('r',e.clientX<center(orb).x?-45:45);
 const{L,x,y}=layer(),i=document.createElement('i');i.style.cssText=`width:36px;height:36px;margin:-18px;border:1.5px solid ${tone()[0]}`;L.append(i);
 const p=`translate(${e.clientX-x}px,${e.clientY-y}px)`;
 i.animate([{transform:p+' scale(.2)',opacity:.9},{transform:p+' scale(1.6)',opacity:0}],{duration:620,easing:'cubic-bezier(.16,1,.3,1)',fill:'both'}).onfinish=()=>L.remove();},{passive:true});

/* ── double tap: SVG fireworks with gravity ── */
function party(){const{L,x,y}=layer(),c=center(orb),A=window.__oxArt,names=['spark','heart','note','spark','confetti','bolt'];
 for(let n=0;n<22;n++){const i=document.createElement('i'),sz=12+Math.random()*10;i.innerHTML=A?A.svg(names[n%names.length],sz):'';
  i.style.margin=-sz/2+'px';L.append(i);
  const vx=(Math.random()-.5)*330,vy=-50-Math.random()*140,spin=(Math.random()-.5)*540;
  i.animate(Array.from({length:21},(_,k)=>{const t=k/20*1.5;return{transform:`translate(${c.x-x+vx*t*(1-t*.18)}px,${c.y-y+vy*t+260*t*t}px) rotate(${spin*t}deg) scale(${Math.min(1,t*6)})`,opacity:k<13?1:(20-k)/7};}),
   {duration:1500,delay:n*9,fill:'both'});}
 setTimeout(()=>L.remove(),1900);kick('y',-190);kick('q',5);kick('a',320);}
let tapAt=0,downX=0,downY=0;
orb.addEventListener('pointerdown',e=>{downX=e.clientX;downY=e.clientY;});
orb.addEventListener('pointerup',e=>{if(calm()||Math.hypot(e.clientX-downX,e.clientY-downY)>8)return;
 if(e.timeStamp-tapAt<360){tapAt=0;party();}else tapAt=e.timeStamp;});

/* ── now and then a tiny planet circles the robot, passing behind it ── */
function moon(){
 if(!calm()&&!document.hidden&&panel.classList.contains('active')&&!orb.dataset.mood&&window.__oxArt){
  const e=document.createElement('span');e.innerHTML=window.__oxArt.svg('planet',15);
  e.style.cssText='position:absolute;left:50%;top:50%;width:15px;height:15px;margin:-7px;pointer-events:none';orb.append(e);
  e.animate(Array.from({length:49},(_,k)=>{const a=k/48*Math.PI*4-Math.PI/2,s=Math.sin(a);
   return{transform:`translate(${Math.cos(a)*42}px,${s*13}px) scale(${.85+s*.3})`,opacity:Math.min(1,k/5,(48-k)/5),zIndex:s>0?6:-1};}),
   {duration:5200}).onfinish=()=>e.remove();}
 setTimeout(moon,11000+Math.random()*9000);}
setTimeout(moon,4000);

new MutationObserver(wake).observe(panel,{attributes:true,attributeFilter:['class']});
document.addEventListener('visibilitychange',wake);
wake();
};
if(document.readyState==='complete')boot();else addEventListener('load',boot,{once:true});
})();