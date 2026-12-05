// SPDX-License-Identifier: Apache-2.0
import {readSync} from 'node:fs';
// A bounded read before decoding; never echo data or JSON parser exception text.
export function readBoundedObject(maxBytes=1000000){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>2*1024*1024)throw new Error('Invalid internal input limit');
 const chunks=[],buf=Buffer.alloc(8192);let size=0;
 for(;;){
  let n;try{n=readSync(0,buf,0,Math.min(buf.length,maxBytes+1-size),null);}catch{throw new Error('KS_INPUT_IO: Could not read stdin.');}
  if(!n)break;size+=n;if(size>maxBytes)throw new Error('KS_INPUT_LIMIT: Input exceeds byte limit.');
  chunks.push(Buffer.from(buf.subarray(0,n)));
 }
 let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));}catch{throw new Error('KS_INVALID_UTF8: Input must be valid UTF-8.');}
 let value;try{value=JSON.parse(raw);}catch{throw new Error('KS_INVALID_JSON: Input must be valid JSON.');}
 if(!value||typeof value!=='object'||Array.isArray(value)||!safeJsonTree(value))throw new Error('KS_INPUT_STRUCTURE: Expected a bounded JSON object without reserved properties.');
 return value;
}
export function safeJsonTree(value,{maxDepth=28,maxNodes=100000}={}){
 const stack=[[value,0]];let count=0;
 while(stack.length){
  const [v,depth]=stack.pop();
  if(++count>maxNodes||depth>maxDepth||typeof v==='number'&&!Number.isFinite(v))return false;
  if(v&&typeof v==='object'){
   for(const k of Object.keys(v)){
    if(k==='__proto__'||k==='prototype'||k==='constructor')return false;
    stack.push([v[k],depth+1]);if(stack.length>maxNodes)return false;
   }
  }
 }
 return true;
}
