import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {bindingPorts,validBindingValue} from '../scripts/workflow-bindings.mjs';
import {skillContract,validateSkillInput} from '../scripts/skill-contracts.mjs';
import {planWorkflow} from '../scripts/workflow-planner.mjs';
import {reviewWorkflow,runReviewedWorkflow} from '../scripts/reviewed-workflow.mjs';
import {profileFor,invoke} from '../scripts/mcp-tools.mjs';
import {skillSchemas,matches} from '../scripts/mcp-schemas.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const sample=()=>read('examples/plans/bound-quotation.json');
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const binding=(fromStep,fromField,toField)=>({fromStep,fromField,toField});
const currency=(id,won)=>({id,target:'kr-korean-currency',input:{won}});
test('every declared binding port corresponds to a shipped schema or golden output',()=>{
 const fixtures=['helpers','v02','v03','v07','v12'].flatMap(n=>read('tests/fixtures/'+n+'.json'));
 let inputCount=0,outputCount=0;
 for(const [target,schema] of Object.entries(skillSchemas)){
  const ports=bindingPorts(target),fixture=fixtures.find(f=>f.skill===target);
  assert.deepEqual(skillContract(target).bindingPorts,ports);
  for(const [key,unit] of Object.entries(ports.inputs)){
   inputCount++;assert.ok(Object.hasOwn(schema.properties,key),target+' '+key);
   const representative=unit==='date'?'2026-01-01':1;
   assert.ok(matches(schema.properties[key],representative),target+' '+key);
  }
  for(const [key,unit] of Object.entries(ports.outputs)){
   outputCount++;assert.ok(Object.hasOwn(fixture.expected,key),target+' '+key);
   assert.ok(validBindingValue(unit,fixture.expected[key]),target+' '+key);
  }
 }
 assert.ok(inputCount>20&&outputCount>50);
 const mutable=bindingPorts('kr-quotation');mutable.outputs.total='bad';
 assert.equal(bindingPorts('kr-quotation').outputs.total,'KRW');
 assert.deepEqual(bindingPorts('constructor'),{inputs:{},outputs:{}});
});
test('quote total is bound to currency display only after review, with lineage and unchanged literal input',()=>{
 const request=sample(),before=structuredClone(request),plan=planWorkflow(request);
 assert.equal(plan.state,'prepared-for-review');
 assert.equal(plan.summary.schemaMatched,1);assert.equal(plan.summary.bindingPending,1);
 assert.equal(plan.bindingCount,1);assert.equal(plan.automaticDataBinding,false);
 assert.equal(plan.steps[1].inputState,'binding-pending');
 assert.equal(plan.steps[1].validation.schemaMatches,null);
 assert.equal(plan.steps[1].validation.providedFieldsMatch,true);
 assert.deepEqual(plan.steps[1].validation.deferredFields,['won']);
 assert.deepEqual(plan.steps[1].bindings,[{...binding('quote','total','won'),unit:'KRW'}]);
 assert.equal(validateSkillInput('kr-korean-currency',{}).schemaMatches,false);
 const review=reviewWorkflow(request);assert.equal(review.state,'review-ready');
 const result=runReviewedWorkflow(request,review.reviewSha256);
 assert.equal(result.state,'completed');assert.equal(result.automaticDataBinding,true);
 assert.equal(result.summary.bindingAppliedCount,1);
 assert.equal(result.steps[0].result.total,2200);
 assert.equal(result.steps[1].result.won,2200);
 assert.equal(result.steps[1].result.comma,'2,200원');
 assert.equal(result.steps[1].resolvedInputSha256,sha({won:2200}));
 assert.equal(result.steps[1].resolvedBindings[0].sourceResultSha256,result.steps[0].resultSha256);
 assert.deepEqual(request,before);
 assert.deepEqual(runReviewedWorkflow(request,review.reviewSha256),result);
 const changed=sample();changed.steps[1].bindings[0].fromField='supply';
 assert.notEqual(reviewWorkflow(changed).reviewSha256,review.reviewSha256);
 assert.throws(()=>runReviewedWorkflow(changed,review.reviewSha256),/mismatch/);
 assert.deepEqual(invoke('kr_plan_workflow',request),plan);
 assert.throws(()=>profileFor('small-business').invoke('kr_plan_workflow',request));
});
test('unknown, mismatched-unit, duplicate, undeclared and colliding bindings fail before execution',()=>{
 for(const mutate of [
  q=>q.steps[1].bindings[0].fromField='constructor',
  q=>q.steps[1].bindings[0].fromField='missing',
  q=>q.steps[1].bindings[0].toField='prototype',
  q=>q.steps[1].bindings[0].toField='missing',
  q=>q.steps[1].bindings[0].fromStep='display',
  q=>q.steps[1].dependsOn=[],
  q=>q.steps[1].input={won:0},
  q=>q.steps[1].bindings.push(binding('quote','supply','won')),
  q=>q.steps[1].bindings[0].fromField='nested.path',
  q=>q.steps[0]={id:'quote',target:'kr-hwpx-document'},
  q=>q.steps[1].bindings=[]
 ]){
  const q=sample();mutate(q);assert.throws(()=>reviewWorkflow(q));
 }
 const mixed={steps:[
  {id:'days',target:'kr-business-days',input:{start:'2026-01-01',end:'2026-01-02',weekendIsoDays:[],excludedDates:[]}},
  {id:'display',target:'kr-korean-currency',dependsOn:['days'],bindings:[binding('days','workingDays','won')]}
 ]};
 assert.throws(()=>planWorkflow(mixed),/incompatible/);
 const partial=sample();
 partial.steps[1]={id:'display',target:'kr-withholding-estimate',dependsOn:['quote'],bindings:[binding('quote','total','gross')],input:{rounding:'floor'}};
 const r=reviewWorkflow(partial);
 assert.equal(r.state,'review-blocked');
 assert.equal(r.plan.steps[1].validation.schemaMatches,false);
 assert.equal(r.plan.steps[1].validation.issues.filter(i=>i.code==='required-field').length,2);
});
test('date and multiple numeric bindings respect exact scope and runtime schema constraints',()=>{
 const q={steps:[
  currency('amount',2000),
  {id:'days',target:'kr-business-days',input:{start:'2026-01-01',end:'2026-01-02',weekendIsoDays:[],excludedDates:[]}},
  {id:'calendar',target:'kr-tax-calendar',dependsOn:['days'],bindings:[binding('days','end','asOf')],input:{events:[]}},
  {id:'profit',target:'kr-business-profit',dependsOn:['amount'],bindings:[binding('amount','won','price'),binding('amount','won','fixedCost')],input:{variableCost:1000,units:3}}
 ]};
 const review=reviewWorkflow(q),result=runReviewedWorkflow(q,review.reviewSha256);
 assert.equal(result.state,'completed');assert.equal(result.summary.bindingAppliedCount,3);
 assert.equal(result.steps[2].result.asOf,'2026-01-02');
 assert.equal(result.steps[3].result.profitBeforeTax,1000);
 // A scoped plan uses only ports of in-pack skills.
 const scoped={steps:[q.steps[1],q.steps[2]]};
 const check=reviewWorkflow(scoped,{packId:'small-business'});
 assert.equal(runReviewedWorkflow(scoped,check.reviewSha256,{packId:'small-business'}).state,'completed');
 const bad={steps:[currency('amount',-1),{...q.steps[3]},currency('later',1)]};
 const reviewed=reviewWorkflow(bad),stopped=runReviewedWorkflow(bad,reviewed.reviewSha256);
 assert.equal(stopped.state,'stopped');assert.equal(stopped.steps[1].reason,'resolved-input-invalid');
 assert.equal(stopped.steps[2].status,'skipped');assert.equal(stopped.summary.bindingAppliedCount,0);
});
test('nullable or nonnumeric source result is never coerced into a bound input',()=>{
 const severance=read('skills/kr-severance-estimate/assets/example.json');
 severance.eligibility='unconfirmed';
 const q={steps:[{id:'estimate',target:'kr-severance-estimate',input:severance},
  {id:'amount',target:'kr-korean-currency',dependsOn:['estimate'],bindings:[binding('estimate','estimateBeforeTaxWon','won')]},
  currency('later',1)]};
 const review=reviewWorkflow(q);assert.equal(review.state,'review-ready');
 const result=runReviewedWorkflow(q,review.reviewSha256);
 assert.equal(result.steps[0].result.estimateBeforeTaxWon,null);
 assert.equal(result.steps[1].status,'failed');assert.equal(result.steps[1].reason,'binding-value-invalid');
 assert.equal(result.steps[2].status,'skipped');assert.equal(result.automaticDataBinding,false);
 for(const v of [null,'1',NaN,Infinity,{},[1]])assert.equal(validBindingValue('KRW',v),false);
 assert.equal(validBindingValue('date','2026-02-30'),false);
});
test('actual CLI execution supports bound plans while MCP only plans',()=>{
 const cli=fileURLToPath(new URL('scripts/ks.mjs',root));
 const q=sample(),call=args=>spawnSync(process.execPath,[cli,...args],{input:JSON.stringify(q),encoding:'utf8',timeout:30000});
 const review=call(['review-workflow']);assert.equal(review.status,0,review.stderr);
 const run=call(['run-workflow','--expect-sha256',JSON.parse(review.stdout).reviewSha256]);
 assert.equal(run.status,0,run.stderr);assert.equal(JSON.parse(run.stdout).steps[1].result.won,2200);
 assert.equal(profileFor().hasTool('kr_run_workflow'),false);
 assert.equal(invoke('kr_plan_workflow',q).executionPerformed,false);
});
