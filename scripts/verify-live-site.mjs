#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Read-only deployment verification from trusted local sources.
// Never trust a remote manifest to choose URLs, expected bytes or destinations.
import {createSite,normalizeBase,publicPath} from './build-site.mjs';
import {createHash} from 'node:crypto';
import {realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const MAX_FILE=2*1024*1024,MAX_TOTAL=32*1024*1024,MAX_FILES=2000;
const TIMEOUT_MS=10000,WHOLE_TIMEOUT_MS=180000;
const hash=b=>createHash('sha256').update(b).digest('hex');
const fail=m=>{throw new Error(m);};
const MIME={
 '.html':['text/html'],'.css':['text/css'],'.js':['application/javascript','text/javascript'],
 '.txt':['text/plain'],'.json':['application/json'],'.xml':['application/xml','text/xml']
};
function contentType(path){
 const type=MIME[path.slice(path.lastIndexOf('.'))];if(!type)fail('Unexpected public asset type');return type;
}
function cspParts(value){return value.trim().split(';').map(s=>s.trim().replace(/\s+/g,' ')).filter(Boolean).sort();}
function equalParts(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function headerPolicy(site){
 const fields=new Map(site.files.get('_headers').split('\n').filter(l=>l.startsWith('  ')).map(l=>{
  const i=l.indexOf(':');return [l.slice(2,i).toLowerCase(),l.slice(i+1).trim()];
 }));
 for(const k of ['content-security-policy','x-content-type-options','x-frame-options','referrer-policy','permissions-policy'])if(!fields.has(k))fail('Incomplete trusted security policy');
 return fields;
}
function checkHeaders(headers,expected,path,{indexable=true}={}){
 for(const [k,value] of expected){
  const actual=headers.get(k);
  const okay=k==='content-security-policy'
   ?!!actual&&equalParts(cspParts(actual),cspParts(value))
   :k==='permissions-policy'
    ?!!actual&&equalParts(actual.split(',').map(s=>s.trim().replace(/\s+/g,'')).sort(),value.split(',').map(s=>s.trim().replace(/\s+/g,'')).sort())
    :actual?.trim().toLowerCase()===value.toLowerCase();
  if(!okay)fail('Security header mismatch: '+path+' '+k);
 }
 if(indexable&&/(?:^|[\s,:])(?:noindex|none)(?:$|[\s,])/i.test(headers.get('x-robots-tag')??''))fail('Unexpected indexing restriction: '+path);
}
async function limitedBody(response,size,path){
 const reader=response.body?.getReader();if(!reader)fail('Missing body: '+path);
 let total=0;const chunks=[];
 try{
  for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;
   if(total>MAX_FILE||total>size)fail('Response exceeds trusted size: '+path);
   chunks.push(Buffer.from(value));
  }
 }catch(e){try{await reader.cancel();}catch{}throw e;}finally{reader.releaseLock();}
 if(total!==size)fail('Response size mismatch: '+path);
 return Buffer.concat(chunks,total);
}
async function discard(response){try{await response.body?.cancel();}catch{}}
export async function verifyLiveSite(baseUrl,{fetcher=globalThis.fetch,concurrency=4}={}){
 const base=normalizeBase(baseUrl);
 if(!base)fail('Explicit approved HTTPS base URL required');
 if(!Number.isSafeInteger(concurrency)||concurrency<1||concurrency>4)fail('Concurrency must be 1–4');
 const expected=createSite({baseUrl:base}),policy=headerPolicy(expected);
 const publicFiles=[...expected.files].filter(([p])=>p!=='_headers'&&p!=='404.html').sort(([a],[b])=>a==='site-manifest.json'?-1:b==='site-manifest.json'?1:a<b?-1:1);
 const size=publicFiles.reduce((n,[,v])=>n+Buffer.byteLength(v,'utf8'),0);
 if(publicFiles.length>MAX_FILES||size>MAX_TOTAL)fail('Trusted site exceeds verification limit');
 const overall=AbortSignal.timeout(WHOLE_TIMEOUT_MS);
 const checked=[];
 async function responseFor(url){
  let response;try{response=await fetcher(url,{method:'GET',redirect:'manual',credentials:'omit',headers:{'cache-control':'no-cache',accept:'*/*'},signal:AbortSignal.any([overall,AbortSignal.timeout(TIMEOUT_MS)])});}
  catch{fail('HTTPS request failed or timed out: '+url.pathname);}
  return response;
 }
 async function inspect(path,content,requestPath=publicPath(path),status=200){
  const url=new URL(requestPath,base),bytes=Buffer.from(content,'utf8');
  // URL paths originate exclusively from the trusted build or fixed probes.
  const r=await responseFor(url);
  try{
   if(r.status!==status)fail('Unexpected HTTP '+r.status+': '+url.pathname);
   if(r.redirected||(r.url&&r.url!==url.href))fail('Unexpected redirect: '+url.pathname);
   checkHeaders(r.headers,policy,url.pathname,{indexable:status===200&&path.endsWith('.html')});
   if(!contentType(path).includes((r.headers.get('content-type')??'').split(';')[0].trim().toLowerCase()))fail('Content-Type mismatch: '+url.pathname);
   const raw=await limitedBody(r,bytes.length,url.pathname);
   if(!raw.equals(bytes))fail('Live bytes differ from trusted rebuild: '+url.pathname);
   return {path,url:url.href,status,bytes:raw.length,sha256:hash(raw)};
  }catch(e){await discard(r);throw e;}
 }
 // Reject a stale/mismatched deployment before probing all assets.
 const manifest=publicFiles.shift();
 if(manifest?.[0]!=='site-manifest.json')fail('Trusted manifest missing');
 checked.push(await inspect(...manifest));
 // Bounded batches ensure no unbounded in-flight requests on failure.
 for(let i=0;i<publicFiles.length;i+=concurrency){
  const batch=await Promise.allSettled(publicFiles.slice(i,i+concurrency).map(([p,v])=>inspect(p,v)));
  const rejected=batch.find(r=>r.status==='rejected');
  if(rejected)throw rejected.reason;
  checked.push(...batch.map(r=>r.value));
 }
 const notFound=await inspect('404.html',expected.files.get('404.html'),'__ks_missing_probe__/not-a-page-20261205',404);
 // Cloudflare Pages redirects physical HTML URLs to canonical routes. Do not
 // follow arbitrary Location values: only accept the exact trusted destination.
 const redirects=[];
 for(const path of ['index.html','tools.html','workflow.html','skills/kr-korean-currency/index.html']){
  const from=new URL(path,base),to=new URL(publicPath(path),base);
  const r=await responseFor(from);
  try{
   const location=r.headers.get('location');
   if(![301,302,307,308].includes(r.status)||!location||new URL(location,from).href!==to.href)fail('Canonical redirect mismatch: '+from.pathname);
   redirects.push({from:from.href,to:to.href,status:r.status});
  }finally{await discard(r);}
 }
 // A deployment can change during the probe; recheck the trusted manifest.
 await inspect(...manifest);
 return {schemaVersion:1,version:expected.manifest.version,baseUrl:base,
  publicFilesVerified:checked.length,pagesVerified:checked.filter(x=>x.path.endsWith('.html')).length,
  bytesVerified:checked.reduce((n,r)=>n+r.bytes,0),canonicalRedirects:redirects,
  missingRouteStatus:notFound.status,missingRouteVerified:true,securityHeadersVerified:true,
  liveDeploymentVerified:true,trustedRebuildMatched:true,checkedAt:new Date().toISOString(),
  geographicCoverage:'single verifier location',browserInteractionVerified:false,
  publisherAuthenticated:false,externalApiTestsVerified:false};
}
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
 try{
  const args=process.argv.slice(2);
  if(args.length!==2||args[0]!=='--base-url')fail('Usage: node scripts/verify-live-site.mjs --base-url <approved HTTPS Pages address>');
  console.log(JSON.stringify(await verifyLiveSite(args[1]),null,2));
 }catch(e){console.error(e instanceof Error?e.message:'Live deployment verification failed');process.exitCode=1;}
}
