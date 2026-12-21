import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import MarkdownIt from 'markdown-it';
import katex from 'katex';

const source=await readFile(new URL('../public/orbitx-message-renderer.js',import.meta.url),'utf8');
const latexAdapter=await readFile(new URL('../public/orbitx-latex-document-renderer.js',import.meta.url),'utf8');
const panelListeners=Object.create(null);
const panelClasses=new Set(['active']);
const panel={
 classList:{
  add(name){panelClasses.add(name);},
  remove(name){panelClasses.delete(name);},
  contains(name){return panelClasses.has(name);}
 },
 addEventListener(type,handler){panelListeners[type]=handler;},
 contains(){return true;}
};
const bodyClasses=new Set();
const document={
 readyState:'complete',
 body:{classList:{add(name){bodyClasses.add(name);},remove(name){bodyClasses.delete(name);}}},
 head:{appendChild(){}},
 querySelector(){return null;},
 getElementById(id){return id==='botPanel'?panel:null;},
 createElement(){return {rel:'',href:'',onload:null,onerror:null};},
 dispatchEvent(){},
 addEventListener(){}
};
const window={markdownit:MarkdownIt,katex,addEventListener(){}};
class MutationObserver{constructor(callback){this.callback=callback;}observe(){}}
vm.runInNewContext(latexAdapter,{window});
vm.runInNewContext(source,{window,document,MutationObserver,CustomEvent:class CustomEvent{constructor(type){this.type=type;}}});
await window.ORBITXMessageRenderer.retry();

const backslash = String.fromCharCode(92);
const escapedHashMath = '

function makeTestViewport(scrollWidth=820,clientWidth=360,kind='table'){
 let captured=null,released=null;const classes=new Set();
 const viewport={
  scrollWidth,clientWidth,scrollLeft:0,kind,
  classList:{add(name){classes.add(name);},remove(name){classes.delete(name);},contains(name){return classes.has(name);}},
  closest(selector){return selector==='.obot-msg.bot.ox-markdown'&&kind==='code'?{}:null;},
  setPointerCapture(id){captured=id;},releasePointerCapture(id){released=id;},
  get dragging(){return classes.has('ox-table-dragging')||classes.has('ox-code-dragging');},
  get classes(){return classes;},get captured(){return captured;},get released(){return released;}
 };return viewport;
}
function dispatchTablePointer(type,viewport,{pointerId=41,pointerType='touch',button=0,isPrimary=true,x=240,y=100,cancelable=true,kind=viewport.kind||'table'}={}){
 let prevented=false;const target={closest(selector){if(selector==='.ox-table-scroll'&&kind==='table')return viewport;if(selector==='pre'&&kind==='code')return viewport;return null;}};
 const event={pointerId,pointerType,button,isPrimary,clientX:x,clientY:y,target,cancelable,preventDefault(){prevented=true;}};
 const handler=panelListeners[type];assert.equal(typeof handler,'function','horizontal drag handler '+type+' must be attached to the chat panel');handler(event);return {prevented};
}
function render(raw){
 const el={
  dataset:{},
  innerHTML:'',
  textContent:'',
  classList:{add(){},remove(){},contains(){return false;}}
 };
 assert.equal(window.ORBITXMessageRenderer.render(el,raw),true);
 return el.innerHTML;
}
function hasKatex(html){return html.includes('class="katex"')&&!html.includes('class="katex-error"');}
const fence=String.fromCharCode(96).repeat(3);
const tick=String.fromCharCode(96);

const cases=[
 ['inline parentheses','Inline: \\(\\frac{a}{b}\\)'],
 ['bare TeX in a table cell','| Formula | Name |\n|---|---|\n| ( J^\\nu=F^{\\mu\\nu}D_{\\mu} ) | Maxwell |'],
 ['bare TeX Dirac-style equation in a table cell','| Formula |\n|---|\n| l(i\\gamma^{\\mu}\\nabla_{\\mu}-m)\\psi=0 |'],
 ['bare TeX fragment beside Persian prose','فرمول: \\gamma^{\\mu}\\nabla_{\\mu}=0 و توضیح فارسی.'],
 ['bare TeX with spacing command','(i\\gamma^{\\mu}\\nabla_{\\mu}-m\\, )\\psi=0'],

 ['bare TeX with ASCII minus and one-sided closing delimiter','| Formula |\n|---|\n| (+\\Lambda g_{\\mu\\nu}=\\frac{8\\pi G}{c^4}T_{\\mu\\nu}-\\frac12 g_{\\mu\\nu}R-R_{\\mu\\nu})\\) |'],
 ['bare TeX negative radical, differential and spacing commands','| Formula |\n|---|\n| \\mu_\\nu F^{\\mu\\nu},\\dfrac{1}{4}\\int d^{4}x,\\sqrt{-g}\\,R_{\\mu\\nu} |'],
 ['bare TeX with escaped close before remaining formula','| Formula |\n|---|\n| \\sigma\\sqrt{T-t}\\)> C(S,t)=SN(d_1)-Ke^{-r(T-t)}N(d_2) |'],

 ['complex operatorname and wedge arguments in table cell','| Formula |\n|---|\n| \\operatorname{index}(D)=\\int_M\\hat{A}(T(M))\\wedge\\operatorname{ch}(E) |'],
 ['Chern-Simons formula with nested operator groups','| Formula |\n|---|\n| 4\\pi\\int_M\\operatorname{Tr}(\\bigl(A\\wedge dA+\\dfrac{2}{3}A\\wedge A\\wedge A\\bigr)=S_{CS} |'],
 ['complex string formula with HTML break artifact','| Formula |\n|---|\n| \\partial_t X^\\mu=\\dfrac{T}{2}\\int d^2\\sigma,\\sqrt{-h}\\,h^{ab}\\partial_aX^\\mu\\partial_bX_\\mu <br> C(S,t)=SN(d_1)-Ke^{-r(T-t)}N(d_2) |'],
 ['inline dollar','Inline: $x^2+1$'],
 ['display brackets','\\[\n\\int_0^1 x^2\\,dx\n\\]'],
 ['double-escaped inline delimiters','Inline: \\\\(x^2+1\\\\)'],
 ['latex fenced block',fence+'latex\n\\frac{1}{2}+\\sqrt{3}\n'+fence],
 ['latex fence with display delimiters',fence+'latex\n$$\n\\int_0^1 x^2\\,dx\n$$\n'+fence],
 ['latex fence with equation environment',fence+'tex\n\\begin{equation}\nx^2+y^2=z^2\n\\end{equation}\n'+fence],
 ['math fenced block',fence+'math\n\\sum_{i=1}^{n} i\n'+fence],
 ['unlabelled equation fence',fence+'\n\\frac{a+b}{c}=x^2\n'+fence],
 ['aligned environment','\\begin{align*}\na&=b+c\\\\\nd&=e+f\n\\end{align*}'],
 ['formula in Persian prose','نتیجه برابر است با \\(x^2+2x+1=(x+1)^2\\) و تمام.'],
 ['double-dollar formula inside unordered list','- قانون گاوس: $\\nabla \\cdot \\mathbf{E}=\\frac{\\rho}{\\epsilon_0}$\n- قانون مغناطیس: $\\nabla \\cdot \\mathbf{B}=0$'],
 ['multiple formulas inside Persian RTL list','- میدان الکتریکی $\\mathbf{E}=\\frac{\\rho}{\\epsilon_0}$ (قانون گاوس)\n- میدان مغناطیسی $\\mathbf{B}=0$ (قانون گاوس مغناطیس)'],
 ['inline math inside ordered list','1. مقدار انرژی $E=mc^2$ است.\n2. انتگرال $\\int_0^1 x^2\\,dx=\\frac13$ است.'],
 ['inline math beside Persian punctuation','پاسخ: $\\frac{a+b}{c}$، سپس توضیح فارسی ادامه دارد.'],
 ['math inside markdown table','| متغیر | مقدار |\n|---|---|\n| x | $x^2$ |\n| y | \\(\\frac{1}{y}\\) |'],
 ['inline double-dollar with surrounding Persian text','نتیجهٔ نهایی: $$\\sum_{i=1}^{n}i=\\frac{n(n+1)}{2}$$ و تمام.'],
 ['nested superscript and subscript groups','توان: x^{\\frac{a}{b+1}} و اندیس y_{i+1}.'],
 ['alignat multi-line environment','\\begin{alignat}{2}\nx &= y & u &= v \\\\\np &= q & r &= s\n\\end{alignat}'],
 ['nested matrix in display math','\\[\\begin{aligned}A&=\\begin{bmatrix}1&0\\\\0&1\\end{bmatrix}\\\\x&=y\\end{aligned}\\]'],
 ['equation with label and nonumber','\\begin{equation}x^2+y^2=z^2\\label{eq:test}\\nonumber\\end{equation}']
];
for(const [name,input] of cases){
 const html=render(input);
 assert.ok(hasKatex(html),name+' should render with KaTeX; output was: '+html.slice(0,400));
}
const proseWithTexWord=render('Use \\gamma to denote a symbol in the next equation.'); 
assert.ok(!hasKatex(proseWithTexWord),'ordinary prose after a TeX symbol must not be swallowed into an invalid math fragment.');
const currencyMarkup=render('Prices are $5 and $7.');
assert.ok(!hasKatex(currencyMarkup),'currency values must not be interpreted as inline mathematics.');
const shortWordMarkup=render('These are $of$ and $in$ ordinary prose.');
assert.ok(!hasKatex(shortWordMarkup),'short ordinary words must not be classified as inline mathematics.');
const shortSymbolMarkup=render('The variables $dx$ and $xy$ are mathematical.');
assert.ok((shortSymbolMarkup.match(/class="katex"/g)||[]).length>=2,'common two-letter mathematical symbols must still be detected.');
const macrosInOneMessage=render('$\\gdef\\RR{\\mathbb{R}}$ سپس $\\RR$.');
assert.ok((macrosInOneMessage.match(/class="katex"/g)||[]).length>=2,'KaTeX macros must remain available inside their own message.');
const macrosDoNotLeak=render('The macro $\\RR$ is not defined in this separate message.');
assert.ok(macrosDoNotLeak.includes('class="ox-math-unparsed"'),'macros must not leak between separate assistant messages.');
const fullLatexDocument = [
'\\documentclass{article}',
'\\usepackage[table,xcdraw]{xcolor}',
'\\begin{document}',
'\\begin{table}[h]',
'\\centering',
'\\caption{مجموعه‌ای از فرمول‌های مهم ریاضی}',
'\\label{tab:math_formulas_collection}',
'\\begin{tabular}{|llll|}',
'\\toprule',
'\\textbf{حوزه} & \\textbf{نام فرمول} & \\textbf{فرمول ریاضی} & \\textbf{کاربرد} \\\\',
'\\midrule',
'هندسه & مساحت دایره & \\( A = \\pi r^{2} \\) & محاسبه مساحت فضای دایره \\\\',
'هندسه & قضیه فیثاغورس & \\( a^{2}+b^{2}=c^{2} \\) & مثلث قائم‌الزاویه \\\\',
'حسابان & مشتق توان & \\( \\frac{d}{dx}x^{n}=nx^{n-1} \\) & نرخ تغییرات \\\\',
'\\bottomrule',
'\\end{tabular}',
'\\end{table}',
'\\end{document}'
].join('\n');
const fullDocumentHtml=render(fullLatexDocument);
assert.ok(fullDocumentHtml.includes('class="ox-table-scroll"'),'full LaTeX table must become a scrollable HTML table');
assert.ok(fullDocumentHtml.includes('<table>')&&fullDocumentHtml.includes('<th>'),'full LaTeX tabular must create semantic table markup');
const renderedMathCount=(fullDocumentHtml.match(/class="katex"/g)||[]).length;
assert.ok(renderedMathCount>=3,'all formulas inside LaTeX table cells must render through KaTeX; found '+renderedMathCount);
assert.ok(!fullDocumentHtml.includes('\\begin{document}')&&!fullDocumentHtml.includes('\\usepackage'),'LaTeX document wrappers and preamble must not leak into the answer');
assert.ok((fullDocumentHtml.match(/<td>/g)||[]).length>=8,'all rows and columns in the LaTeX table must be retained');
const rawLatexFence=render(fence+'text\n'+fullLatexDocument+'\n'+fence);
assert.ok(rawLatexFence.includes('<pre><code class="language-text">')&&rawLatexFence.includes('\\begin{document}'),'fenced source code must remain literal and must not be interpreted as a document');

