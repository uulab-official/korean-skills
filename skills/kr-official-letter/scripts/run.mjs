// SPDX-License-Identifier: Apache-2.0
import {readSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
function fail(message){throw new Error(message)}
function obj(v){if(!v||typeof v!=="object"||Array.isArray(v))fail("Expected object");return v}
function arr(v,key,max=1000){if(!Array.isArray(v)||v.length>max)fail("Invalid array: "+key);return v}
function textValue(v,key,max=500){if(typeof v!=="string"||!v.trim()||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))fail("Invalid text: "+key);return v.trim()}
function id(v,key){if(typeof v!=="string"||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))fail("Invalid identifier: "+key);return v}
function time(v,key){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.test(v))fail("Invalid timestamp: "+key);const d=new Date(v.slice(0,10)+"T00:00:00Z");if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v.slice(0,10)||!Number.isFinite(Date.parse(v)))fail("Invalid timestamp: "+key);return Date.parse(v)}
function date(v,key){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith("0000"))fail("Invalid date: "+key);const t=new Date(v+"T00:00:00Z");if(!Number.isFinite(+t)||t.toISOString().slice(0,10)!==v)fail("Invalid date: "+key);return v}
function escapeMd(v){return v.replace(/[\\`*_[\]<>#|~!]/g,"\\$&").replace(/\r\n|\r|\n/g," ")}
function html(v){return v.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function letter(x){
 obj(x);const title=textValue(x.title,"title",150),sender=textValue(x.sender,"sender",150),recipient=textValue(x.recipient,"recipient",150),issued=date(x.date,"date");
 const body=arr(x.body,"body",50).map(v=>textValue(v,"body paragraph",3000));if(!body.length)fail("Body required");
 const attachments=arr(x.attachments??[],"attachments",30).map(v=>textValue(v,"attachment",300));
 const md=["# "+escapeMd(title),"","**공문 초안 (미결재)**","","- 수신: "+escapeMd(recipient),"- 발신: "+escapeMd(sender),"- 작성일: "+issued,"","## 본문","",...body.map(escapeMd),...attachments.length?["","## 붙임","",...attachments.map((v,i)=>(i+1)+". "+escapeMd(v))]:[]].join("\n")+"\n";
 const document='<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+html(title)+'</title><style>@page{size:A4;margin:20mm}body{font:15px/1.8 system-ui,sans-serif;max-width:170mm;margin:20mm auto;color:#222}h1{font-size:24px;border-bottom:2px solid #222;padding-bottom:12px}dt{font-weight:700}dd{margin:0 0 8px}p{white-space:pre-wrap;overflow-wrap:anywhere}.draft{font-size:12px;color:#555}@media print{body{margin:0}}</style><body><main><p class="draft">공문 초안 · 미결재</p><h1>'+html(title)+'</h1><dl><dt>수신</dt><dd>'+html(recipient)+'</dd><dt>발신</dt><dd>'+html(sender)+'</dd><dt>작성일</dt><dd>'+issued+'</dd></dl><section><h2>본문</h2>'+body.map(v=>'<p>'+html(v)+'</p>').join("")+'</section>'+(attachments.length?'<section><h2>붙임</h2><ol>'+attachments.map(v=>'<li>'+html(v)+'</li>').join("")+'</ol></section>':'')+'</main></body></html>';
 return {markdown:md,html:document,approved:false};
}
export const run=letter;
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
 // Generated CLI boundary; do not hand-edit. See scripts/sync-standalone.mjs in the source checkout.
 const errors=new WeakSet();
 function stop(code,message){const e=new Error(code+': '+message);errors.add(e);throw e;}
 function readInput(){
  const chunks=[],buf=Buffer.alloc(8192);let size=0;
  for(;;){let n;try{n=readSync(0,buf,0,Math.min(buf.length,1000001-size),null);}catch{stop('KS_INPUT_IO','Could not read stdin.');}if(!n)break;size+=n;if(size>1000000)stop('KS_INPUT_LIMIT','JSON exceeds 1000000 UTF-8 bytes.');chunks.push(Buffer.from(buf.subarray(0,n)));}
  let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));}catch{stop('KS_INVALID_UTF8','Input must be valid UTF-8.');}
  let value;try{value=JSON.parse(raw);}catch{stop('KS_INVALID_JSON','Input must be valid JSON.');}
  if(!value||typeof value!=='object'||Array.isArray(value))stop('KS_INPUT_STRUCTURE','Expected a JSON object.');
  const stack=[[value,0]];let count=0;
  while(stack.length){const [v,depth]=stack.pop();if(++count>100000||depth>28)stop('KS_INPUT_STRUCTURE','JSON tree exceeds limits.');if(typeof v==='number'&&!Number.isFinite(v))stop('KS_INPUT_STRUCTURE','Non-finite number.');if(v&&typeof v==='object'){for(const k of Object.keys(v)){if(k==='__proto__'||k==='prototype'||k==='constructor')stop('KS_INPUT_STRUCTURE','Reserved property name.');stack.push([v[k],depth+1]);if(stack.length>100000)stop('KS_INPUT_STRUCTURE','JSON tree exceeds limits.');}}}
  return value;
 }
 try{
  if(process.argv.length!==2)stop('KS_USAGE','Provide a JSON object on stdin; see the skill guide.');
  const result=run(readInput());
  const output=JSON.stringify(result,null,2)+'\n';
  if(Buffer.byteLength(output,'utf8')>8388608)stop('KS_OUTPUT_LIMIT','JSON result exceeds 8 MiB.');
  process.stdout.write(output);
 }catch(e){console.error(errors.has(e)?e.message:'KS_INVALID_INPUT: Operation failed. Review the input, documented limits and required configuration.');process.exitCode=1;}
}
