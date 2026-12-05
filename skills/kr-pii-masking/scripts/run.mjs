// SPDX-License-Identifier: Apache-2.0
import {readSync,realpathSync} from 'node:fs';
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
function masking(x){
 obj(x);
 if(!Object.hasOwn(x,"type")||!Object.hasOwn(x,"value")||Object.keys(x).some(k=>!["type","value","visibleSuffix"].includes(k)))fail("Invalid masking input fields");
 if(!["phone","account","resident-id","name","email","other"].includes(x.type))fail("Unsupported field type");
 const value=x.value;
 // Count Unicode code points just as the public JSON schema does. Reject
 // controls and isolated surrogates rather than silently retaining ambiguity.
 if(typeof value!=="string"||value.length>2000||!value.trim()||/[\u0000-\u001f\u007f-\u009f\uD800-\uDFFF]/u.test(value))fail("Invalid masking value");
 const chars=Array.from(value);
 if(chars.length>1000)fail("Invalid masking value length");
 const suffix=Number(int(Object.hasOwn(x,"visibleSuffix")?x.visibleSuffix:0,"visibleSuffix",0,4));
 const full=()=>({masked:"*".repeat(chars.length)});
 if(suffix===0)return full();
 if(!["phone","account"].includes(x.type)||/[^0-9 -]/.test(value)||!/[0-9]/.test(value))fail("Partial visibility allowed only for digit-based phone/account inputs");
 const digits=value.replace(/[ -]/g,"");
 // Even when a caller requests four visible digits, never disclose them
 // unless at least four other digits remain hidden. Short values fall back
 // to full masking. This is a conservative project policy, not a legal rule.
 if(digits.length-suffix<4)return full();
 return {masked:"*".repeat(digits.length-suffix)+digits.slice(-suffix)};
}
export const run=masking;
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
