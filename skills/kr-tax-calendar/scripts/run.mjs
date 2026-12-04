// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from 'node:fs';
import {realpathSync} from 'node:fs';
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
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){try{const raw=readFileSync(0,'utf8');if(raw.length>1000000)fail('Input too large');process.stdout.write(JSON.stringify(run(JSON.parse(raw)),null,2)+'\n');}catch(e){console.error(e instanceof SyntaxError?'Invalid JSON':e instanceof Error?e.message:'Invalid input');process.exitCode=1;}}
