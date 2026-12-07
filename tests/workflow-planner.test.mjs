import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {planWorkflow} from '../scripts/workflow-planner.mjs';
import {invoke,profileFor} from '../scripts/mcp-tools.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const packs=read('packs.json').packs;
const cli=fileURLToPath(new URL('scripts/ks.mjs',root)),mcp=fileURLToPath(new URL('scripts/mcp.mjs',root));
const run=(path,args,input)=>spawnSync(process.execPath,[path,...args],{input,encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024});
const local=(id,dependsOn=[])=>({id,target:'kr-korean-currency',dependsOn,input:{won:123}});
test('seven curated recipes are deterministic, scoped, and explicitly review only',()=>{
 const list=planWorkflow({});
 assert.equal(list.state,'recipe-list');assert.equal(list.recipes.length,7);
 assert.deepEqual(invoke('kr_plan_workflow',{}),list);
 for(const pack of packs){
  const profile=profileFor(pack.id),scoped=profile.invoke('kr_plan_workflow',{});
  assert.deepEqual(scoped.recipes.map(r=>r.id),[pack.id]);
  const recipe=scoped.recipes[0];
  assert.ok(recipe.steps.every(s=>pack.skills.includes(s.target)));
  const plan=profile.invoke('kr_plan_workflow',{recipe:pack.id});
  assert.equal(plan.profile,pack.id);assert.equal(plan.summary.stepCount,recipe.stepCount);
  assert.ok(plan.steps.every(s=>pack.skills.includes(s.target)));
  assert.equal(plan.executionPerformed,false);assert.equal(plan.externalCallsPerformed,false);
  assert.equal(plan.dependencyExecutionVerified,false);assert.equal(plan.automaticDataBinding,false);
  const outside=packs.find(p=>p.id!==pack.id);
  assert.throws(()=>profile.invoke('kr_plan_workflow',{recipe:outside.id}));
  assert.throws(()=>profile.invoke('kr_plan_workflow',{steps:[{id:'x',target:'workflow:seller-review'}]}));
 }
 list.recipes[0].steps[0].target='bad';
 assert.notEqual(planWorkflow({}).recipes[0].steps[0].target,'bad');
});
test('explicit dependency graph is stable and separates input and dependency readiness',()=>{
 const req={steps:[local('final',['left','right']),local('right',['root']),local('root'),local('left',['root']),local('free')]};
 const plan=planWorkflow(req);
 assert.deepEqual(plan.steps.map(s=>s.id),['root','right','left','final','free']);
 assert.deepEqual(plan.steps.map(s=>s.wave),[1,2,2,3,1]);
 assert.equal(plan.waveCount,3);assert.equal(plan.state,'prepared-for-review');
 assert.equal(plan.summary.schemaMatched,5);assert.equal(plan.summary.dependencyReview,3);
 assert.equal(plan.steps[0].nextAction,'review-before-execution');
 assert.equal(plan.steps[1].nextAction,'review-dependencies');
 assert.equal(plan.steps[1].dependencyState,'unverified');
 assert.equal(plan.dependencyExecutionVerified,false);
 assert.deepEqual(planWorkflow(req),plan);
});
test('recipe inputs are checked without leaking values, and missing or manual steps stay explicit',()=>{
 const req=read('examples/plans/seller-review.json'),plan=planWorkflow(req);
 assert.equal(plan.recipeId,'seller-operations');assert.equal(plan.summary.schemaMatched,1);
 assert.equal(plan.summary.missingInput,4);assert.equal(plan.state,'input-review-required');
 const mixed=planWorkflow({steps:[
  {id:'amount',target:'kr-korean-currency',input:{won:'PRIVATE-VALUE','PRIVATE-KEY':true}},
  {id:'quote',target:'kr-quotation'},
  {id:'manual',target:'kr-hwpx-document'},
  {id:'official',target:'kr-law-search',dependsOn:['manual']}
 ]});
 assert.equal(mixed.summary.schemaMismatch,1);assert.equal(mixed.summary.missingInput,1);
 assert.equal(mixed.summary.manualReview,2);
 assert.equal(mixed.steps[0].nextAction,'correct-input');
 assert.equal(mixed.steps[1].nextAction,'provide-input');
 assert.equal(mixed.steps[2].nextAction,'manual-review');
 assert.equal(mixed.steps[3].liveApprovalRequired,true);
 assert.equal(mixed.steps[3].mcpTool,null);
 assert.equal(mixed.steps[2].inputState,'schema-unavailable');
 assert.ok(!JSON.stringify(mixed).includes('PRIVATE'));
 assert.equal(planWorkflow({steps:[{id:'manual',target:'kr-hwpx-document'}]}).state,'manual-review-required');
 assert.throws(()=>planWorkflow({recipe:'seller-operations',inputs:[{stepId:'bad',input:{}}]}));
 assert.throws(()=>planWorkflow({recipe:'seller-operations',inputs:[{stepId:'margin',input:{}},{stepId:'margin',input:{}}]}));
});
test('invalid graph, unknown targets, untrusted structures and oversized requests fail closed',()=>{
 for(const steps of [
  [local('a'),local('a')],
  [local('a',['b'])],
  [local('a',['a'])],
  [local('a',['b']),local('b',['a'])],
  [local('a',['b','b']),local('b')],
  [{id:'a',target:'kr-unknown'}],
  [{id:'a',target:'../secret'}],
  [{id:'a',target:'kr-korean-currency',command:'bad'}],
  Array.from({length:21},(_,i)=>local('a'+i)),
  []
 ])assert.throws(()=>planWorkflow({steps}));
 for(const request of [{recipe:'seller-operations',steps:[local('a')]},{inputs:[]},
  {steps:[{id:'a',target:'kr-korean-csv',input:{text:'한'.repeat(333334)}}]},
  JSON.parse('{"steps":[{"id":"a","target":"kr-korean-currency","input":{"__proto__":{}}}]}')
 ])assert.throws(()=>planWorkflow(request));
 assert.throws(()=>planWorkflow({}, {packId:'unknown'}));
});
test('CLI, actual stdio and explicit workflow targets retain no-execution semantics',()=>{
 const request=read('examples/plans/explicit.json'),plan=planWorkflow(request);
 assert.equal(plan.state,'prepared-for-review');assert.equal(plan.summary.schemaMatched,2);
 const result=run(cli,['plan-workflow'],JSON.stringify(request));
 assert.equal(result.status,0,result.stderr);assert.deepEqual(JSON.parse(result.stdout),plan);
 const pending=run(cli,['plan-workflow'],JSON.stringify({steps:[{id:'one',target:'kr-korean-currency'}]}));
 assert.equal(pending.status,1);assert.equal(JSON.parse(pending.stdout).state,'input-review-required');
 const scoped=run(cli,['plan-workflow','--pack','seller-operations'],'{}');
 assert.equal(scoped.status,0,scoped.stderr);assert.equal(JSON.parse(scoped.stdout).recipes.length,1);
 const workflow=planWorkflow({steps:[{id:'review',target:'workflow:seller-review',input:read('examples/workflows/seller-review.json')}]});
 assert.equal(workflow.summary.schemaMatched,1);
 assert.equal(workflow.steps[0].mcpTool,'kr_workflow_seller_review');
 const meta={'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}};
 const message={jsonrpc:'2.0',id:1,method:'tools/call',params:{_meta:meta,name:'kr_plan_workflow',arguments:request}};
 const response=run(mcp,[],JSON.stringify(message)+'\n');
 assert.equal(response.status,0,response.stderr);
 assert.deepEqual(JSON.parse(response.stdout).result.structuredContent,plan);
});
