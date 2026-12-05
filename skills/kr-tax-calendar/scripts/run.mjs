// SPDX-License-Identifier: Apache-2.0
import {readSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
function fail(m){throw new Error(m)}
function object(v,k="input"){if(!v||typeof v!=="object"||Array.isArray(v))fail("Invalid object: "+k);return v}
function list(v,k,max=10000){if(!Array.isArray(v)||v.length>max)fail("Invalid array: "+k);return v}
function textValue(v,k,max=300){if(typeof v!=="string"||!v.trim()||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\uD800-\uDFFF]/u.test(v))fail("Invalid text: "+k);return v.trim()}
function date(v,k){if(typeof v!=="string"||! /^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith("0000"))fail("Invalid date: "+k);const t=new Date(v+"T00:00:00.000Z");if(!Number.isFinite(+t)||t.toISOString().slice(0,10)!==v)fail("Invalid date: "+k);return v}
function identifier(v,k){if(typeof v!=="string"||! /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))fail("Invalid identifier: "+k);return v}
function calendar(x){
 object(x);const asOf=date(x.asOf,"asOf"),seen=new Set();const events=list(x.events,"events",200).map(e=>{
  object(e);const ref=identifier(e.ref,"ref");if(seen.has(ref))fail("Duplicate event reference");seen.add(ref);
  const due=date(e.dueDate,"dueDate"),title=textValue(e.title,"title",150),source=identifier(e.sourceRef,"sourceRef");
  if(!["confirmed","unconfirmed"].includes(e.verification))fail("Invalid verification status");
  return {ref,dueDate:due,title,sourceRef:source,verification:e.verification,state:due<asOf?"past":due===asOf?"today":"upcoming"};
 }).sort((a,b)=>a.dueDate<b.dueDate?-1:a.dueDate>b.dueDate?1:a.ref<b.ref?-1:a.ref>b.ref?1:0);
 const escape=s=>s.replace(/\\/g,"\\\\").replace(/\r\n|\r|\n/g,"\\n").replace(/;/g,"\\;").replace(/,/g,"\\,");
 function fold(line){let rows=[],row="",bytes=0;for(const c of line){const cp=c.codePointAt(0),len=cp<=0x7f?1:cp<=0x7ff?2:cp<=0xffff?3:4;if(bytes+len>75){rows.push(row);row=" ";bytes=1;}row+=c;bytes+=len;}rows.push(row);return rows.join("\r\n");}
 const included=events.filter(e=>e.verification==="confirmed"),lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//UULAB//Korean Skills Preview//KO","CALSCALE:GREGORIAN"];
 for(const e of included)lines.push("BEGIN:VEVENT","UID:"+e.ref+"-"+e.dueDate.replace(/-/g,"")+"@korean-skills.local","DTSTAMP:"+asOf.replace(/-/g,"")+"T000000Z","DTSTART;VALUE=DATE:"+e.dueDate.replace(/-/g,""),"SUMMARY:"+escape(e.title),"DESCRIPTION:"+escape("입력으로 제공된 일정. 근거 참조: "+e.sourceRef+". 실제 신고 기한은 기관에서 확인하세요."),"END:VEVENT");
 lines.push("END:VCALENDAR");return {asOf,events,exportedCount:included.length,excludedUnconfirmed:events.length-included.length,ics:lines.map(fold).join("\r\n")+"\r\n",officialDeadlinesVerified:false,calendarWritten:false};
}
export const run=calendar;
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
