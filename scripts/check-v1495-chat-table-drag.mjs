import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile(new URL('../public/orbitx-chat-table-drag.js',import.meta.url),'utf8');
const listeners=Object.create(null),panel={dataset:{},addEventListener(type,fn){listeners[type]=fn;},contains(el){return el&&el.owner===this;}};
const document={documentElement:{clientWidth:360},head:{appendChild(){}},getElementById(id){return id==='botPanel'?panel:null;},createElement(){return{id:'',textContent:''};}};
const context={document,window:{innerWidth:360},getComputedStyle(el){return{direction:el.direction||'ltr'};},Array,Math,Number};
vm.runInNewContext(source,context);
function viewport({direction='ltr',scrollWidth=720,clientWidth=360,columns=5,kind='table'}={}){
 const classes=new Set(),table={style:{},rows:Array.from({length:2},()=>({cells:Array.from({length:columns},()=>({}))}))};
 const v={owner:panel,direction,scrollWidth,clientWidth,scrollLeft:0,table,captured:null,released:null,
  classList:{contains(n){return classes.has(n)||n==='ob-tbl'&&kind==='table';},add(n){classes.add(n);},remove(n){classes.delete(n);}},
  querySelector(s){return s==='table'?table:null;},setPointerCapture(id){this.captured=id;},releasePointerCapture(id){this.released=id;}};
 return v;
}
function fire(type,v,{id=1,x=240,y=100,cancelable=true,pointerType='touch',button=0}={}){
 let prevented=false;const event={pointerId:id,isPrimary:true,pointerType,button,clientX:x,clientY:y,cancelable,target:{closest(){return v;}},preventDefault(){prevented=true;}};
 assert.equal(typeof listeners[type],'function','missing '+type+' handler');listeners[type](event);return prevented;
}
const ltr=viewport();fire('pointerdown',ltr);assert.equal(ltr.table.style.minWidth,'560px','five-column mobile tables must receive enough width to scroll');
assert.equal(fire('pointermove',ltr,{x:120,y:103}),true,'horizontal drag must suppress text selection');
assert.equal(ltr.scrollLeft,120,'LTR swipe must reveal the next columns');assert.equal(ltr.classList.contains('ox-chat-dragging'),true);
fire('pointerup',ltr,{x:120,y:103});assert.equal(ltr.classList.contains('ox-chat-dragging'),false);assert.equal(ltr.released,1);
const rtl=viewport({direction:'rtl'});fire('pointerdown',rtl,{id:2});fire('pointermove',rtl,{id:2,x:120,y:102});assert.equal(rtl.scrollLeft,-120,'RTL swipe must reveal columns in the correct direction');fire('pointerup',rtl,{id:2});
const vertical=viewport();fire('pointerdown',vertical,{id:3});fire('pointermove',vertical,{id:3,x:238,y:45});assert.equal(vertical.scrollLeft,0,'vertical page scrolling must not move the table');assert.equal(vertical.classList.contains('ox-chat-dragging'),false);
const narrow=viewport({scrollWidth:360,clientWidth:360,columns:2});fire('pointerdown',narrow,{id:4});assert.equal(narrow.captured,null,'tables without horizontal overflow must not capture pointers');
console.log('ORBIT X v1495 chat table drag checks passed: mobile width, LTR/RTL touch drag, vertical scroll preservation, and no-overflow handling.');
