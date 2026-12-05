// SPDX-License-Identifier: Apache-2.0
import {readSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
function fail(m){throw new Error(m)}
function exact(v,keys,label){if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))fail("Invalid object or unknown field: "+label);return v}
function id(v,label){if(typeof v!=="string"||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))fail("Invalid reference: "+label);return v}
function day(v,label){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith("0000"))fail("Invalid date: "+label);const d=new Date(v+"T00:00:00Z");if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)fail("Invalid date: "+label);return v}
function integer(v,label,min=0,max=Number.MAX_SAFE_INTEGER){if(!Number.isSafeInteger(v)||v<min||v>max)fail("Invalid integer: "+label);return BigInt(v)}
function array(v,label,max=1000){if(!Array.isArray(v)||v.length>max)fail("Invalid array: "+label);return v}
function safe(v){if(v>BigInt(Number.MAX_SAFE_INTEGER)||v<BigInt(Number.MIN_SAFE_INTEGER))fail("Result outside safe integer range");return Number(v)}
function div(n,d,mode){if(!["floor","ceil","half-up"].includes(mode)||n<0n||d<=0n)fail("Invalid rounding or division");return n/d+(mode==="ceil"&&n%d!==0n||mode==="half-up"&&2n*(n%d)>=d?1n:0n)}
function incomePrep(x){
 exact(x,["taxYear","records"],"input");integer(x.taxYear,"taxYear",1900,9999);
 const seen=new Set(),evidence=new Map(),buckets={income:{business:0n,"non-business":0n,unclassified:0n},expense:{business:0n,"non-business":0n,unclassified:0n}};
 const records=array(x.records,"records").map(e=>{
  exact(e,["ref","date","kind","scope","amountWon","evidenceRef"],"record");
  const ref=id(e.ref,"record"),date=day(e.date,"date");if(seen.has(ref)||Number(date.slice(0,4))!==x.taxYear)fail("Duplicate record or date outside tax year");seen.add(ref);
  if(!["income","expense"].includes(e.kind)||!["business","non-business","unclassified"].includes(e.scope))fail("Invalid kind or scope");
  const amount=integer(e.amountWon,"amountWon",Number.MIN_SAFE_INTEGER);if(amount===0n)fail("Zero amount record");
  const proof=e.evidenceRef==null?null:id(e.evidenceRef,"evidenceRef");
  if(proof!==null){if(!evidence.has(proof))evidence.set(proof,[]);evidence.get(proof).push(ref);}
  buckets[e.kind][e.scope]+=amount;
  return {ref,date,kind:e.kind,scope:e.scope,amountWon:e.amountWon,evidenceRef:proof,reviewFlags:[...(proof===null?["missing-evidence"]:[]),...(e.scope==="unclassified"?["unclassified"]:[]),...(amount<0n?["negative-adjustment-review"]:[])]};
 });
 records.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:a.ref<b.ref?-1:a.ref>b.ref?1:0);
 const repeatedEvidence=[...evidence].filter(([,refs])=>refs.length>1).map(([ref,refs])=>({evidenceRef:ref,recordRefs:refs.sort()})).sort((a,b)=>a.evidenceRef<b.evidenceRef?-1:1);
 const totals={};for(const kind of ["income","expense"]){totals[kind]=Object.fromEntries(Object.entries(buckets[kind]).map(([k,v])=>[k,safe(v)]));totals[kind].all=safe(Object.values(buckets[kind]).reduce((a,b)=>a+b,0n));}
 return {taxYear:x.taxYear,recordCount:records.length,totals,businessRecordedNetWon:safe(buckets.income.business-buckets.expense.business),records,missingEvidenceRefs:records.filter(r=>!r.evidenceRef).map(r=>r.ref),unclassifiedRefs:records.filter(r=>r.scope==="unclassified").map(r=>r.ref),repeatedEvidence,reviewRequired:true,deductibilityVerified:false,taxableIncomeDetermined:false,filingPerformed:false};
}
export const run=incomePrep;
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