const mixedLatexDocument = [
'\\documentclass{article}',
'\\usepackage{amsmath}',
'\\begin{document}',
'متن فارسی پیش از کد.',
fence+'javascript',
'const example = "code sample";',
fence,
'\\begin{equation}x^2+y^2=z^2\\label{eq:pythagoras}\\end{equation}',
'\\begin{align*}',
'a &= b+c \\\\',
'd &= e+f',
'\\end{align*}',
'\\begin{alignat}{2}',
'x &= y & u &= v \\\\',
'p &= q & r &= s',
'\\end{alignat}',
'\\begin{table}[h]',
'\\caption{جدول ترکیبی}',
'\\begin{tabular}{lc}',
'\\textbf{نماد} & \\textbf{فرمول} \\\\',
'x & $x^2+1$ \\\\',
'y & $1/y$',
'\\end{tabular}',
'\\end{table}',
'\\end{document}'
].join('\n');
const mixedDocumentHtml=render(mixedLatexDocument);
assert.ok(mixedDocumentHtml.includes('<pre><code class="language-javascript">'),'JavaScript fences inside full LaTeX documents must remain literal code.');
assert.ok(mixedDocumentHtml.includes('const example ='),'the preserved code fence must keep its source text.');
assert.ok(!mixedDocumentHtml.includes('\\begin{document}')&&!mixedDocumentHtml.includes('\\usepackage'),'document preamble and wrappers must be removed even when code fences are present.');
assert.ok(!mixedDocumentHtml.includes('\\begin{equation}')&&!mixedDocumentHtml.includes('\\begin{alignat}'),'supported display-math environment wrappers must not leak into rendered output.');
assert.ok((mixedDocumentHtml.match(/class="katex"/g)||[]).length>=4,'equation, align, alignat and table-cell formulas must all render through KaTeX.');
assert.ok(mixedDocumentHtml.includes('class="ox-table-scroll"'),'a table after a code fence and display equations must remain horizontally scrollable.');
assert.ok((mixedDocumentHtml.match(/<td>/g)||[]).length>=2,'all table data cells must be retained after mixed-document preprocessing.');

const inlineCodeEnvironment=render('Literal command: '+tick+'\\begin{equation}x^2\\end{equation}'+tick);
assert.ok(inlineCodeEnvironment.includes('<code>')&&!hasKatex(inlineCodeEnvironment),'LaTeX-looking inline code must not be interpreted as math.');

const code=render(fence+'javascript\nconst value = x => x * x;\n'+fence);
assert.ok(code.includes('<pre><code class="language-javascript">'),'javascript code fences must stay code');
const inlineCode=render('Use '+tick+'\\frac{a}{b}'+tick+' as literal code.');
assert.ok(inlineCode.includes('<code>'),'inline code must remain literal code');
const prose=render('A normal square bracket [not math] should stay prose.');
const dragViewport=makeTestViewport();
dispatchTablePointer('pointerdown',dragViewport,{x:240,y:100});
const horizontalMove=dispatchTablePointer('pointermove',dragViewport,{x:150,y:105});
assert.equal(dragViewport.scrollLeft,90,'a horizontal touch drag must move the table viewport.');
assert.equal(horizontalMove.prevented,true,'a recognized horizontal drag must prevent accidental text selection.');
assert.equal(dragViewport.dragging,true,'the table must enter its dragging state after the movement threshold.');
dispatchTablePointer('pointerup',dragViewport,{x:150,y:105});
assert.equal(dragViewport.dragging,false,'pointerup must clear the dragging state.');
assert.equal(dragViewport.released,41,'pointerup must release pointer capture.');

