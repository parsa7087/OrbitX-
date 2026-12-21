(()=>{'use strict';
function escapedAt(source,index){let n=0;for(let i=index-1;i>=0&&source[i]==='\\';i--)n++;return(n&1)===1;}
function readGroup(source,openAt){
 if(source[openAt]!=='{')return null;let depth=0;
 for(let i=openAt;i<source.length;i++){
  if(escapedAt(source,i))continue;
  if(source[i]==='{')depth++;
  else if(source[i]==='}'&&--depth===0)return{value:source.slice(openAt+1,i),end:i+1};
 }
 return null;
}
function findEnvironment(source,name,from=0){
 const re=/\\(begin|end)\{([A-Za-z*]+)\}/g;re.lastIndex=from;let depth=0,start=-1,contentStart=-1,m;
 while((m=re.exec(source))){
  if(m[2]!==name)continue;
  if(m[1]==='begin'){if(depth===0){start=m.index;contentStart=re.lastIndex;}depth++;}
  else if(depth>0){depth--;if(depth===0)return{start,contentStart,end:re.lastIndex,content:source.slice(contentStart,m.index)};}
 }
 return null;
}
function commandArgument(source,name){
 const marker='\\'+name,i=source.indexOf(marker);if(i<0)return null;let p=i+marker.length;
 while(/\s/.test(source[p]||''))p++;
 if(source[p]==='['){const e=source.indexOf(']',p+1);if(e>=0)p=e+1;while(/\s/.test(source[p]||''))p++;}
 const g=readGroup(source,p);return g?{start:i,end:g.end,value:g.value}:null;
}
function splitCells(row){
 const cells=[];let start=0,depth=0,mode='';
 for(let i=0;i<row.length;i++){
  if(mode){
   if(mode==='dollar'&&row.slice(i,i+2)==='$$'&&!escapedAt(row,i)){mode='';i++;continue;}
   if(mode==='dollar'&&row[i]==='$'&&!escapedAt(row,i)){mode='';continue;}
   if(mode==='paren'&&row.slice(i,i+2)==='\\)'&&!escapedAt(row,i)){mode='';i++;continue;}
   if(mode==='bracket'&&row.slice(i,i+2)==='\\]'&&!escapedAt(row,i)){mode='';i++;continue;}
   continue;
  }
  if(row.slice(i,i+2)==='\\('&&!escapedAt(row,i)){mode='paren';i++;continue;}
  if(row.slice(i,i+2)==='\\['&&!escapedAt(row,i)){mode='bracket';i++;continue;}
  if(row.slice(i,i+2)==='$$'&&!escapedAt(row,i)){mode='dollar';i++;continue;}
  if(row[i]==='$'&&!escapedAt(row,i)){mode='dollar';continue;}
  if(!escapedAt(row,i)&&row[i]==='{')depth++;
  else if(!escapedAt(row,i)&&row[i]==='}')depth=Math.max(0,depth-1);
  else if(depth===0&&row[i]==='&'&&!escapedAt(row,i)){cells.push(row.slice(start,i).trim());start=i+1;}
 }
 cells.push(row.slice(start).trim());return cells;
}
function splitRows(source){
 const s=String(source||'')
  .replace(/\\(?:toprule|midrule|bottomrule|hline|hdashline|addlinespace|endhead|endfirsthead|endfoot|endlastfoot)\b(?:\s*\[[^\]]*\])?/g,'')
  .replace(/\\tabularnewline\b/g,'\\\\');
 const rows=[];let start=0,depth=0,mode='';
 for(let i=0;i<s.length;i++){
  if(mode){
   if(mode==='dollar'&&s.slice(i,i+2)==='$$'&&!escapedAt(s,i)){mode='';i++;continue;}
   if(mode==='dollar'&&s[i]==='$'&&!escapedAt(s,i)){mode='';continue;}
   if(mode==='paren'&&s.slice(i,i+2)==='\\)'&&!escapedAt(s,i)){mode='';i++;continue;}
   if(mode==='bracket'&&s.slice(i,i+2)==='\\]'&&!escapedAt(s,i)){mode='';i++;continue;}
   continue;
  }
  if(s.slice(i,i+2)==='\\('&&!escapedAt(s,i)){mode='paren';i++;continue;}
  if(s.slice(i,i+2)==='\\['&&!escapedAt(s,i)){mode='bracket';i++;continue;}
  if(s.slice(i,i+2)==='$$'&&!escapedAt(s,i)){mode='dollar';i++;continue;}
  if(s[i]==='$'&&!escapedAt(s,i)){mode='dollar';continue;}
  if(!escapedAt(s,i)&&s[i]==='{')depth++;
  else if(!escapedAt(s,i)&&s[i]==='}')depth=Math.max(0,depth-1);
  if(depth===0&&s.slice(i,i+2)==='\\\\'&&!escapedAt(s,i)){
   rows.push(s.slice(start,i).trim());i++;start=i+1;
   if(s[start]==='['){const close=s.indexOf(']',start+1);if(close>=0)start=close+1;}
   i=start-1;
  }
 }
 const tail=s.slice(start).trim();if(tail)rows.push(tail);
 return rows.filter(x=>x);
}
function formatCell(value){
 const pieces=String(value||'').split(/(\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|\$(?:\\[\s\S]|[^\\$])+\$)/g);
 return pieces.map((piece,index)=>{
  if(index%2===1)return piece;
  return piece.replace(/\\textbf\s*\{([^{}]*)\}/g,'**$1**')
   .replace(/\\(?:textit|emph)\s*\{([^{}]*)\}/g,'*$1*')
   .replace(/\\(?:underline|textrm|textnormal|text)\s*\{([^{}]*)\}/g,'$1')
   .replace(/\\multicolumn\s*\{\d+\}\s*\{[^{}]*\}\s*\{([^{}]*)\}/g,'$1')
   .replace(/\\multirow\s*\{[^{}]*\}\s*\{[^{}]*\}\s*\{([^{}]*)\}/g,'$1')
   .replace(/\\(?:centering|raggedright|raggedleft|small|footnotesize|scriptsize|normalsize|large|Large|arraybackslash)\b/g,'')
   .replace(/\\(?:&|%|#|_|\\\{|\\\})/g,ch=>({'\\&':'&','\\%':'%','\\#':'#','\\_':'_','\\{':'{','\\}':'}'}[ch]||ch))
   .replace(/\\(?:quad|qquad|enspace|hfill|newline)\b/g,' ').trim();
 }).join('');
}
function tabularMarkdown(body,caption=''){
 let s=String(body||'').trimStart(),g=readGroup(s,0);
 if(g){const first=g.value;s=s.slice(g.end).trimStart();if(/(?:textwidth|linewidth|columnwidth|[0-9](?:cm|mm|em))/.test(first)){g=readGroup(s,0);if(g)s=s.slice(g.end).trimStart();}}
 const rows=splitRows(s).map(row=>splitCells(row).map(formatCell));
 if(!rows.length)return '';
 const columns=Math.max(1,...rows.map(row=>row.length));
 const matrix=rows.map(row=>Array.from({length:columns},(_,i)=>(row[i]||'').replace(/\|/g,'&#124;')));
 const header=matrix[0],lines=['| '+header.join(' | ')+' |','| '+header.map(()=> '---').join(' |')+' |',...matrix.slice(1).map(row=>'| '+row.join(' |')+' |')];
 return (caption?'**'+formatCell(caption)+'**\n\n':'')+lines.join('\n');
}
function convertEnvironment(source,name){
 let from=0,out='',changed=false,env;
 while((env=findEnvironment(source,name,from))){
  let body=env.content,caption='';const cap=commandArgument(body,'caption');
  if(cap){caption=cap.value;body=body.slice(0,cap.start)+body.slice(cap.end);}
  body=body.replace(/\\label\s*\{[^{}]*\}/g,'');
  let tab=null;
  for(const candidateName of ['tabular','tabular*','longtable']){
   const candidate=findEnvironment(body,candidateName);
   if(candidate&&(!tab||candidate.start<tab.start))tab=candidate;
  }
  const replacement=tab?tabularMarkdown(tab.content,caption):(caption?'**'+formatCell(caption)+'**\n\n':'')+body.replace(/\\(?:centering|toprule|midrule|bottomrule|hline)\b/g,'').trim();
  out+=source.slice(from,env.start)+(replacement?'\n\n'+replacement+'\n\n':'');
  from=env.end;changed=true;
 }
 return changed?out+source.slice(from):source;
}
function protectCode(source){
 const held=[];let prefix='\uE000ORBITXLATEXCODE\uE001';
 while(source.includes(prefix))prefix+='x';
 const save=value=>{const key=prefix+held.length+'\uE002';held.push([key,value]);return key;};
 let output='',plain='',fence=null,fenceText='';
 const flush=()=>{
  if(!plain)return;
  output+=plain.replace(/(^|[^\\])(\x60+)(?!\x60)([\s\S]*?)\2(?!\x60)/g,
   (whole,lead,marker,body)=>lead+save(marker+body+marker));
  plain='';
 };
 const parts=source.split(/(\r\n|\n|\r)/);
 for(let i=0;i<parts.length;i+=2){
  const line=parts[i]||'',newline=parts[i+1]||'',chunk=line+newline;
  if(fence){
   fenceText+=chunk;
   const closing=/^ {0,3}(\x60{3,}|~{3,})\s*$/.exec(line);
   if(closing&&closing[1][0]===fence.char&&closing[1].length>=fence.length){
    output+=save(fenceText);fence=null;fenceText='';
   }
   continue;
  }
  const opening=/^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
  if(opening&&!(opening[1][0]==='\x60'&&opening[2].includes('\x60'))){
   flush();fence={char:opening[1][0],length:opening[1].length};fenceText=chunk;
  }else plain+=chunk;
 }
 flush();
 if(fenceText)output+=save(fenceText);
 return{
  text:output,
  restore(value){for(const [key,original] of held)value=value.split(key).join(original);return value;}
 };
}
function convertMathEnvironment(source,name){
 let from=0,out='',changed=false,env;
 const mathDelimiter=String.fromCharCode(36).repeat(2);
 while((env=findEnvironment(source,name,from))){
  let mathBody=env.content.replace(/\\label\s*\{[^{}]*\}/g,'').trim();
  let target='',targetArg='';
  if(name.startsWith('alignat')){
   const columns=readGroup(mathBody,0);
   const count=columns&&/^\d+$/.test(columns.value.trim())?columns.value.trim():'1';
   if(columns)mathBody=mathBody.slice(columns.end).trimStart();
   target='alignedat';targetArg='{'+count+'}';
  }else if(name.startsWith('align')||name.startsWith('flalign')||name.startsWith('eqnarray')){
   target='aligned';
   if(name.startsWith('eqnarray'))mathBody=mathBody.replace(/&\s*([^&]+?)\s*&/g,' &$1 ');
  }else if(name.startsWith('gather')||name.startsWith('multline')){
   target='gathered';
  }
  const normalized=target?'\\begin{'+target+'}'+targetArg+'\n'+mathBody+'\n\\end{'+target+'}':mathBody;
  const replacement=normalized?'\n\n'+mathDelimiter+'\n'+normalized+'\n'+mathDelimiter+'\n\n':'';
  out+=source.slice(from,env.start)+replacement;
  from=env.end;changed=true;
 }
 return changed?out+source.slice(from):source;
}
function preprocess(raw){
 const protectedSource=protectCode(String(raw??''));
 let source=protectedSource.text;
 const start=/\\begin\{document\}/.exec(source);
 if(start){source=source.slice(start.index+start[0].length);const end=source.lastIndexOf('\\end{document}');if(end>=0)source=source.slice(0,end);}
 source=source.replace(/^\s*\\(?:documentclass|usepackage|RequirePackage|newcommand|renewcommand|setlength|geometry|pagestyle|pagenumbering)\b[^\n]*(?:\n|$)/gm,'')
  .replace(/\\(?:maketitle|tableofcontents|newpage|clearpage|centering|noindent)\b/g,'')
  .replace(/\\begin\{center\}|\\end\{center\}/g,'');
 for(const name of ['equation','equation*','displaymath','align','align*','alignat','alignat*','flalign','flalign*','eqnarray','eqnarray*','gather','gather*','multline','multline*']){
  source=convertMathEnvironment(source,name);
 }
 for(const name of ['table','table*','longtable','tabular','tabular*'])source=convertEnvironment(source,name);
 return protectedSource.restore(source.trim());
}
window.ORBITXLatexDocument={preprocess,version:'1.1.0-mixed-doc-math-env'};
})();