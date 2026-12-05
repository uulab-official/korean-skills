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
function annualLeave(x){
 exact(x,["asOf","events"],"input");const asOf=day(x.asOf,"asOf"),seen=new Set(),grants=new Map();
 let previous="",granted=0n,used=0n,expired=0n;
 for(const e of array(x.events,"events")){
  exact(e,["ref","date","kind","grantRef","minutes","evidenceRef"],"event");
  const ref=id(e.ref,"event"),date=day(e.date,"date"),g=id(e.grantRef,"grantRef"),evidenceRef=id(e.evidenceRef,"evidenceRef"),amount=integer(e.minutes,"minutes",1,100000000);
  if(seen.has(ref)||date<previous||date>asOf)fail("Duplicate event, unsorted dates or event after asOf");
  seen.add(ref);previous=date;
  if(e.kind==="grant"){
   if(grants.has(g))fail("Duplicate grant reference");
   grants.set(g,{grantRef:g,grantedOn:date,granted:amount,used:0n,expired:0n,balance:amount,evidenceRef});granted+=amount;
  }else if(e.kind==="use"||e.kind==="expire"){
   const row=grants.get(g);
   if(!row||row.balance<amount)fail("Unknown grant or insufficient minutes");
   row.balance-=amount;
   if(e.kind==="use"){row.used+=amount;used+=amount;}else{row.expired+=amount;expired+=amount;}
  }else fail("Invalid event kind");
 }
 return {asOf,eventsProcessed:seen.size,grantedMinutes:safe(granted),usedMinutes:safe(used),recordedExpiredMinutes:safe(expired),balanceMinutes:safe(granted-used-expired),grants:[...grants.values()].map(g=>({grantRef:g.grantRef,grantedOn:g.grantedOn,grantedMinutes:safe(g.granted),usedMinutes:safe(g.used),recordedExpiredMinutes:safe(g.expired),balanceMinutes:safe(g.balance),grantEvidenceRef:g.evidenceRef})),statutoryEntitlementDetermined:false,expirationLegalityVerified:false};
}
export const run=annualLeave;
function main(){try{const chunks=[];const buffer=Buffer.alloc(8192);let size=0;for(;;){const n=readSync(0,buffer,0,buffer.length,null);if(!n)break;size+=n;if(size>1000000)fail('Input too large');chunks.push(Buffer.from(buffer.subarray(0,n)));}const input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));console.log(JSON.stringify(run(input),null,2));}catch{console.error('Invalid input or calculation range. Review the skill guide.');process.exitCode=1;}}
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})())main();
