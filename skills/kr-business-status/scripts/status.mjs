// SPDX-License-Identifier: Apache-2.0
import {readSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fail,exact,keyValue,noKeyEcho,requestJson,transportDiagnostic} from './transport.mjs';
import {validateReferences} from './references.mjs';

const ENDPOINT='https://api.odcloud.kr/api/nts-businessman/v1/status';
const SOURCE='https://www.data.go.kr/data/15081808/openapi.do';
export function prepare(input){
 exact(input,['businessNumbers','references']);
 if(!Array.isArray(input.businessNumbers)||input.businessNumbers.length<1||input.businessNumbers.length>100)fail('Provide 1–100 business numbers.');
 const numbers=input.businessNumbers.map(value=>{
  if(typeof value!=='string'||! /^(?:[0-9]{10}|[0-9]{3}-[0-9]{2}-[0-9]{5})$/.test(value.trim()))fail('Invalid business number format.');
  return value.trim().replace(/-/g,'');
 });
 if(new Set(numbers).size!==numbers.length)fail('Duplicate business numbers.');
 if(Object.hasOwn(input,'references'))validateReferences(input.references,numbers.length);
 return numbers;
}
function safeCode(value){return typeof value==='string'&&/^[0-9]{1,8}$/.test(value)?value:null;}
function safeDate(value){
 if(typeof value!=='string'||!/^[0-9]{8}$/.test(value)||value.startsWith('0000'))return null;
 const s=value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6);const d=new Date(s+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s?s:null;
}
export function normalize(payload,numbers){
 if(!payload||payload.status_code!=='OK'||!Array.isArray(payload.data)||payload.data.length>numbers.length)fail('Unexpected official API response.');
 const byNumber=new Map();
 for(const row of payload.data){
  if(!row||!numbers.includes(row.b_no)||byNumber.has(row.b_no))fail('Unexpected or duplicate response record.');
  byNumber.set(row.b_no,row);
 }
 return numbers.map((number,index)=>{
  const r=byNumber.get(number);
  if(!r)return {index,lookup:'missing-response',statusCode:null,taxTypeCode:null,closedOn:null};
  const statusCode=safeCode(r.b_stt_cd),taxTypeCode=safeCode(r.tax_type_cd);
  // Missing/unknown codes are not evidence of an active business.
  return {index,lookup:statusCode?'status-returned':'status-unavailable',statusCode,taxTypeCode,closedOn:safeDate(r.end_dt)};
 });
}
export async function lookup(input,{live=false,key,fetcher=globalThis.fetch,clock=()=>new Date()}={}){
 const numbers=prepare(input);
 const references=Object.hasOwn(input,'references')?validateReferences(input.references,numbers.length):null;
 if(!live)return {mode:'dry-run',host:'api.odcloud.kr',count:numbers.length,networkCalled:false,source:SOURCE,
  ...(references?{referencesProvided:true}: {})};
 const credential=keyValue(key,'NTS_SERVICE_KEY');
 const url=new URL(ENDPOINT);url.searchParams.set('serviceKey',credential);url.searchParams.set('returnType','JSON');
 const payload=await requestJson(url,{fetcher,method:'POST',body:JSON.stringify({b_no:numbers}),maxBytes:1000000});
 const records=normalize(payload,numbers).map(row=>references?{...row,reference:references[row.index]}:row);
 return noKeyEcho({mode:'live',source:SOURCE,checkedAt:clock().toISOString(),records,identityVerified:false,
  ...(references?{referenceBinding:'caller-supplied',referenceIdentityVerified:false}:{})},credential);
}
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
 // Generated CLI boundary; do not hand-edit. See scripts/sync-standalone.mjs in the source checkout.
 const errors=new WeakSet();
 function stop(code,message){const e=new Error(code+': '+message);errors.add(e);throw e;}
 function readInput(){
  const chunks=[],buf=Buffer.alloc(8192);let size=0;
  for(;;){let n;try{n=readSync(0,buf,0,Math.min(buf.length,20001-size),null);}catch{stop('KS_INPUT_IO','Could not read stdin.');}if(!n)break;size+=n;if(size>20000)stop('KS_INPUT_LIMIT','JSON exceeds 20000 UTF-8 bytes.');chunks.push(Buffer.from(buf.subarray(0,n)));}
  let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));}catch{stop('KS_INVALID_UTF8','Input must be valid UTF-8.');}
  let value;try{value=JSON.parse(raw);}catch{stop('KS_INVALID_JSON','Input must be valid JSON.');}
  if(!value||typeof value!=='object'||Array.isArray(value))stop('KS_INPUT_STRUCTURE','Expected a JSON object.');
  const stack=[[value,0]];let count=0;
  while(stack.length){const [v,depth]=stack.pop();if(++count>100000||depth>28)stop('KS_INPUT_STRUCTURE','JSON tree exceeds limits.');if(typeof v==='number'&&!Number.isFinite(v))stop('KS_INPUT_STRUCTURE','Non-finite number.');if(v&&typeof v==='object'){for(const k of Object.keys(v)){if(k==='__proto__'||k==='prototype'||k==='constructor')stop('KS_INPUT_STRUCTURE','Reserved property name.');stack.push([v[k],depth+1]);if(stack.length>100000)stop('KS_INPUT_STRUCTURE','JSON tree exceeds limits.');}}}
  return value;
 }
 try{
  const args=process.argv.slice(2);if(args.length!==1||!['--dry-run','--live'].includes(args[0]))stop('KS_USAGE','Use --dry-run or explicitly approved --live.');
  const input=readInput();
  const result=await lookup(input,{live:args[0]==='--live',key:process.env.NTS_SERVICE_KEY});
  const output=JSON.stringify(result,null,2)+'\n';
  if(Buffer.byteLength(output,'utf8')>8388608)stop('KS_OUTPUT_LIMIT','JSON result exceeds 8 MiB.');
  process.stdout.write(output);
 }catch(e){console.error(errors.has(e)?e.message:transportDiagnostic(e)??'KS_INVALID_INPUT: Operation failed. Review the input, documented limits and required configuration.');process.exitCode=1;}
}
