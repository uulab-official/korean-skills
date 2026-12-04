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
function masking(x){obj(x);const value=str(x.value,"value",1000);const chars=Array.from(value);if(!["phone","account","resident-id","name","email","other"].includes(x.type))fail("Unsupported field type");const suffix=int(x.visibleSuffix??0,"visibleSuffix",0,4);if(suffix>0n&&!(["phone","account"].includes(x.type)&&/^[0-9 -]+$/.test(value)))fail("Partial visibility allowed only for validated digit-only phone/account inputs");const cleaned=suffix>0n?value.replace(/[ -]/g,""):value;const out=Array.from(cleaned);if(suffix===0n||out.length<=Number(suffix))return {masked:"*".repeat(chars.length)};return {masked:"*".repeat(out.length-Number(suffix))+out.slice(-Number(suffix)).join("")};}
export const run=masking;
if(process.argv[1] && (()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
  try{const raw=readFileSync(0,'utf8');if(raw.length>1000000)fail('Input too large');const result=run(JSON.parse(raw));process.stdout.write(JSON.stringify(result,null,2)+'\n');}catch(error){console.error(error instanceof SyntaxError?'Invalid JSON':error instanceof Error?error.message:'Invalid input');process.exitCode=1;}
}
