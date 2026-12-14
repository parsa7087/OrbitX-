import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import MarkdownIt from 'markdown-it';
import katex from 'katex';

const source=await readFile(new URL('../public/orbitx-message-renderer.js',import.meta.url),'utf8');
const latexAdapter=await readFile(new URL('../public/orbitx-latex-document-renderer.js',import.meta.url),'utf8');
const document={
 readyState:'complete',
 head:{appendChild(){}},
 querySelector(){return null;},
 createElement(){return {rel:'',href:'',onload:null,onerror:null};},
 dispatchEvent(){},
 addEventListener(){}
};
const window={markdownit:MarkdownIt,katex,addEventListener(){}};
vm.runInNewContext(latexAdapter,{window});
vm.runInNewContext(source,{window,document,CustomEvent:class CustomEvent{constructor(type){this.type=type;}}});
await window.ORBITXMessageRenderer.retry();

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
 ['math inside markdown table','| متغیر | مقدار |\n|---|---|\n| x | $x^2$ |\n| y | \\(\\frac{1}{y}\\) |']
];
for(const [name,input] of cases){
 const html=render(input);
 assert.ok(hasKatex(html),name+' should render with KaTeX; output was: '+html.slice(0,400));
}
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
console.log('LATEX_FULL_DOCUMENT_DEBUG:',fullDocumentHtml.slice(0,4500));
assert.ok(fullDocumentHtml.includes('class="katex"')&&!fullDocumentHtml.includes('\\pi r'),'math inside LaTeX table cells must render through KaTeX: '+fullDocumentHtml.slice(0,1800));
assert.ok(!fullDocumentHtml.includes('\\begin{document}')&&!fullDocumentHtml.includes('\\usepackage'),'LaTeX document wrappers and preamble must not leak into the answer');
assert.ok((fullDocumentHtml.match(/<td>/g)||[]).length>=8,'all rows and columns in the LaTeX table must be retained');
const rawLatexFence=render(fence+'text\n'+fullLatexDocument+'\n'+fence);
assert.ok(rawLatexFence.includes('<pre><code class="language-text">')&&rawLatexFence.includes('\\begin{document}'),'fenced source code must remain literal and must not be interpreted as a document');

const code=render(fence+'javascript\nconst value = x => x * x;\n'+fence);
assert.ok(code.includes('<pre><code class="language-javascript">'),'javascript code fences must stay code');
const inlineCode=render('Use '+tick+'\\frac{a}{b}'+tick+' as literal code.');
assert.ok(inlineCode.includes('<code>'),'inline code must remain literal code');
const prose=render('A normal square bracket [not math] should stay prose.');
const tableScrollHtml=render('| ستون اول | ستون دوم |\n|---|---|\n| مقدار یک | مقدار دو |');
assert.ok(tableScrollHtml.includes('class="ox-table-scroll"')&&tableScrollHtml.includes('tabindex="0"'),'Markdown tables must be placed in a keyboard-focusable horizontal scroll region.');
const rendererCss=await readFile(new URL('../public/orbitx-message-renderer.css',import.meta.url),'utf8');
assert.ok(rendererCss.includes('direction:ltr;touch-action:pan-x pan-y')&&rendererCss.includes('width:max-content!important'),'table scroll CSS must enable horizontal touch panning and intrinsic table width.');
assert.ok(!prose.includes('class="katex"'),'ordinary bracket prose must not become math');
const listHtml=render('- قانون گاوس: $\\nabla \\cdot \\mathbf{E}=\\frac{\\rho}{\\epsilon_0}$\n- قانون مغناطیس: $\\nabla \\cdot \\mathbf{B}=0$');
assert.ok((listHtml.match(/class=\"katex\"/g)||[]).length>=2,'both formulas in a Markdown list must render independently');
console.log('LaTeX renderer regression checks passed: '+cases.length+' math cases, list formula count, and code/prose preservation.');
