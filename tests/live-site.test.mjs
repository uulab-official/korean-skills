import test from 'node:test';
import assert from 'node:assert/strict';
import {createSite,publicPath} from '../scripts/build-site.mjs';
import {verifyLiveSite} from '../scripts/verify-live-site.mjs';

const base='https://example.com/korean-skills/';
function fixture(mutate=()=>{}){
 const site=createSite({baseUrl:base}),calls=[],routes=new Map();
 const headers=Object.fromEntries(site.files.get('_headers').split('\n').filter(l=>l.startsWith('  ')).map(l=>{const i=l.indexOf(':');return[l.slice(2,i),l.slice(i+1).trim()];}));
 const types={html:'text/html; charset=utf-8',css:'text/css',js:'application/javascript',txt:'text/plain',json:'application/json',xml:'text/xml'};
 for(const [path,body] of site.files){
  if(path==='_headers'||path==='404.html')continue;
  routes.set(new URL(publicPath(path),base).href,{path,body,status:200,headers:{...headers,'content-type':types[path.split('.').at(-1)]}});
 }
 const missing=new URL('__ks_missing_probe__/not-a-page-20261205',base).href;
 routes.set(missing,{path:'404.html',body:site.files.get('404.html'),status:404,headers:{...headers,'content-type':'text/html'}});
 for(const path of ['index.html','tools.html','workflow.html','skills/kr-korean-currency/index.html']){
  routes.set(new URL(path,base).href,{path,body:'',status:308,headers:{location:new URL(publicPath(path),base).href}});
 }
 const fetcher=async(url,options)=>{
  assert.ok(url.href.startsWith(base));assert.equal(options.method,'GET');assert.equal(options.redirect,'manual');assert.equal(options.credentials,'omit');assert.ok(options.signal instanceof AbortSignal);
  calls.push(url.href);const original=routes.get(url.href);assert.ok(original,url.href);
  const row=structuredClone(original);mutate(row,url,calls);return new Response(row.body,{status:row.status,headers:row.headers});
 };
 return {site,calls,fetcher};
}
test('all public files, canonical routes and a true 404 match the trusted source',async()=>{
 const {site,calls,fetcher}=fixture();const result=await verifyLiveSite(base,{fetcher});
 assert.equal(result.pagesVerified,91);assert.equal(result.publicFilesVerified,site.files.size-2);
 assert.deepEqual(result.canonicalRedirects.map(r=>[r.from,r.to]),['index.html','tools.html','workflow.html','skills/kr-korean-currency/index.html'].map(path=>[new URL(path,base).href,new URL(publicPath(path),base).href]));
 assert.equal(result.missingRouteStatus,404);assert.equal(result.liveDeploymentVerified,true);
 assert.equal(result.publisherAuthenticated,false);assert.equal(result.browserInteractionVerified,false);
 assert.equal(calls[0],new URL('site-manifest.json',base).href);assert.equal(calls.at(-1),calls[0]);
 assert.equal(calls.length,result.publicFilesVerified+result.canonicalRedirects.length+2);
});
test('stale manifest fails before other pages are requested',async()=>{
 const {calls,fetcher}=fixture(row=>{if(row.path==='site-manifest.json')row.body='stale';});
 await assert.rejects(verifyLiveSite(base,{fetcher}),/Response size mismatch|Live bytes differ/);assert.equal(calls.length,1);
});
test('body tampering, extra bytes, MIME and security header drift are rejected',async()=>{
 for(const change of [
  row=>{row.body='x'+row.body.slice(1);},
  row=>{row.body+='extra';},
  row=>{row.headers['content-type']='text/html';},
  row=>{delete row.headers['X-Frame-Options'];},
  row=>{row.headers['Content-Security-Policy']+="; script-src https:";}
 ]){
  const {fetcher}=fixture(row=>{if(row.path==='tools-ui.js')change(row);});
  await assert.rejects(verifyLiveSite(base,{fetcher}));
 }
});
test('soft 404, unsafe redirect, noindex and mid-probe deployment drift fail',async()=>{
 for(const change of [
  row=>{if(row.path==='404.html')row.status=200;},
  row=>{if(row.status===308)row.headers.location='https://elsewhere.example/';},
  row=>{if(row.path==='tools.html'&&row.status===200)row.headers['X-Robots-Tag']='noindex';},
  (row,url,calls)=>{if(row.path==='site-manifest.json'&&calls.length>1)row.body='new deployment';}
 ]){
  const {fetcher}=fixture(change);await assert.rejects(verifyLiveSite(base,{fetcher}));
 }
});
test('no external probe without explicit HTTPS base and bounded concurrency',async()=>{
 for(const value of [undefined,'','http://example.com','https://user:pass@example.com','https://example.com/?secret=1']){
  await assert.rejects(verifyLiveSite(value,{fetcher:()=>assert.fail('network must not run')}));
 }
 for(const n of [0,5,1.5])await assert.rejects(verifyLiveSite(base,{concurrency:n,fetcher:()=>assert.fail('network must not run')}));
});
