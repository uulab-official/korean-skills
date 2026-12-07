import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {reviewWorkflow,runReviewedWorkflow} from '../scripts/reviewed-workflow.mjs';
import {profileFor,invoke,toolDefinitions} from '../scripts/mcp-tools.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const cli=fileURLToPath(new URL('scripts/ks.mjs',root));
const call=(args,input)=>spawnSync(process.execPath,[cli,...args],{input:JSON.stringify(input),encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024});
const local=(id,won=1,dependsOn=[])=>({id,target:'kr-korean-currency',dependsOn,input:{won}});
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
test('review binds actual inputs, scope and trusted runtime; local execution matches registered helpers',()=>{
 const request=read('examples/plans/explicit.json'),review=reviewWorkflow(request);
 assert.equal(review.state,'review-ready');assert.equal(review.executionPerformed,false);
 assert.match(review.reviewSha256,/^[0-9a-f]{64}$/);assert.match(review.runtimeSha256,/^[0-9a-f]{64}$/);
 assert.deepEqual(reviewWorkflow(request),review);
 const result=runReviewedWorkflow(request,review.reviewSha256);
 assert.equal(result.state,'completed');assert.equal(result.summary.completed,2);
 assert.equal(result.summary.attempted,2);assert.equal(result.summary.failed,0);
 assert.equal(result.summary.skipped,0);assert.equal(result.executionPerformed,true);
 assert.equal(result.externalCallsPerformed,false);assert.equal(result.filesWrittenByWorkflow,false);
 assert.equal(result.automaticDataBinding,false);assert.equal(result.businessApprovalVerified,false);
 for(const [i,step] of result.steps.entries()){
  const source=request.steps[i];
  assert.deepEqual(step.result,invoke(source.target.replaceAll('-','_'),source.input));
  assert.equal(step.resultSha256,sha(step.result));
 }
 assert.deepEqual(runReviewedWorkflow(request,review.reviewSha256),result);
 const changed=structuredClone(request);changed.steps[0].input.won++;
 assert.notEqual(reviewWorkflow(changed).reviewSha256,review.reviewSha256);
 assert.throws(()=>runReviewedWorkflow(changed,review.reviewSha256),/mismatch/);
 assert.throws(()=>runReviewedWorkflow(request,'0'.repeat(64)),/mismatch/);
 assert.throws(()=>runReviewedWorkflow(request,'bad'),/SHA-256/);
 const scoped=reviewWorkflow(request,{packId:'korean-documents'});
 assert.notEqual(scoped.reviewSha256,review.reviewSha256);
 assert.throws(()=>runReviewedWorkflow(request,review.reviewSha256,{packId:'korean-documents'}),/mismatch/);
 assert.equal(runReviewedWorkflow(request,scoped.reviewSha256,{packId:'korean-documents'}).summary.completed,2);
 assert.throws(()=>reviewWorkflow(request,{packId:'app-launch'}));
});
test('incomplete, manual, unsupported and forbidden plans never produce an executable review',()=>{
 for(const request of [
  {},{recipe:'seller-operations'},
  {steps:[{id:'a',target:'kr-quotation'}]},
  {steps:[{id:'a',target:'kr-korean-currency',input:{won:'bad'}}]},
  {steps:[{id:'a',target:'kr-law-search',input:{query:'sample'}}]},
  {steps:[local('a'),{id:'b',target:'kr-hwpx-document',dependsOn:['a']}]}
 ]){
  const review=reviewWorkflow(request);
  assert.equal(review.state,'review-blocked');assert.equal(review.reviewSha256,null);
  assert.equal(review.executionPerformed,false);
  assert.throws(()=>runReviewedWorkflow(request,'0'.repeat(64)),/requires manual or input review/);
 }
 assert.throws(()=>reviewWorkflow({steps:[{id:'a',target:'kr-unknown'}]}));
 assert.throws(()=>reviewWorkflow({steps:[{id:'a',target:'workflow:seller-review'}]},{packId:'seller-operations'}));
});
test('runtime business error stops all later steps, retaining only completed outputs and fixed diagnostics',()=>{
 const request={steps:[
  local('first',10000),
  {id:'bad',target:'kr-business-days',dependsOn:['first'],
   input:{start:'2026-02-30',end:'2026-03-02',weekendIsoDays:[6,7],excludedDates:[]}},
  local('dependent',10,['bad']),local('independent',20)
 ]};
 const review=reviewWorkflow(request);assert.equal(review.state,'review-ready');
 const result=runReviewedWorkflow(request,review.reviewSha256);
 assert.equal(result.state,'stopped');
 assert.deepEqual(result.steps.map(s=>s.status),['completed','failed','skipped','skipped']);
 assert.equal(result.steps[1].reason,'local-execution-failed');
 assert.equal(result.summary.attempted,2);assert.equal(result.summary.completed,1);
 assert.equal(result.summary.failed,1);assert.equal(result.summary.skipped,2);
 assert.ok(!JSON.stringify(result).includes('2026-02-30'));
 assert.ok(!Object.hasOwn(result.steps[1],'result'));
});
test('large results are rejected and neither failed output nor dependent work is returned',()=>{
 // Each CSV cell stays within its own limit. The parsed result exceeds the
 // reviewed workflow's 128 KiB per-step cap.
 const csv='ref,value\n'+Array.from({length:8},(_,i)=>'R'+i+','+'x'.repeat(20000)).join('\n');
 const request={steps:[{id:'csv',target:'kr-korean-csv',input:{text:csv}},local('next',1,['csv'])]};
 const review=reviewWorkflow(request);assert.equal(review.state,'review-ready');
 const result=runReviewedWorkflow(request,review.reviewSha256);
 assert.equal(result.steps[0].reason,'result-size-limit');
 assert.equal(result.steps[1].status,'skipped');
 assert.equal(result.summary.resultBytes,0);
 assert.ok(JSON.stringify(result).length<3000);
});
test('CLI review and run require an explicit digest; existing MCP remains planning-only',()=>{
 const request=read('examples/plans/explicit.json');
 const preview=call(['review-workflow'],request);
 assert.equal(preview.status,0,preview.stderr);
 const review=JSON.parse(preview.stdout);
 assert.equal(review.executionPerformed,false);
 for(const args of [['run-workflow'],['run-workflow','--expect-sha256','0'.repeat(64)],
  ['run-workflow','--expect-sha256',review.reviewSha256,'--expect-sha256',review.reviewSha256]]){
  const failed=call(args,request);assert.notEqual(failed.status,0);assert.equal(failed.stdout,'');
 }
 const success=call(['run-workflow','--expect-sha256',review.reviewSha256],request);
 assert.equal(success.status,0,success.stderr);
 assert.equal(JSON.parse(success.stdout).summary.completed,2);
 const blocked=call(['review-workflow'],{recipe:'company-hr'});
 assert.equal(blocked.status,1);assert.equal(JSON.parse(blocked.stdout).state,'review-blocked');
 assert.equal(toolDefinitions.length,44);
 for(const p of [profileFor(),profileFor('korean-documents')]){
  assert.equal(p.hasTool('kr_run_workflow'),false);
  assert.equal(p.invoke('kr_plan_workflow',request).executionPerformed,false);
 }
});
