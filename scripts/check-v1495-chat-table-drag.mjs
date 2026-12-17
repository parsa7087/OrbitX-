import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile(new URL('../public/orbitx-chat-table-drag.js',import.meta.url),'utf8');
const shellCss=await readFile(new URL('../public/orbitx-v1495-parts/part-002.txt',import.meta.url),'utf8');
assert.match(shellCss,/body\{display:block;height:auto;overflow-x:clip;overflow-y:visible;place-items:initial;touch-action:pan-x pan-y pinch-zoom;/,'body ancestor must allow horizontal panning for nested chat tables');

const win=Object.create(null),pan=Object.create(null),rootClasses=new Set();
let css='';
const panel={dataset:{},addEventListener(t,f){pan[t]=f;},contains(el){return !!el&&el.owner===this;},querySelector(){return null;},querySelectorAll(){return[];}};
const document={
 documentElement:{classList:{contains:n=>rootClasses.has(n)}},
 head:{appendChild(el){css=el.textContent;}},
 getElementById:id=>id==='botPanel'?panel:null,
 createElement:()=>({id:'',textContent:''})
};
vm.runInNewContext(source,{document,window:{},Math,
 addEventListener(t,f){win[t]=f;},requestAnimationFrame(f){f();return 0;},
 MutationObserver:class{observe(){}},getComputedStyle:()=>({overflowX:'auto'})});

function viewport(scrollWidth=720,clientWidth=360){
 const classes=new Set();
 const v={owner:panel,scrollWidth,clientWidth,scrollLeft:0,parentElement:null,
  classList:{contains:n=>classes.has(n),add:n=>classes.add(n),remove:n=>classes.delete(n)}};
 v.closest=s=>s==='button'?null:v;return v;
}
function touch(type,v,x,y){
 let prevented=false,stopped=false;
 win[type]({target:v,touches:[{clientX:x,clientY:y}],cancelable:true,
  preventDefault(){prevented=true;},stopImmediatePropagation(){stopped=true;}});
 return{prevented,stopped};
}

// Normal chat: CSS opts scroll regions back into native horizontal panning.
assert.match(css,/touch-action:pan-x pan-y pinch-zoom!important/);
let v=viewport();
touch('touchstart',v,240,100);
assert.equal(touch('touchmove',v,120,102).prevented,false,'native touch scrolling must not be blocked');
touch('touchend',v,120,102);

// Keyboard open: horizontal gestures are handled in JS.
rootClasses.add('obot-kb');
v=viewport();
touch('touchstart',v,240,100);
let r=touch('touchmove',v,120,103);
assert.ok(r.prevented&&r.stopped);
assert.equal(v.scrollLeft,120,'LTR: finger left reveals content on the right');
touch('touchend',v,120,103);
assert.equal(v.classList.contains('ox-chat-dragging'),false);

v=viewport();
touch('touchstart',v,120,100);
touch('touchmove',v,240,102);
assert.equal(v.scrollLeft,-120,'RTL: finger right reveals content on the left');
touch('touchend',v,240,102);

v=viewport();
touch('touchstart',v,240,100);
r=touch('touchmove',v,238,45);
assert.ok(!r.prevented&&!r.stopped,'vertical gestures belong to the chat log');
assert.equal(v.scrollLeft,0);
touch('touchend',v,238,45);

v=viewport(360,360);
touch('touchstart',v,240,100);
assert.equal(touch('touchmove',v,120,100).prevented,false,'no overflow, no capture');
touch('touchend',v,120,100);

// Mouse drag.
v=viewport();
pan.pointerdown({pointerType:'mouse',button:0,target:v,clientX:240,clientY:100});
win.pointermove({pointerType:'mouse',clientX:140,clientY:101,cancelable:true,preventDefault(){}});
assert.equal(v.scrollLeft,100);
win.pointerup({});
assert.equal(v.classList.contains('ox-chat-dragging'),false);

console.log('ORBIT X v1495 chat scroll checks passed: native touch, keyboard-open drag LTR/RTL, vertical preservation, no-overflow, mouse drag.');