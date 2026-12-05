// SPDX-License-Identifier: Apache-2.0
import {readSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const ENDPOINT='https://api.odcloud.kr/api/nts-businessman/v1/status';
const SOURCE='https://www.data.go.kr/data/15081808/openapi.do';
function fail(message){throw new Error(message);}
export function prepare(input){
 if(!input||!Array.isArray(input.businessNumbers)||input.businessNumbers.length<1||input.businessNumbers.length>100)fail('Provide 1–100 business numbers.');
 const numbers=input.businessNumbers.map(value=>{
  if(typeof value!=='string'||! /^(?:[0-9]{10}|[0-9]{3}-[0-9]{2}-[0-9]{5})$/.test(value.trim()))fail('Invalid business number format.');
  return value.trim().replace(/-/g,'');
 });
 if(new Set(numbers).size!==numbers.length)fail('Duplicate business numbers.');
 return numbers;
}
function safeCode(value){return typeof value==='string'&&/^[0-9]{1,8}$/.test(value)?value:null;}
function safeDate(value){
 if(typeof value!=='string'||!/^[0-9]{8}$/.test(value))return null;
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
async function readLimited(response){
 const reader=response.body?.getReader();if(!reader)fail('Missing response body.');
 const chunks=[];let size=0;try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>1000000){await reader.cancel();fail('Response exceeds limit.');}chunks.push(value);}}finally{reader.releaseLock();}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{fail('Invalid JSON response.');}
}
export async function lookup(input,{live=false,key,fetcher=globalThis.fetch,clock=()=>new Date()}={}){
 const numbers=prepare(input);
 if(!live)return {mode:'dry-run',host:'api.odcloud.kr',count:numbers.length,networkCalled:false,source:SOURCE};
 if(typeof key!=='string'||!key.trim()||key.length>2048)fail('Set NTS_SERVICE_KEY to your approved decoded API key.');
 const url=new URL(ENDPOINT);url.searchParams.set('serviceKey',key);url.searchParams.set('returnType','JSON');
 let response;
 try{response=await fetcher(url,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({b_no:numbers}),redirect:'error',signal:AbortSignal.timeout(10000)});}catch{fail('Official API request failed or timed out.');}
 if(!response.ok)fail('Official API returned HTTP '+Number(response.status)+'.');
 let payload;try{payload=await readLimited(response);}catch{fail('Official API response invalid or exceeds size limit.');}
 return {mode:'live',source:SOURCE,checkedAt:clock().toISOString(),records:normalize(payload,numbers),identityVerified:false};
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
 }catch(e){console.error(errors.has(e)?e.message:'KS_INVALID_INPUT: Operation failed. Review the input, documented limits and required configuration.');process.exitCode=1;}
}
