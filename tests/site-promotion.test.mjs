import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSite,writeSite} from '../scripts/build-site.mjs';
import {prepareCandidate,verifyCandidate,PRODUCTION_ORIGIN} from '../scripts/site-promotion.mjs';
import {checkPages} from '../scripts/pages-preflight.mjs';
const sha='a'.repeat(40),run='12345',attempt='1';
function candidate(t,base=PRODUCTION_ORIGIN){
 const root=mkdtempSync(join(tmpdir(),'ks-promotion-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 writeSite(join(root,'site'),createSite({baseUrl:base}));return root;
}
test('candidate binds exact production manifest, trusted source and CI identity',t=>{
 const dir=candidate(t),receipt=prepareCandidate(dir,sha,run,attempt);
 assert.equal(receipt.origin,PRODUCTION_ORIGIN);assert.equal(receipt.pages,92);assert.equal(receipt.trustedRebuildMatched,true);
 assert.throws(()=>verifyCandidate(dir,sha,run,attempt));
 writeFileSync(join(dir,'provenance.sigstore.jsonl'),'synthetic proof, not a real signature\n');
 const v=verifyCandidate(dir,sha,run,attempt);assert.equal(v.proofFilePresent,true);assert.equal(v.signatureVerifiedByThisTool,false);assert.equal(v.liveDeploymentVerified,false);
 for(const [commit,id,a] of [['b'.repeat(40),run,attempt],[sha,'12346',attempt],[sha,run,'2']])assert.throws(()=>verifyCandidate(dir,commit,id,a));
 assert.throws(()=>prepareCandidate(dir,sha,run,attempt));
 writeFileSync(join(dir,'unexpected.txt'),'x');assert.throws(()=>verifyCandidate(dir,sha,run,attempt));rmSync(join(dir,'unexpected.txt'));
 writeFileSync(join(dir,'site','index.html'),'tampered');assert.throws(()=>verifyCandidate(dir,sha,run,attempt));
});
test('different origins and invalid identity cannot produce a promotion receipt',t=>{
 for(const base of ['', 'https://example.com/']){
  const dir=candidate(t,base);assert.throws(()=>prepareCandidate(dir,sha,run,attempt));
 }
 const dir=candidate(t);
 for(const args of [['main',run,attempt],[sha,'0',attempt],[sha,run,'x']])assert.throws(()=>prepareCandidate(dir,...args));
});
test('receipt cannot be edited to authorize a different origin, run or hash',t=>{
 const dir=candidate(t);prepareCandidate(dir,sha,run,attempt);
 writeFileSync(join(dir,'provenance.sigstore.jsonl'),'synthetic\n');
 const path=join(dir,'promotion.json'),original=JSON.parse(readFileSync(path,'utf8'));
 for(const patch of [{origin:'https://example.com/'},{ciRunId:'999'},{manifestSha256:'0'.repeat(64)},{signatureVerifiedByThisTool:true}]){
  writeFileSync(path,JSON.stringify({...original,...patch},null,2)+'\n');assert.throws(()=>verifyCandidate(dir,sha,run,attempt));
 }
});
const account='1'.repeat(32),token='SYNTHETIC-TOKEN';
const project={name:'korean-skills',subdomain:'korean-skills.pages.dev',production_branch:'main',source:{type:'github',config:{owner:'uulab-official',repo_name:'korean-skills',production_deployments_enabled:false,preview_deployment_setting:'none'}}};
function mock(p=project,pages=[[]]){
 const calls=[];const fetcher=async(url,opts)=>{
  assert.ok(url.startsWith('https://api.cloudflare.com/client/v4/accounts/'+account+'/pages/projects/korean-skills'));assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');assert.equal(opts.headers.authorization,'Bearer '+token);calls.push(url);
  const page=new URL(url).searchParams.get('page');
  return Response.json({success:true,result:page?pages[Number(page)-1]??[]:p,result_info:{total_pages:pages.length}});
 };return {calls,fetcher};
}
test('read-only Pages preflight accepts expected project with terminal builds',async()=>{
 const {fetcher,calls}=mock(project,[[{latest_stage:{name:'deploy',status:'success'}},{latest_stage:{name:'build',status:'failure'}}]]);
 const r=await checkPages({account,token,fetcher});assert.equal(r.deploymentsChecked,2);assert.equal(r.uploadPerformed,false);assert.equal(calls.length,2);
});
test('rejects wrong project, automatic deployment and unresolved concurrent builds',async()=>{
 for(const p of [{...project,subdomain:'elsewhere.pages.dev'},{...project,production_branch:'preview'},{...project,source:{...project.source,config:{...project.source.config,production_deployments_enabled:true}}}]){
  const {fetcher,calls}=mock(p);await assert.rejects(checkPages({account,token,fetcher}));assert.equal(calls.length,1);
 }
 for(const stage of [{name:'queued',status:'idle'},{name:'initialize',status:'active'},{name:'build',status:'success'},undefined]){
  const {fetcher}=mock(project,[[{latest_stage:stage}]]);await assert.rejects(checkPages({account,token,fetcher}),/queued, active or unresolved/);
 }
 const {fetcher}=mock(project,[Array.from({length:10},()=>({latest_stage:{name:'deploy',status:'success'}})),[{latest_stage:{name:'queued',status:'idle'}}]]);
 await assert.rejects(checkPages({account,token,fetcher}));
});
test('invalid credentials and failed API requests fail without exposing token or body',async()=>{
 for(const pair of [{account:'bad',token},{account,token:''},{account,token:'x\ninjected'}])await assert.rejects(checkPages({...pair,fetcher:()=>assert.fail('must not request')}));
 for(const fetcher of [async()=>new Response('PRIVATE-SENTINEL',{status:403}),async()=>{throw new Error(token);},async()=>new Response('PRIVATE-SENTINEL')]){
  await assert.rejects(checkPages({account,token,fetcher}),e=>!e.message.includes(token)&&!e.message.includes('PRIVATE-SENTINEL'));
 }
});
