// SPDX-License-Identifier: Apache-2.0
import {readSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
function fail(message){throw new Error(message)}
function obj(v){if(!v||typeof v!=="object"||Array.isArray(v))fail("Expected object");return v}
function arr(v,key,max=1000){if(!Array.isArray(v)||v.length>max)fail("Invalid array: "+key);return v}
function textValue(v,key,max=500){if(typeof v!=="string"||!v.trim()||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))fail("Invalid text: "+key);return v.trim()}
function id(v,key){if(typeof v!=="string"||v.length>80||! /^[A-Za-z0-9]/.test(v)||/[^A-Za-z0-9._:-]/.test(v))fail("Invalid identifier: "+key);return v}
function exactFields(v,required,optional=[]){
 obj(v);
 if(required.some(k=>!Object.hasOwn(v,k))||Object.keys(v).some(k=>!required.includes(k)&&!optional.includes(k)))fail("Unexpected or missing policy fields");
}
function time(v,key){
 if(typeof v!=="string"||! /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.test(v))fail("Invalid timestamp: "+key);
 date(v.slice(0,10),key);
 const d=new Date(v),year=d.getUTCFullYear();
 if(!Number.isFinite(+d)||year<1||year>9999)fail("Invalid UTC timestamp: "+key);
 return +d;
}
function date(v,key){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith("0000"))fail("Invalid date: "+key);const t=new Date(v+"T00:00:00Z");if(!Number.isFinite(+t)||t.toISOString().slice(0,10)!==v)fail("Invalid date: "+key);return v}
function escapeMd(v){return v.replace(/[\\`*_[\]<>#|~!]/g,"\\$&").replace(/\r\n|\r|\n/g," ")}
function html(v){return v.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function pii(x){
 exactFields(x,["actorId","screenId","fieldId","recordRef","requestId","asOf","allowedReasons","permissions"],["reasonCode"]);const actor=id(x.actorId,"actorId"),screen=id(x.screenId,"screenId"),field=id(x.fieldId,"fieldId"),record=id(x.recordRef,"recordRef"),request=id(x.requestId,"requestId"),now=time(x.asOf,"asOf");
 const reason=x.reasonCode==null?null:id(x.reasonCode,"reasonCode");const approved=new Set(arr(x.allowedReasons,"allowedReasons",100).map(v=>id(v,"allowedReason")));const matches=[];
 for(const p of arr(x.permissions,"permissions",1000)){exactFields(p,["actorId","screenId","fieldId","recordRef","effect","validFrom","validUntil"]);const a=id(p.actorId,"permission actorId"),s=id(p.screenId,"permission screenId"),f=id(p.fieldId,"permission fieldId"),r=id(p.recordRef,"permission recordRef");if(!["allow","deny"].includes(p.effect))fail("Invalid effect");const from=time(p.validFrom,"validFrom"),until=time(p.validUntil,"validUntil");if(until<=from)fail("Invalid permission validity");if(a===actor&&s===screen&&f===field&&r===record&&from<=now&&now<until)matches.push(p.effect);}
 const result=matches.includes("deny")?"explicit-deny":!matches.includes("allow")?"no-active-permission":!reason||!approved.has(reason)?"reason-not-allowed":"policy-match";
 return {decision:result==="policy-match"?"allow-simulation":"deny",reason:result,audit:{requestId:request,actorId:actor,screenId:screen,fieldId:field,recordRef:record,reasonCode:reason,at:new Date(now).toISOString(),decision:result},authorizationEnforced:false};
}
export const run=pii;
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
