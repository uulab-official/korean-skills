// SPDX-License-Identifier: Apache-2.0
// Standalone bounded read-only JSON transport. No retries or redirects.
export function fail(message){throw new Error(message);}
export function object(value){if(!value||typeof value!=='object'||Array.isArray(value))fail('Expected object');return value;}
export function exact(value,keys){object(value);if(Object.keys(value).some(k=>!keys.includes(k)))fail('Unexpected input field');return value;}
export function count(value,label,max=100000000){
 if(typeof value==='string'&&/^\d{1,10}$/.test(value))value=Number(value);
 if(!Number.isSafeInteger(value)||value<0||value>max)fail('Invalid '+label);return value;
}
export function string(value,label,max=300,optional=false){
 if(optional&&(value==null||value===''))return null;
 if(typeof value!=='string'||!value.trim()||value.length>max||/[\u0000-\u001f\u007f]/u.test(value))fail('Invalid '+label);
 return value.trim();
}
export function digits(value,label,max=20,optional=false){
 if(optional&&(value==null||value===''))return null;
 if(Number.isSafeInteger(value)&&value>=0)value=String(value);
 if(typeof value!=='string'||!new RegExp('^[0-9]{1,'+max+'}$').test(value))fail('Invalid '+label);return value;
}
export function date(value,label,optional=false){
 const v=digits(value,label,8,optional);if(v===null)return null;
 if(v.length!==8||v.startsWith('0000'))fail('Invalid '+label);
 const day=v.slice(0,4)+'-'+v.slice(4,6)+'-'+v.slice(6),d=new Date(day+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==day)fail('Invalid '+label);return day;
}
export function array(value,label){
 if(value==null||value==='')return [];
 if(Array.isArray(value))return value;
 if(typeof value==='object')return [value];
 fail('Invalid '+label);
}
export async function requestJson(url,{fetcher=globalThis.fetch,maxBytes=1500000}={}){
 let r;
 try{r=await fetcher(url,{method:'GET',headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});}catch{fail('Official API request failed or timed out');}
 if(!r?.ok)fail('Official API HTTP error');
 const reader=r.body?.getReader();if(!reader)fail('Missing API response body');
 const chunks=[];let size=0;
 try{
  for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();fail('API response exceeds size limit');}chunks.push(value);}
  const text=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
  return JSON.parse(text);
 }catch{fail('Invalid or oversized official JSON response');}finally{reader.releaseLock();}
}
export function keyValue(key,env){
 if(typeof key!=='string'||!key.trim()||key.length>2048||/[\u0000-\u0020\u007f]/u.test(key))fail('Set '+env+' to your approved API credential');
 return key;
}
export function noKeyEcho(result,key){
 if(JSON.stringify(result).includes(key)&&key.length>=4)fail('Unexpected credential in official response');
 return result;
}
