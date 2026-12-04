// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from 'node:fs';
import {realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
function fail(message){throw new Error(message);}
function obj(x){if(!x||typeof x!=="object"||Array.isArray(x))fail("Expected object");return x;}
function int(x,key,min=0,max=Number.MAX_SAFE_INTEGER){if(!Number.isSafeInteger(x)||x<min||x>max)fail("Invalid integer: "+key);return BigInt(x);}
function safe(x){if(x>BigInt(Number.MAX_SAFE_INTEGER)||x<BigInt(Number.MIN_SAFE_INTEGER))fail("Result outside safe integer range");return Number(x);}
function bps(x,key){return int(x,key,0,10000);}
function round(n,d,mode){if(n<0n||d<=0n)fail("Invalid rounding operands");if(mode==="floor")return n/d;if(mode==="ceil")return (n+d-1n)/d;if(mode==="half-up")return (2n*n+d)/(2n*d);return fail("rounding must be floor, ceil or half-up");}
function arr(x,key,min=0){if(!Array.isArray(x)||x.length<min||x.length>10000)fail("Invalid array: "+key);return x;}
function sumAmounts(x,key){return arr(x,key).reduce((s,v)=>s+int(v,key),0n);}
function str(x,key,max=5000){if(typeof x!=="string"||!x.trim()||x.length>max)fail("Invalid string: "+key);return x;}
function currency(x){return int(x,"amount");}
function inventory(x){obj(x);const days=int(x.observedDays,"observedDays",1),sold=int(x.soldUnits,"soldUnits"),stock=int(x.stock,"stock"),incoming=int(x.incoming??0,"incoming"),reserved=int(x.reserved??0,"reserved"),lead=int(x.leadDays,"leadDays"),safety=int(x.safetyUnits,"safetyUnits"),pack=int(x.packSize??1,"packSize",1);const available=stock+incoming-reserved;const demand=round(sold*lead,days,"ceil");const target=demand+safety;const gap=target>available?target-available:0n;return {inventoryPosition:safe(available),leadDemandUnits:safe(demand),reorderPoint:safe(target),suggestedOrderUnits:safe(round(gap,pack,"ceil")*pack),stockDaysFloor:sold===0n?null:safe(stock*days/sold)};}
export const run=inventory;
if(process.argv[1] && (()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
  try{const raw=readFileSync(0,'utf8');if(raw.length>1000000)fail('Input too large');const result=run(JSON.parse(raw));process.stdout.write(JSON.stringify(result,null,2)+'\n');}catch(error){console.error(error instanceof SyntaxError?'Invalid JSON':error instanceof Error?error.message:'Invalid input');process.exitCode=1;}
}