const verticalViewport=makeTestViewport();
dispatchTablePointer('pointerdown',verticalViewport,{x:240,y:100,pointerId:42});
dispatchTablePointer('pointermove',verticalViewport,{x:237,y:55,pointerId:42});
assert.equal(verticalViewport.scrollLeft,0,'a vertical gesture must not move the table horizontally.');
assert.equal(verticalViewport.dragging,false,'a vertical gesture must not activate table dragging.');
dispatchTablePointer('pointercancel',verticalViewport,{pointerId:42});

const narrowViewport=makeTestViewport(320,360);
dispatchTablePointer('pointerdown',narrowViewport,{pointerId:43});
dispatchTablePointer('pointermove',narrowViewport,{x:120,y:100,pointerId:43});
assert.equal(narrowViewport.scrollLeft,0,'a table without horizontal overflow must not be dragged.');

const tableScrollHtml=render('| ستون اول | ستون دوم |\n|---|---|\n| مقدار یک | مقدار دو |');
assert.ok(tableScrollHtml.includes('class="ox-table-scroll"')&&tableScrollHtml.includes('tabindex="0"'),'Markdown tables must be placed in a keyboard-focusable horizontal scroll region.');
const rendererCss=await readFile(new URL('../public/orbitx-message-renderer.css',import.meta.url),'utf8');
assert.ok(rendererCss.includes('touch-action:pan-y pinch-zoom!important')&&rendererCss.includes('cursor:grab')&&rendererCss.includes('width:max-content!important'),'table CSS must preserve vertical page panning while allowing the JavaScript horizontal-drag fallback.');
assert.ok(rendererCss.includes('pre.ox-code-dragging')&&rendererCss.includes('touch-action:pan-y pinch-zoom!important'),'code fences must preserve vertical page panning and expose a touch-drag state.');
assert.ok(!prose.includes('class="katex"'),'ordinary bracket prose must not become math');
const listHtml=render('- قانون گاوس: $\\nabla \\cdot \\mathbf{E}=\\frac{\\rho}{\\epsilon_0}$\n- قانون مغناطیس: $\\nabla \\cdot \\mathbf{B}=0$');
assert.ok((listHtml.match(/class=\"katex\"/g)||[]).length>=2,'both formulas in a Markdown list must render independently');

const codeViewport=makeTestViewport(1120,360,'code');
dispatchTablePointer('pointerdown',codeViewport,{pointerId:44,x:240,y:100,kind:'code'});
const codeHorizontalMove=dispatchTablePointer('pointermove',codeViewport,{pointerId:44,x:120,y:104,kind:'code'});
assert.equal(codeViewport.scrollLeft,120,'a horizontal touch drag must move a wide code block.');
assert.equal(codeHorizontalMove.prevented,true,'a recognized code drag must prevent accidental selection.');
assert.equal(codeViewport.classes.has('ox-code-dragging'),true,'a code block must enter its dragging state.');
dispatchTablePointer('pointerup',codeViewport,{pointerId:44,kind:'code'});
assert.equal(codeViewport.classes.has('ox-code-dragging'),false,'pointerup must clear the code dragging state.');
assert.equal(codeViewport.released,44,'code pointer capture must be released.');

function makeStaleMessage(raw){
 let html='',plain=raw,nodes=[];const classes=new Set(['ox-markdown']);
 const el={
  dataset:{orbitRaw:raw,orbitxRendered:'1',orbitxRenderedRaw:raw,orbitxRenderState:'ready'},
  matches(selector){return selector==='#botPanel .obot-msg.bot';},querySelectorAll(){return[];},
  querySelector(selector){
   if(selector==='pre > code')return /<pre>\s*<code/.test(html)?{}:null;
   if(selector==='.ox-table-scroll table')return /class="ox-table-scroll"[\s\S]*?<table>/.test(html)?{}:null;
   if(selector==='.katex,.ox-math-unparsed')return /class="katex"|class="ox-math-unparsed"/.test(html)?{}:null;
   return null;
  },
  classList:{add(name){classes.add(name);},remove(name){classes.delete(name);},contains(name){return classes.has(name);}},
  get childNodes(){return nodes;},get children(){return nodes;},
  get innerHTML(){return html;},set innerHTML(value){html=String(value);plain=html.replace(/<[^>]*>/g,'');nodes=html?[{}]:[];},
  get textContent(){return plain;},set textContent(value){plain=String(value);html='';nodes=[{}];}
 };
 return el;
}
const restoredCodeSource=fence+'javascript\nconst total = values.reduce((a,b)=>a+b,0);\n'+fence;
const restoredCode=makeStaleMessage(restoredCodeSource);
restoredCode.textContent=restoredCodeSource;
assert.equal(window.ORBITXMessageRenderer.scan(restoredCode),1,'a stale rendered flag must not block code-block restoration.');
assert.ok(restoredCode.innerHTML.includes('<pre><code'),'a restored code fence must return to formatted code markup.');
const dollar=String.fromCharCode(36);
const restoredTableSource='| name | value |\n|---|---|\n| x | '+dollar+'x^2'+dollar+' |';
const restoredTable=makeStaleMessage(restoredTableSource);
restoredTable.textContent=restoredTableSource;
assert.equal(window.ORBITXMessageRenderer.scan(restoredTable),1,'a stale rendered flag must not block table restoration.');
assert.ok(restoredTable.innerHTML.includes('class="ox-table-scroll"'),'a restored Markdown table must regain its scroll wrapper.');
const restoredMathSource='Formula: '+dollar+'x^2+1'+dollar;
const restoredMath=makeStaleMessage(restoredMathSource);
restoredMath.textContent=restoredMathSource;
assert.equal(window.ORBITXMessageRenderer.scan(restoredMath),1,'a stale rendered flag must not block formula restoration.');
assert.ok(restoredMath.innerHTML.includes('class="katex"'),'a restored formula must regain KaTeX markup.');

console.log('Advanced math renderer regression checks passed: '+cases.length+' math cases, currency disambiguation, message-scoped macros, table/code touch drag, stale-DOM recovery, and code/prose preservation.');

// Regression suite includes nested command-argument parsing cases.
 + (backslash + '#').repeat(3000) + '

function makeTestViewport(scrollWidth=820,clientWidth=360,kind='table'){
 let captured=null,released=null;const classes=new Set();
 const viewport={
  scrollWidth,clientWidth,scrollLeft:0,kind,
  classList:{add(name){classes.add(name);},remove(name){classes.delete(name);},contains(name){return classes.has(name);}},
  closest(selector){return selector==='.obot-msg.bot.ox-markdown'&&kind==='code'?{}:null;},
  setPointerCapture(id){captured=id;},releasePointerCapture(id){released=id;},
  get dragging(){return classes.has('ox-table-dragging')||classes.has('ox-code-dragging');},
  get classes(){return classes;},get captured(){return captured;},get released(){return released;}
 };return viewport;
}
function dispatchTablePointer(type,viewport,{pointerId=41,pointerType='touch',button=0,isPrimary=true,x=240,y=100,cancelable=true,kind=viewport.kind||'table'}={}){
 let prevented=false;const target={closest(selector){if(selector==='.ox-table-scroll'&&kind==='table')return viewport;if(selector==='pre'&&kind==='code')return viewport;return null;}};
 const event={pointerId,pointerType,button,isPrimary,clientX:x,clientY:y,target,cancelable,preventDefault(){prevented=true;}};
 const handler=panelListeners[type];assert.equal(typeof handler,'function','horizontal drag handler '+type+' must be attached to the chat panel');handler(event);return {prevented};
}
function render(raw){
 const el={
  dataset:{},
  innerHTML:'',
  textContent:'',
  classList:{add(){},remove(){},contains(){return false;}}
 };
 assert.equal(window.ORBITXMessageRenderer.render(el,raw),true);
 return el.innerHTML;
}
function hasKatex(html){return html.includes('class="katex"')&&!html.includes('class="katex-error"');}
const fence=String.fromCharCode(96).repeat(3);
const tick=String.fromCharCode(96);

const cases=[
 ['inline parentheses','Inline: \\(\\frac{a}{b}\\)'],
 ['bare TeX in a table cell','| Formula | Name |\n|---|---|\n| ( J^\\nu=F^{\\mu\\nu}D_{\\mu} ) | Maxwell |'],
 ['bare TeX Dirac-style equation in a table cell','| Formula |\n|---|\n| l(i\\gamma^{\\mu}\\nabla_{\\mu}-m)\\psi=0 |'],
 ['bare TeX fragment beside Persian prose','فرمول: \\gamma^{\\mu}\\nabla_{\\mu}=0 و توضیح فارسی.'],
 ['bare TeX with spacing command','(i\\gamma^{\\mu}\\nabla_{\\mu}-m\\, )\\psi=0'],

 ['bare TeX with ASCII minus and one-sided closing delimiter','| Formula |\n|---|\n| (+\\Lambda g_{\\mu\\nu}=\\frac{8\\pi G}{c^4}T_{\\mu\\nu}-\\frac12 g_{\\mu\\nu}R-R_{\\mu\\nu})\\) |'],
 ['bare TeX negative radical, differential and spacing commands','| Formula |\n|---|\n| \\mu_\\nu F^{\\mu\\nu},\\dfrac{1}{4}\\int d^{4}x,\\sqrt{-g}\\,R_{\\mu\\nu} |'],
 ['bare TeX with escaped close before remaining formula','| Formula |\n|---|\n| \\sigma\\sqrt{T-t}\\)> C(S,t)=SN(d_1)-Ke^{-r(T-t)}N(d_2) |'],

 ['complex operatorname and wedge arguments in table cell','| Formula |\n|---|\n| \\operatorname{index}(D)=\\int_M\\hat{A}(T(M))\\wedge\\operatorname{ch}(E) |'],
 ['Chern-Simons formula with nested operator groups','| Formula |\n|---|\n| 4\\pi\\int_M\\operatorname{Tr}(\\bigl(A\\wedge dA+\\dfrac{2}{3}A\\wedge A\\wedge A\\bigr)=S_{CS} |'],
 ['complex string formula with HTML break artifact','| Formula |\n|---|\n| \\partial_t X^\\mu=\\dfrac{T}{2}\\int d^2\\sigma,\\sqrt{-h}\\,h^{ab}\\partial_aX^\\mu\\partial_bX_\\mu <br> C(S,t)=SN(d_1)-Ke^{-r(T-t)}N(d_2) |'],
 ['inline dollar','Inline: $x^2+1$'],
 ['display brackets','\\[\n\\int_0^1 x^2\\,dx\n\\]'],
 ['double-escaped inline delimiters','Inline: \\\\(x^2+1\\\\)'],
 ['latex fenced block',fence+'latex\n\\frac{1}{2}+\\sqrt{3}\n'+fence],
 ['latex fence with display delimiters',fence+'latex\n$$\n\\int_0^1 x^2\\,dx\n$$\n'+fence],
 ['latex fence with equation environment',fence+'tex\n\\begin{equation}\nx^2+y^2=z^2\n\\end{equation}\n'+fence],
 ['math fenced block',fence+'math\n\\sum_{i=1}^{n} i\n'+fence],
 ['unlabelled equation fence',fence+'\n\\frac{a+b}{c}=x^2\n'+fence],
 ['aligned environment','\\begin{align*}\na&=b+c\\\\\nd&=e+f\n\\end{align*}'],
 ['formula in Persian prose','نتیجه برابر است با \\(x^2+2x+1=(x+1)^2\\) و تمام.'],
 ['double-dollar formula inside unordered list','- قانون گاوس: $\\nabla \\cdot \\mathbf{E}=\\frac{\\rho}{\\epsilon_0}$\n- قانون مغناطیس: $\\nabla \\cdot \\mathbf{B}=0$'],
 ['multiple formulas inside Persian RTL list','- میدان الکتریکی $\\mathbf{E}=\\frac{\\rho}{\\epsilon_0}$ (قانون گاوس)\n- میدان مغناطیسی $\\mathbf{B}=0$ (قانون گاوس مغناطیس)'],
 ['inline math inside ordered list','1. مقدار انرژی $E=mc^2$ است.\n2. انتگرال $\\int_0^1 x^2\\,dx=\\frac13$ است.'],
 ['inline math beside Persian punctuation','پاسخ: $\\frac{a+b}{c}$، سپس توضیح فارسی ادامه دارد.'],
 ['math inside markdown table','| متغیر | مقدار |\n|---|---|\n| x | $x^2$ |\n| y | \\(\\frac{1}{y}\\) |'],
 ['inline double-dollar with surrounding Persian text','نتیجهٔ نهایی: $$\\sum_{i=1}^{n}i=\\frac{n(n+1)}{2}$$ و تمام.'],
 ['nested superscript and subscript groups','توان: x^{\\frac{a}{b+1}} و اندیس y_{i+1}.'],
 ['alignat multi-line environment','\\begin{alignat}{2}\nx &= y & u &= v \\\\\np &= q & r &= s\n\\end{alignat}'],
 ['nested matrix in display math','\\[\\begin{aligned}A&=\\begin{bmatrix}1&0\\\\0&1\\end{bmatrix}\\\\x&=y\\end{aligned}\\]'],
 ['equation with label and nonumber','\\begin{equation}x^2+y^2=z^2\\label{eq:test}\\nonumber\\end{equation}']
];
for(const [name,input] of cases){
 const html=render(input);
 assert.ok(hasKatex(html),name+' should render with KaTeX; output was: '+html.slice(0,400));
}
const proseWithTexWord=render('Use \\gamma to denote a symbol in the next equation.'); 
assert.ok(!hasKatex(proseWithTexWord),'ordinary prose after a TeX symbol must not be swallowed into an invalid math fragment.');
const currencyMarkup=render('Prices are $5 and $7.');
assert.ok(!hasKatex(currencyMarkup),'currency values must not be interpreted as inline mathematics.');
const shortWordMarkup=render('These are $of$ and $in$ ordinary prose.');
assert.ok(!hasKatex(shortWordMarkup),'short ordinary words must not be classified as inline mathematics.');
const shortSymbolMarkup=render('The variables $dx$ and $xy$ are mathematical.');
assert.ok((shortSymbolMarkup.match(/class="katex"/g)||[]).length>=2,'common two-letter mathematical symbols must still be detected.');
const macrosInOneMessage=render('$\\gdef\\RR{\\mathbb{R}}$ سپس $\\RR$.');
assert.ok((macrosInOneMessage.match(/class="katex"/g)||[]).length>=2,'KaTeX macros must remain available inside their own message.');
const macrosDoNotLeak=render('The macro $\\RR$ is not defined in this separate message.');
assert.ok(macrosDoNotLeak.includes('class="ox-math-unparsed"'),'macros must not leak between separate assistant messages.');
const fullLatexDocument = [
'\\documentclass{article}',
'\\usepackage[table,xcdraw]{xcolor}',
'\\begin{document}',
'\\begin{table}[h]',
'\\centering',
'\\caption{مجموعه‌ای از فرمول‌های مهم ریاضی}',
'\\label{tab:math_formulas_collection}',
'\\begin{tabular}{|llll|}',
'\\toprule',
'\\textbf{حوزه} & \\textbf{نام فرمول} & \\textbf{فرمول ریاضی} & \\textbf{کاربرد} \\\\',
'\\midrule',
'هندسه & مساحت دایره & \\( A = \\pi r^{2} \\) & محاسبه مساحت فضای دایره \\\\',
'هندسه & قضیه فیثاغورس & \\( a^{2}+b^{2}=c^{2} \\) & مثلث قائم‌الزاویه \\\\',
'حسابان & مشتق توان & \\( \\frac{d}{dx}x^{n}=nx^{n-1} \\) & نرخ تغییرات \\\\',
'\\bottomrule',
'\\end{tabular}',
'\\end{table}',
'\\end{document}'
].join('\n');
const fullDocumentHtml=render(fullLatexDocument);
assert.ok(fullDocumentHtml.includes('class="ox-table-scroll"'),'full LaTeX table must become a scrollable HTML table');
assert.ok(fullDocumentHtml.includes('<table>')&&fullDocumentHtml.includes('<th>'),'full LaTeX tabular must create semantic table markup');
const renderedMathCount=(fullDocumentHtml.match(/class="katex"/g)||[]).length;
assert.ok(renderedMathCount>=3,'all formulas inside LaTeX table cells must render through KaTeX; found '+renderedMathCount);
assert.ok(!fullDocumentHtml.includes('\\begin{document}')&&!fullDocumentHtml.includes('\\usepackage'),'LaTeX document wrappers and preamble must not leak into the answer');
assert.ok((fullDocumentHtml.match(/<td>/g)||[]).length>=8,'all rows and columns in the LaTeX table must be retained');
const rawLatexFence=render(fence+'text\n'+fullLatexDocument+'\n'+fence);
assert.ok(rawLatexFence.includes('<pre><code class="language-text">')&&rawLatexFence.includes('\\begin{document}'),'fenced source code must remain literal and must not be interpreted as a document');

const mixedLatexDocument = [
'\\documentclass{article}',
'\\usepackage{amsmath}',
'\\begin{document}',
'متن فارسی پیش از کد.',
fence+'javascript',
'const example = "code sample";',
fence,
'\\begin{equation}x^2+y^2=z^2\\label{eq:pythagoras}\\end{equation}',
'\\begin{align*}',
'a &= b+c \\\\',
'd &= e+f',
'\\end{align*}',
'\\begin{alignat}{2}',
'x &= y & u &= v \\\\',
'p &= q & r &= s',
'\\end{alignat}',
'\\begin{table}[h]',
'\\caption{جدول ترکیبی}',
'\\begin{tabular}{lc}',
'\\textbf{نماد} & \\textbf{فرمول} \\\\',
'x & $x^2+1$ \\\\',
'y & $1/y$',
'\\end{tabular}',
'\\end{table}',
'\\end{document}'
].join('\n');
const mixedDocumentHtml=render(mixedLatexDocument);
assert.ok(mixedDocumentHtml.includes('<pre><code class="language-javascript">'),'JavaScript fences inside full LaTeX documents must remain literal code.');
assert.ok(mixedDocumentHtml.includes('const example ='),'the preserved code fence must keep its source text.');
assert.ok(!mixedDocumentHtml.includes('\\begin{document}')&&!mixedDocumentHtml.includes('\\usepackage'),'document preamble and wrappers must be removed even when code fences are present.');
assert.ok(!mixedDocumentHtml.includes('\\begin{equation}')&&!mixedDocumentHtml.includes('\\begin{alignat}'),'supported display-math environment wrappers must not leak into rendered output.');
assert.ok((mixedDocumentHtml.match(/class="katex"/g)||[]).length>=4,'equation, align, alignat and table-cell formulas must all render through KaTeX.');
assert.ok(mixedDocumentHtml.includes('class="ox-table-scroll"'),'a table after a code fence and display equations must remain horizontally scrollable.');
assert.ok((mixedDocumentHtml.match(/<td>/g)||[]).length>=2,'all table data cells must be retained after mixed-document preprocessing.');

const inlineCodeEnvironment=render('Literal command: '+tick+'\\begin{equation}x^2\\end{equation}'+tick);
assert.ok(inlineCodeEnvironment.includes('<code>')&&!hasKatex(inlineCodeEnvironment),'LaTeX-looking inline code must not be interpreted as math.');

const code=render(fence+'javascript\nconst value = x => x * x;\n'+fence);
assert.ok(code.includes('<pre><code class="language-javascript">'),'javascript code fences must stay code');
const inlineCode=render('Use '+tick+'\\frac{a}{b}'+tick+' as literal code.');
assert.ok(inlineCode.includes('<code>'),'inline code must remain literal code');
const prose=render('A normal square bracket [not math] should stay prose.');
const dragViewport=makeTestViewport();
dispatchTablePointer('pointerdown',dragViewport,{x:240,y:100});
const horizontalMove=dispatchTablePointer('pointermove',dragViewport,{x:150,y:105});
assert.equal(dragViewport.scrollLeft,90,'a horizontal touch drag must move the table viewport.');
assert.equal(horizontalMove.prevented,true,'a recognized horizontal drag must prevent accidental text selection.');
assert.equal(dragViewport.dragging,true,'the table must enter its dragging state after the movement threshold.');
dispatchTablePointer('pointerup',dragViewport,{x:150,y:105});
assert.equal(dragViewport.dragging,false,'pointerup must clear the dragging state.');
assert.equal(dragViewport.released,41,'pointerup must release pointer capture.');

const verticalViewport=makeTestViewport();
dispatchTablePointer('pointerdown',verticalViewport,{x:240,y:100,pointerId:42});
dispatchTablePointer('pointermove',verticalViewport,{x:237,y:55,pointerId:42});
assert.equal(verticalViewport.scrollLeft,0,'a vertical gesture must not move the table horizontally.');
assert.equal(verticalViewport.dragging,false,'a vertical gesture must not activate table dragging.');
dispatchTablePointer('pointercancel',verticalViewport,{pointerId:42});

const narrowViewport=makeTestViewport(320,360);
dispatchTablePointer('pointerdown',narrowViewport,{pointerId:43});
dispatchTablePointer('pointermove',narrowViewport,{x:120,y:100,pointerId:43});
assert.equal(narrowViewport.scrollLeft,0,'a table without horizontal overflow must not be dragged.');

const tableScrollHtml=render('| ستون اول | ستون دوم |\n|---|---|\n| مقدار یک | مقدار دو |');
assert.ok(tableScrollHtml.includes('class="ox-table-scroll"')&&tableScrollHtml.includes('tabindex="0"'),'Markdown tables must be placed in a keyboard-focusable horizontal scroll region.');
const rendererCss=await readFile(new URL('../public/orbitx-message-renderer.css',import.meta.url),'utf8');
assert.ok(rendererCss.includes('touch-action:pan-y pinch-zoom!important')&&rendererCss.includes('cursor:grab')&&rendererCss.includes('width:max-content!important'),'table CSS must preserve vertical page panning while allowing the JavaScript horizontal-drag fallback.');
assert.ok(rendererCss.includes('pre.ox-code-dragging')&&rendererCss.includes('touch-action:pan-y pinch-zoom!important'),'code fences must preserve vertical page panning and expose a touch-drag state.');
assert.ok(!prose.includes('class="katex"'),'ordinary bracket prose must not become math');
const listHtml=render('- قانون گاوس: $\\nabla \\cdot \\mathbf{E}=\\frac{\\rho}{\\epsilon_0}$\n- قانون مغناطیس: $\\nabla \\cdot \\mathbf{B}=0$');
assert.ok((listHtml.match(/class=\"katex\"/g)||[]).length>=2,'both formulas in a Markdown list must render independently');

const codeViewport=makeTestViewport(1120,360,'code');
dispatchTablePointer('pointerdown',codeViewport,{pointerId:44,x:240,y:100,kind:'code'});
const codeHorizontalMove=dispatchTablePointer('pointermove',codeViewport,{pointerId:44,x:120,y:104,kind:'code'});
assert.equal(codeViewport.scrollLeft,120,'a horizontal touch drag must move a wide code block.');
assert.equal(codeHorizontalMove.prevented,true,'a recognized code drag must prevent accidental selection.');
assert.equal(codeViewport.classes.has('ox-code-dragging'),true,'a code block must enter its dragging state.');
dispatchTablePointer('pointerup',codeViewport,{pointerId:44,kind:'code'});
assert.equal(codeViewport.classes.has('ox-code-dragging'),false,'pointerup must clear the code dragging state.');
assert.equal(codeViewport.released,44,'code pointer capture must be released.');

function makeStaleMessage(raw){
 let html='',plain=raw,nodes=[];const classes=new Set(['ox-markdown']);
 const el={
  dataset:{orbitRaw:raw,orbitxRendered:'1',orbitxRenderedRaw:raw,orbitxRenderState:'ready'},
  matches(selector){return selector==='#botPanel .obot-msg.bot';},querySelectorAll(){return[];},
  querySelector(selector){
   if(selector==='pre > code')return /<pre>\s*<code/.test(html)?{}:null;
   if(selector==='.ox-table-scroll table')return /class="ox-table-scroll"[\s\S]*?<table>/.test(html)?{}:null;
   if(selector==='.katex,.ox-math-unparsed')return /class="katex"|class="ox-math-unparsed"/.test(html)?{}:null;
   return null;
  },
  classList:{add(name){classes.add(name);},remove(name){classes.delete(name);},contains(name){return classes.has(name);}},
  get childNodes(){return nodes;},get children(){return nodes;},
  get innerHTML(){return html;},set innerHTML(value){html=String(value);plain=html.replace(/<[^>]*>/g,'');nodes=html?[{}]:[];},
  get textContent(){return plain;},set textContent(value){plain=String(value);html='';nodes=[{}];}
 };
 return el;
}
const restoredCodeSource=fence+'javascript\nconst total = values.reduce((a,b)=>a+b,0);\n'+fence;
const restoredCode=makeStaleMessage(restoredCodeSource);
restoredCode.textContent=restoredCodeSource;
assert.equal(window.ORBITXMessageRenderer.scan(restoredCode),1,'a stale rendered flag must not block code-block restoration.');
assert.ok(restoredCode.innerHTML.includes('<pre><code'),'a restored code fence must return to formatted code markup.');
const dollar=String.fromCharCode(36);
const restoredTableSource='| name | value |\n|---|---|\n| x | '+dollar+'x^2'+dollar+' |';
const restoredTable=makeStaleMessage(restoredTableSource);
restoredTable.textContent=restoredTableSource;
assert.equal(window.ORBITXMessageRenderer.scan(restoredTable),1,'a stale rendered flag must not block table restoration.');
assert.ok(restoredTable.innerHTML.includes('class="ox-table-scroll"'),'a restored Markdown table must regain its scroll wrapper.');
const restoredMathSource='Formula: '+dollar+'x^2+1'+dollar;
const restoredMath=makeStaleMessage(restoredMathSource);
restoredMath.textContent=restoredMathSource;
assert.equal(window.ORBITXMessageRenderer.scan(restoredMath),1,'a stale rendered flag must not block formula restoration.');
assert.ok(restoredMath.innerHTML.includes('class="katex"'),'a restored formula must regain KaTeX markup.');

console.log('Advanced math renderer regression checks passed: '+cases.length+' math cases, currency disambiguation, message-scoped macros, table/code touch drag, stale-DOM recovery, and code/prose preservation.');

// Regression suite includes nested command-argument parsing cases.
;
const escapedHashTable = backslash + 'begin{table}\n' +
  backslash + 'begin{tabular}{c}\n' + escapedHashMath + '\n' +
  backslash + 'end{tabular}\n' + backslash + 'end{table}';
const mathStart = Date.now();
const parsedEscapedHashTable = window.ORBITXLatexDocument.preprocess(escapedHashTable);
assert.ok(parsedEscapedHashTable.length > 0, 'escaped math in a LaTeX table must remain parseable.');
assert.ok(Date.now() - mathStart < 1200, 'escaped-dollar matching must not exhibit exponential backtracking.');


function makeTestViewport(scrollWidth=820,clientWidth=360,kind='table'){
 let captured=null,released=null;const classes=new Set();
 const viewport={
  scrollWidth,clientWidth,scrollLeft:0,kind,
  classList:{add(name){classes.add(name);},remove(name){classes.delete(name);},contains(name){return classes.has(name);}},
  closest(selector){return selector==='.obot-msg.bot.ox-markdown'&&kind==='code'?{}:null;},
  setPointerCapture(id){captured=id;},releasePointerCapture(id){released=id;},
  get dragging(){return classes.has('ox-table-dragging')||classes.has('ox-code-dragging');},
  get classes(){return classes;},get captured(){return captured;},get released(){return released;}
 };return viewport;
}
function dispatchTablePointer(type,viewport,{pointerId=41,pointerType='touch',button=0,isPrimary=true,x=240,y=100,cancelable=true,kind=viewport.kind||'table'}={}){
 let prevented=false;const target={closest(selector){if(selector==='.ox-table-scroll'&&kind==='table')return viewport;if(selector==='pre'&&kind==='code')return viewport;return null;}};
 const event={pointerId,pointerType,button,isPrimary,clientX:x,clientY:y,target,cancelable,preventDefault(){prevented=true;}};
 const handler=panelListeners[type];assert.equal(typeof handler,'function','horizontal drag handler '+type+' must be attached to the chat panel');handler(event);return {prevented};
}
function render(raw){
 const el={
  dataset:{},
  innerHTML:'',
  textContent:'',
  classList:{add(){},remove(){},contains(){return false;}}
 };
 assert.equal(window.ORBITXMessageRenderer.render(el,raw),true);
 return el.innerHTML;
}
function hasKatex(html){return html.includes('class="katex"')&&!html.includes('class="katex-error"');}
const fence=String.fromCharCode(96).repeat(3);
const tick=String.fromCharCode(96);

const cases=[
 ['inline parentheses','Inline: \\(\\frac{a}{b}\\)'],
 ['bare TeX in a table cell','| Formula | Name |\n|---|---|\n| ( J^\\nu=F^{\\mu\\nu}D_{\\mu} ) | Maxwell |'],
 ['bare TeX Dirac-style equation in a table cell','| Formula |\n|---|\n| l(i\\gamma^{\\mu}\\nabla_{\\mu}-m)\\psi=0 |'],
 ['bare TeX fragment beside Persian prose','فرمول: \\gamma^{\\mu}\\nabla_{\\mu}=0 و توضیح فارسی.'],
 ['bare TeX with spacing command','(i\\gamma^{\\mu}\\nabla_{\\mu}-m\\, )\\psi=0'],

 ['bare TeX with ASCII minus and one-sided closing delimiter','| Formula |\n|---|\n| (+\\Lambda g_{\\mu\\nu}=\\frac{8\\pi G}{c^4}T_{\\mu\\nu}-\\frac12 g_{\\mu\\nu}R-R_{\\mu\\nu})\\) |'],
 ['bare TeX negative radical, differential and spacing commands','| Formula |\n|---|\n| \\mu_\\nu F^{\\mu\\nu},\\dfrac{1}{4}\\int d^{4}x,\\sqrt{-g}\\,R_{\\mu\\nu} |'],
 ['bare TeX with escaped close before remaining formula','| Formula |\n|---|\n| \\sigma\\sqrt{T-t}\\)> C(S,t)=SN(d_1)-Ke^{-r(T-t)}N(d_2) |'],

 ['complex operatorname and wedge arguments in table cell','| Formula |\n|---|\n| \\operatorname{index}(D)=\\int_M\\hat{A}(T(M))\\wedge\\operatorname{ch}(E) |'],
 ['Chern-Simons formula with nested operator groups','| Formula |\n|---|\n| 4\\pi\\int_M\\operatorname{Tr}(\\bigl(A\\wedge dA+\\dfrac{2}{3}A\\wedge A\\wedge A\\bigr)=S_{CS} |'],
 ['complex string formula with HTML break artifact','| Formula |\n|---|\n| \\partial_t X^\\mu=\\dfrac{T}{2}\\int d^2\\sigma,\\sqrt{-h}\\,h^{ab}\\partial_aX^\\mu\\partial_bX_\\mu <br> C(S,t)=SN(d_1)-Ke^{-r(T-t)}N(d_2) |'],
 ['inline dollar','Inline: $x^2+1$'],
 ['display brackets','\\[\n\\int_0^1 x^2\\,dx\n\\]'],
 ['double-escaped inline delimiters','Inline: \\\\(x^2+1\\\\)'],
 ['latex fenced block',fence+'latex\n\\frac{1}{2}+\\sqrt{3}\n'+fence],
 ['latex fence with display delimiters',fence+'latex\n$$\n\\int_0^1 x^2\\,dx\n$$\n'+fence],
 ['latex fence with equation environment',fence+'tex\n\\begin{equation}\nx^2+y^2=z^2\n\\end{equation}\n'+fence],
 ['math fenced block',fence+'math\n\\sum_{i=1}^{n} i\n'+fence],
 ['unlabelled equation fence',fence+'\n\\frac{a+b}{c}=x^2\n'+fence],
 ['aligned environment','\\begin{align*}\na&=b+c\\\\\nd&=e+f\n\\end{align*}'],
 ['formula in Persian prose','نتیجه برابر است با \\(x^2+2x+1=(x+1)^2\\) و تمام.'],
 ['double-dollar formula inside unordered list','- قانون گاوس: $\\nabla \\cdot \\mathbf{E}=\\frac{\\rho}{\\epsilon_0}$\n- قانون مغناطیس: $\\nabla \\cdot \\mathbf{B}=0$'],
 ['multiple formulas inside Persian RTL list','- میدان الکتریکی $\\mathbf{E}=\\frac{\\rho}{\\epsilon_0}$ (قانون گاوس)\n- میدان مغناطیسی $\\mathbf{B}=0$ (قانون گاوس مغناطیس)'],
 ['inline math inside ordered list','1. مقدار انرژی $E=mc^2$ است.\n2. انتگرال $\\int_0^1 x^2\\,dx=\\frac13$ است.'],
 ['inline math beside Persian punctuation','پاسخ: $\\frac{a+b}{c}$، سپس توضیح فارسی ادامه دارد.'],
 ['math inside markdown table','| متغیر | مقدار |\n|---|---|\n| x | $x^2$ |\n| y | \\(\\frac{1}{y}\\) |'],
 ['inline double-dollar with surrounding Persian text','نتیجهٔ نهایی: $$\\sum_{i=1}^{n}i=\\frac{n(n+1)}{2}$$ و تمام.'],
 ['nested superscript and subscript groups','توان: x^{\\frac{a}{b+1}} و اندیس y_{i+1}.'],
 ['alignat multi-line environment','\\begin{alignat}{2}\nx &= y & u &= v \\\\\np &= q & r &= s\n\\end{alignat}'],
 ['nested matrix in display math','\\[\\begin{aligned}A&=\\begin{bmatrix}1&0\\\\0&1\\end{bmatrix}\\\\x&=y\\end{aligned}\\]'],
 ['equation with label and nonumber','\\begin{equation}x^2+y^2=z^2\\label{eq:test}\\nonumber\\end{equation}']
];
for(const [name,input] of cases){
 const html=render(input);
 assert.ok(hasKatex(html),name+' should render with KaTeX; output was: '+html.slice(0,400));
}
const proseWithTexWord=render('Use \\gamma to denote a symbol in the next equation.'); 
assert.ok(!hasKatex(proseWithTexWord),'ordinary prose after a TeX symbol must not be swallowed into an invalid math fragment.');
const currencyMarkup=render('Prices are $5 and $7.');
assert.ok(!hasKatex(currencyMarkup),'currency values must not be interpreted as inline mathematics.');
const shortWordMarkup=render('These are $of$ and $in$ ordinary prose.');
assert.ok(!hasKatex(shortWordMarkup),'short ordinary words must not be classified as inline mathematics.');
const shortSymbolMarkup=render('The variables $dx$ and $xy$ are mathematical.');
assert.ok((shortSymbolMarkup.match(/class="katex"/g)||[]).length>=2,'common two-letter mathematical symbols must still be detected.');
const macrosInOneMessage=render('$\\gdef\\RR{\\mathbb{R}}$ سپس $\\RR$.');
assert.ok((macrosInOneMessage.match(/class="katex"/g)||[]).length>=2,'KaTeX macros must remain available inside their own message.');
const macrosDoNotLeak=render('The macro $\\RR$ is not defined in this separate message.');
assert.ok(macrosDoNotLeak.includes('class="ox-math-unparsed"'),'macros must not leak between separate assistant messages.');
const fullLatexDocument = [
'\\documentclass{article}',
'\\usepackage[table,xcdraw]{xcolor}',
'\\begin{document}',
'\\begin{table}[h]',
'\\centering',
'\\caption{مجموعه‌ای از فرمول‌های مهم ریاضی}',
'\\label{tab:math_formulas_collection}',
'\\begin{tabular}{|llll|}',
'\\toprule',
'\\textbf{حوزه} & \\textbf{نام فرمول} & \\textbf{فرمول ریاضی} & \\textbf{کاربرد} \\\\',
'\\midrule',
'هندسه & مساحت دایره & \\( A = \\pi r^{2} \\) & محاسبه مساحت فضای دایره \\\\',
'هندسه & قضیه فیثاغورس & \\( a^{2}+b^{2}=c^{2} \\) & مثلث قائم‌الزاویه \\\\',
'حسابان & مشتق توان & \\( \\frac{d}{dx}x^{n}=nx^{n-1} \\) & نرخ تغییرات \\\\',
'\\bottomrule',
'\\end{tabular}',
'\\end{table}',
'\\end{document}'
].join('\n');
const fullDocumentHtml=render(fullLatexDocument);
assert.ok(fullDocumentHtml.includes('class="ox-table-scroll"'),'full LaTeX table must become a scrollable HTML table');
assert.ok(fullDocumentHtml.includes('<table>')&&fullDocumentHtml.includes('<th>'),'full LaTeX tabular must create semantic table markup');
const renderedMathCount=(fullDocumentHtml.match(/class="katex"/g)||[]).length;
assert.ok(renderedMathCount>=3,'all formulas inside LaTeX table cells must render through KaTeX; found '+renderedMathCount);
assert.ok(!fullDocumentHtml.includes('\\begin{document}')&&!fullDocumentHtml.includes('\\usepackage'),'LaTeX document wrappers and preamble must not leak into the answer');
assert.ok((fullDocumentHtml.match(/<td>/g)||[]).length>=8,'all rows and columns in the LaTeX table must be retained');
const rawLatexFence=render(fence+'text\n'+fullLatexDocument+'\n'+fence);
assert.ok(rawLatexFence.includes('<pre><code class="language-text">')&&rawLatexFence.includes('\\begin{document}'),'fenced source code must remain literal and must not be interpreted as a document');

const mixedLatexDocument = [
'\\documentclass{article}',
'\\usepackage{amsmath}',
'\\begin{document}',
'متن فارسی پیش از کد.',
fence+'javascript',
'const example = "code sample";',
fence,
'\\begin{equation}x^2+y^2=z^2\\label{eq:pythagoras}\\end{equation}',
'\\begin{align*}',
'a &= b+c \\\\',
'd &= e+f',
'\\end{align*}',
'\\begin{alignat}{2}',
'x &= y & u &= v \\\\',
'p &= q & r &= s',
'\\end{alignat}',
'\\begin{table}[h]',
'\\caption{جدول ترکیبی}',
'\\begin{tabular}{lc}',
'\\textbf{نماد} & \\textbf{فرمول} \\\\',
'x & $x^2+1$ \\\\',
'y & $1/y$',
'\\end{tabular}',
'\\end{table}',
'\\end{document}'
].join('\n');
const mixedDocumentHtml=render(mixedLatexDocument);
assert.ok(mixedDocumentHtml.includes('<pre><code class="language-javascript">'),'JavaScript fences inside full LaTeX documents must remain literal code.');
assert.ok(mixedDocumentHtml.includes('const example ='),'the preserved code fence must keep its source text.');
assert.ok(!mixedDocumentHtml.includes('\\begin{document}')&&!mixedDocumentHtml.includes('\\usepackage'),'document preamble and wrappers must be removed even when code fences are present.');
assert.ok(!mixedDocumentHtml.includes('\\begin{equation}')&&!mixedDocumentHtml.includes('\\begin{alignat}'),'supported display-math environment wrappers must not leak into rendered output.');
assert.ok((mixedDocumentHtml.match(/class="katex"/g)||[]).length>=4,'equation, align, alignat and table-cell formulas must all render through KaTeX.');
assert.ok(mixedDocumentHtml.includes('class="ox-table-scroll"'),'a table after a code fence and display equations must remain horizontally scrollable.');
assert.ok((mixedDocumentHtml.match(/<td>/g)||[]).length>=2,'all table data cells must be retained after mixed-document preprocessing.');

const inlineCodeEnvironment=render('Literal command: '+tick+'\\begin{equation}x^2\\end{equation}'+tick);
assert.ok(inlineCodeEnvironment.includes('<code>')&&!hasKatex(inlineCodeEnvironment),'LaTeX-looking inline code must not be interpreted as math.');

const code=render(fence+'javascript\nconst value = x => x * x;\n'+fence);
assert.ok(code.includes('<pre><code class="language-javascript">'),'javascript code fences must stay code');
const inlineCode=render('Use '+tick+'\\frac{a}{b}'+tick+' as literal code.');
assert.ok(inlineCode.includes('<code>'),'inline code must remain literal code');
const prose=render('A normal square bracket [not math] should stay prose.');
const dragViewport=makeTestViewport();
dispatchTablePointer('pointerdown',dragViewport,{x:240,y:100});
const horizontalMove=dispatchTablePointer('pointermove',dragViewport,{x:150,y:105});
assert.equal(dragViewport.scrollLeft,90,'a horizontal touch drag must move the table viewport.');
assert.equal(horizontalMove.prevented,true,'a recognized horizontal drag must prevent accidental text selection.');
assert.equal(dragViewport.dragging,true,'the table must enter its dragging state after the movement threshold.');
dispatchTablePointer('pointerup',dragViewport,{x:150,y:105});
assert.equal(dragViewport.dragging,false,'pointerup must clear the dragging state.');
assert.equal(dragViewport.released,41,'pointerup must release pointer capture.');

const verticalViewport=makeTestViewport();
dispatchTablePointer('pointerdown',verticalViewport,{x:240,y:100,pointerId:42});
dispatchTablePointer('pointermove',verticalViewport,{x:237,y:55,pointerId:42});
assert.equal(verticalViewport.scrollLeft,0,'a vertical gesture must not move the table horizontally.');
assert.equal(verticalViewport.dragging,false,'a vertical gesture must not activate table dragging.');
dispatchTablePointer('pointercancel',verticalViewport,{pointerId:42});

const narrowViewport=makeTestViewport(320,360);
dispatchTablePointer('pointerdown',narrowViewport,{pointerId:43});
dispatchTablePointer('pointermove',narrowViewport,{x:120,y:100,pointerId:43});
assert.equal(narrowViewport.scrollLeft,0,'a table without horizontal overflow must not be dragged.');

const tableScrollHtml=render('| ستون اول | ستون دوم |\n|---|---|\n| مقدار یک | مقدار دو |');
assert.ok(tableScrollHtml.includes('class="ox-table-scroll"')&&tableScrollHtml.includes('tabindex="0"'),'Markdown tables must be placed in a keyboard-focusable horizontal scroll region.');
const rendererCss=await readFile(new URL('../public/orbitx-message-renderer.css',import.meta.url),'utf8');
assert.ok(rendererCss.includes('touch-action:pan-y pinch-zoom!important')&&rendererCss.includes('cursor:grab')&&rendererCss.includes('width:max-content!important'),'table CSS must preserve vertical page panning while allowing the JavaScript horizontal-drag fallback.');
assert.ok(rendererCss.includes('pre.ox-code-dragging')&&rendererCss.includes('touch-action:pan-y pinch-zoom!important'),'code fences must preserve vertical page panning and expose a touch-drag state.');
assert.ok(!prose.includes('class="katex"'),'ordinary bracket prose must not become math');
const listHtml=render('- قانون گاوس: $\\nabla \\cdot \\mathbf{E}=\\frac{\\rho}{\\epsilon_0}$\n- قانون مغناطیس: $\\nabla \\cdot \\mathbf{B}=0$');
assert.ok((listHtml.match(/class=\"katex\"/g)||[]).length>=2,'both formulas in a Markdown list must render independently');

const codeViewport=makeTestViewport(1120,360,'code');
dispatchTablePointer('pointerdown',codeViewport,{pointerId:44,x:240,y:100,kind:'code'});
const codeHorizontalMove=dispatchTablePointer('pointermove',codeViewport,{pointerId:44,x:120,y:104,kind:'code'});
assert.equal(codeViewport.scrollLeft,120,'a horizontal touch drag must move a wide code block.');
assert.equal(codeHorizontalMove.prevented,true,'a recognized code drag must prevent accidental selection.');
assert.equal(codeViewport.classes.has('ox-code-dragging'),true,'a code block must enter its dragging state.');
dispatchTablePointer('pointerup',codeViewport,{pointerId:44,kind:'code'});
assert.equal(codeViewport.classes.has('ox-code-dragging'),false,'pointerup must clear the code dragging state.');
assert.equal(codeViewport.released,44,'code pointer capture must be released.');

function makeStaleMessage(raw){
 let html='',plain=raw,nodes=[];const classes=new Set(['ox-markdown']);
 const el={
  dataset:{orbitRaw:raw,orbitxRendered:'1',orbitxRenderedRaw:raw,orbitxRenderState:'ready'},
  matches(selector){return selector==='#botPanel .obot-msg.bot';},querySelectorAll(){return[];},
  querySelector(selector){
   if(selector==='pre > code')return /<pre>\s*<code/.test(html)?{}:null;
   if(selector==='.ox-table-scroll table')return /class="ox-table-scroll"[\s\S]*?<table>/.test(html)?{}:null;
   if(selector==='.katex,.ox-math-unparsed')return /class="katex"|class="ox-math-unparsed"/.test(html)?{}:null;
   return null;
  },
  classList:{add(name){classes.add(name);},remove(name){classes.delete(name);},contains(name){return classes.has(name);}},
  get childNodes(){return nodes;},get children(){return nodes;},
  get innerHTML(){return html;},set innerHTML(value){html=String(value);plain=html.replace(/<[^>]*>/g,'');nodes=html?[{}]:[];},
  get textContent(){return plain;},set textContent(value){plain=String(value);html='';nodes=[{}];}
 };
 return el;
}
const restoredCodeSource=fence+'javascript\nconst total = values.reduce((a,b)=>a+b,0);\n'+fence;
const restoredCode=makeStaleMessage(restoredCodeSource);
restoredCode.textContent=restoredCodeSource;
assert.equal(window.ORBITXMessageRenderer.scan(restoredCode),1,'a stale rendered flag must not block code-block restoration.');
assert.ok(restoredCode.innerHTML.includes('<pre><code'),'a restored code fence must return to formatted code markup.');
const dollar=String.fromCharCode(36);
const restoredTableSource='| name | value |\n|---|---|\n| x | '+dollar+'x^2'+dollar+' |';
const restoredTable=makeStaleMessage(restoredTableSource);
restoredTable.textContent=restoredTableSource;
assert.equal(window.ORBITXMessageRenderer.scan(restoredTable),1,'a stale rendered flag must not block table restoration.');
assert.ok(restoredTable.innerHTML.includes('class="ox-table-scroll"'),'a restored Markdown table must regain its scroll wrapper.');
const restoredMathSource='Formula: '+dollar+'x^2+1'+dollar;
const restoredMath=makeStaleMessage(restoredMathSource);
restoredMath.textContent=restoredMathSource;
assert.equal(window.ORBITXMessageRenderer.scan(restoredMath),1,'a stale rendered flag must not block formula restoration.');
assert.ok(restoredMath.innerHTML.includes('class="katex"'),'a restored formula must regain KaTeX markup.');

console.log('Advanced math renderer regression checks passed: '+cases.length+' math cases, currency disambiguation, message-scoped macros, table/code touch drag, stale-DOM recovery, and code/prose preservation.');

// Regression suite includes nested command-argument parsing cases.
