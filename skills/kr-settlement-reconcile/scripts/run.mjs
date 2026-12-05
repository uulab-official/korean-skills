// SPDX-License-Identifier: Apache-2.0
import {readSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
function fail(m){throw new Error(m)}
function object(v,k="input"){if(!v||typeof v!=="object"||Array.isArray(v))fail("Invalid object: "+k);return v}
function list(v,k,max=10000){if(!Array.isArray(v)||v.length>max)fail("Invalid array: "+k);return v}
function string(v,k,max=200){if(typeof v!=="string"||!v.trim()||v.length>max)fail("Invalid string: "+k);return v}
function id(v,k){if(typeof v!=="string"||! /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))fail("Invalid identifier: "+k);return v}
function int(v,k,min=Number.MIN_SAFE_INTEGER,max=Number.MAX_SAFE_INTEGER){if(!Number.isSafeInteger(v)||v<min||v>max)fail("Invalid integer: "+k);return BigInt(v)}
function number(v){if(v>BigInt(Number.MAX_SAFE_INTEGER)||v<BigInt(Number.MIN_SAFE_INTEGER))fail("Result outside safe integer range");return Number(v)}
function date(v,k){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith("0000"))fail("Invalid date: "+k);const t=new Date(v+"T00:00:00.000Z");if(!Number.isFinite(+t)||t.toISOString().slice(0,10)!==v)fail("Invalid date: "+k);return v}
function instant(v,k){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.test(v))fail("Expected ISO timestamp with explicit offset: "+k);date(v.slice(0,10),k);const d=new Date(v);if(!Number.isFinite(+d))fail("Invalid timestamp: "+k);return +d}
function unique(set,key,label){if(set.has(key))fail("Duplicate "+label);set.add(key)}
function pathLabel(v){if(typeof v!=="string"||v.length>200||! /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(v)||v.split("/").some(x=>x==="."||x===".."))fail("Expected synthetic relative file label");return v}
function checklist(x,keys){object(x);const rows=list(x.items,"items",keys.length),mapped=new Map();for(const row of rows){object(row);const key=id(row.key,"key");if(!keys.includes(key)||mapped.has(key))fail("Unknown or duplicate checklist key");if(!["unknown","issue","reviewed","not-applicable"].includes(row.status))fail("Invalid status");const evidence=row.evidenceRef==null?null:id(row.evidenceRef,"evidenceRef");if(["reviewed","not-applicable"].includes(row.status)&&evidence===null)fail("Reviewed or not-applicable requires a reference");mapped.set(key,{key,status:row.status,evidenceRef:evidence});}const items=keys.map(key=>mapped.get(key)??{key,status:"unknown",evidenceRef:null});const unresolved=items.filter(v=>v.status==="unknown"||v.status==="issue").map(v=>v.key);return {state:unresolved.length?"review-required":"evidence-recorded",items,unresolved,legalApproval:false};}
function settlement(x){
 object(x);const expected=new Map(),actual=new Map(),tx=new Set();for(const v of list(x.expected,"expected")){object(v);const order=id(v.orderId,"orderId");if(expected.has(order))fail("Duplicate expected order");expected.set(order,int(v.won,"won"));}for(const v of list(x.transactions,"transactions")){object(v);unique(tx,id(v.transactionId,"transactionId"),"transaction");const order=id(v.orderId,"orderId");actual.set(order,(actual.get(order)??0n)+int(v.won,"won"));}let totalExpected=0n,totalActual=0n;const rows=[];const keys=[...new Set([...expected.keys(),...actual.keys()])].sort();for(const orderId of keys){const e=expected.get(orderId),a=actual.get(orderId);totalExpected+=e??0n;totalActual+=a??0n;const delta=(a??0n)-(e??0n);rows.push({orderId,expectedWon:e===undefined?null:number(e),actualWon:a===undefined?null:number(a),deltaWon:number(delta),state:e===undefined?"unexpected":a===undefined?"missing":delta===0n?"matched":delta>0n?"over":"under"});}return {rows,expectedWon:number(totalExpected),actualWon:number(totalActual),deltaWon:number(totalActual-totalExpected),unmatchedCount:rows.filter(v=>v.state!=="matched").length};
}
export const run=settlement;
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
