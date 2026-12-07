// SPDX-License-Identifier: Apache-2.0
// Synchronized standalone official JSON transport. No retries or redirects.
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
const diagnostics=new WeakMap();
const messages={
 KS_API_RATE_LIMIT:'Official API rate limit reached. Do not retry automatically.',
 KS_API_AUTH:'Official API credential or access rejected.',
 KS_API_UNAVAILABLE:'Official API service temporarily unavailable.',
 KS_API_HTTP:'Official API returned an unsuccessful HTTP status.',
 KS_API_TIMEOUT:'Official API request or response timed out.',
 KS_API_NETWORK:'Official API connection failed.',
 KS_API_REDIRECT:'Unexpected official API response URL or redirect.',
 KS_API_SIZE:'Official API response exceeds the byte limit.',
 KS_API_JSON:'Invalid or unsupported official JSON response.'
};
function apiError(code,retryAfterSeconds=null){
 const message=code+': '+messages[code]+(retryAfterSeconds===null?'':' Retry-After: '+retryAfterSeconds+' seconds.');
 const e=new Error(message);e.code=code;
 if(retryAfterSeconds!==null)e.retryAfterSeconds=retryAfterSeconds;
 diagnostics.set(e,message);return e;
}
// Only errors constructed by this module may supply a CLI diagnostic.
export function transportDiagnostic(error){return diagnostics.get(error)??null;}
function retryAfter(response){
 const value=response.headers?.get('retry-after');
 if(typeof value!=='string'||! /^\d{1,5}$/.test(value))return null;
 const seconds=Number(value);
 return seconds<=86400?seconds:null;
}
function cancelBody(response){
 try{Promise.resolve(response?.body?.cancel()).catch(()=>{});}catch{}
}
function boundedJsonTree(value){
 const stack=[[value,0]];let visited=0;
 while(stack.length){
  const [v,depth]=stack.pop();
  if(++visited>100000||depth>28||typeof v==='number'&&!Number.isFinite(v))return false;
  if(v&&typeof v==='object')for(const k of Object.keys(v)){
   if(['__proto__','prototype','constructor'].includes(k))return false;
   stack.push([v[k],depth+1]);if(stack.length>100000)return false;
  }
 }
 return !!value&&typeof value==='object'&&!Array.isArray(value);
}
const endpoints=new Map([
 ['https://www.law.go.kr/DRF/lawSearch.do','GET'],
 ['https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo','GET'],
 ['https://api.odcloud.kr/api/nts-businessman/v1/status','POST']
]);
export async function requestJson(url,{fetcher=globalThis.fetch,maxBytes=1500000,method='GET',body,timeoutMs=10000}={}){
 if(!(url instanceof URL)||url.username||url.password||url.hash||
    endpoints.get(url.origin+url.pathname)!==method||
    !Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>1500000||
    !Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>10000||
    (method==='POST'?typeof body!=='string'||Buffer.byteLength(body,'utf8')>20000:body!==undefined))
  fail('Invalid official transport configuration');
 const controller=new AbortController();
 let expired=false,reader=null,timer;
 const deadline=new Promise((_,reject)=>{
  timer=setTimeout(()=>{
   expired=true;controller.abort();
   if(reader)try{Promise.resolve(reader.cancel()).catch(()=>{});}catch{}
   reject(apiError('KS_API_TIMEOUT'));
  },timeoutMs);
 });
 async function perform(){
  let r;
  try{r=await fetcher(url,{method,headers:{accept:'application/json',...(method==='POST'?{'content-type':'application/json'}:{})},
    ...(method==='POST'?{body}:{}),redirect:'error',credentials:'omit',cache:'no-store',signal:controller.signal});}
  catch{throw apiError(expired?'KS_API_TIMEOUT':'KS_API_NETWORK');}
  if(expired){cancelBody(r);throw apiError('KS_API_TIMEOUT');}
  if(r?.redirected||(r?.url&&r.url!==url.href)||r?.status>=300&&r.status<400){
   cancelBody(r);throw apiError('KS_API_REDIRECT');
  }
  if(!r?.ok){
   const status=r?.status;
   const code=status===429?'KS_API_RATE_LIMIT':[401,403].includes(status)?'KS_API_AUTH':
    [502,503,504].includes(status)?'KS_API_UNAVAILABLE':'KS_API_HTTP';
   const wait=[429,503].includes(status)?retryAfter(r):null;
   cancelBody(r);throw apiError(code,wait);
  }
  const declared=r.headers?.get('content-length');
  if(typeof declared==='string'&&/^\d+$/.test(declared)&&Number(declared)>maxBytes){
   cancelBody(r);throw apiError('KS_API_SIZE');
  }
  reader=r.body?.getReader();
  if(!reader)throw apiError('KS_API_JSON');
  const chunks=[];let size=0,finished=false;
  try{
   for(;;){
    const {value,done}=await reader.read();
    if(expired)throw apiError('KS_API_TIMEOUT');
    if(done){finished=true;break;}
    size+=value.byteLength;
    if(size>maxBytes)throw apiError('KS_API_SIZE');
    chunks.push(value);
   }
   const payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
   if(!boundedJsonTree(payload))throw apiError('KS_API_JSON');
   return payload;
  }catch(e){
   if(transportDiagnostic(e))throw e;
   throw apiError(expired?'KS_API_TIMEOUT':'KS_API_JSON');
  }finally{
   if(!finished)try{Promise.resolve(reader.cancel()).catch(()=>{});}catch{}
   try{reader.releaseLock();}catch{}
   reader=null;
  }
 }
 try{return await Promise.race([perform(),deadline]);}
 finally{clearTimeout(timer);}
}
export function keyValue(key,env){
 if(typeof key!=='string'||!key.trim()||key.length>2048||/[\u0000-\u0020\u007f]/u.test(key))fail('Set '+env+' to your approved API credential');
 return key;
}
export function noKeyEcho(result,key){
 if(key.length>=4){
  const stack=[result];
  while(stack.length){
   const value=stack.pop();
   if(typeof value==='string'&&value.includes(key))fail('Unexpected credential in official response');
   if(value&&typeof value==='object')stack.push(...Object.values(value));
  }
 }
 return result;
}
