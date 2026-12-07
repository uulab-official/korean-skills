// SPDX-License-Identifier: Apache-2.0
// Explicit, reviewed local execution only. No arbitrary code, commands, I/O
// destinations, undeclared output bindings, or official/live adapters.
import {readFileSync} from 'node:fs';
import {createHash,timingSafeEqual} from 'node:crypto';
import {planWorkflow} from './workflow-planner.mjs';
import {profileFor} from './mcp-tools.mjs';
import {safeJsonTree} from './json-boundary.mjs';
import {validateSkillInput} from './skill-contracts.mjs';
import {validBindingValue} from './workflow-bindings.mjs';

const root=new URL('../',import.meta.url);
const catalog=JSON.parse(readFileSync(new URL('catalog.json',root),'utf8'));
const sha=data=>createHash('sha256').update(data).digest('hex');
const MAX_STEP_RESULT_BYTES=128*1024;
const MAX_RESULTS_BYTES=512*1024;
const HASH=/^[0-9a-f]{64}$/;
const runtimePaths=[
 'catalog.json','packs.json','scripts/ks.mjs','scripts/mcp-tools.mjs',
 'scripts/mcp-schemas.mjs','scripts/workflows.mjs','scripts/search.mjs',
 'scripts/json-boundary.mjs','scripts/skill-contracts.mjs',
 'scripts/workflow-planner.mjs','scripts/reviewed-workflow.mjs','scripts/workflow-bindings.mjs',
 ...catalog.skills.filter(s=>s.status==='helper-preview').map(s=>{
  if(!/^kr-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s.name)||s.helper!=='scripts/run.mjs')
   throw new Error('Invalid trusted helper metadata');
  return 'skills/'+s.name+'/scripts/run.mjs';
 })
].sort();
function runtimeDigest(){
 // Bind the supported local runtime's known source files, not caller paths.
 // This is a consistency check on an unchanged trusted checkout, not a
 // signature, sandbox, or defense against concurrent modification.
 return sha(JSON.stringify({nodeVersion:process.versions.node,
  files:runtimePaths.map(path=>[path,sha(readFileSync(new URL(path,root)))])}));
}
function prepare(request,packId){
 const plan=planWorkflow(request,{packId});
 const blocked=plan.state!=='prepared-for-review'||
  plan.steps.some(s=>!['local-helper','local-workflow'].includes(s.capability)||!s.mcpTool);
 if(blocked)return {review:{schemaVersion:1,state:'review-blocked',reviewSha256:null,
  runtimeSha256:null,plan,executionPerformed:false,externalCallsPerformed:false},
  inputs:null,profile:null};
 const profile=profileFor(packId);
 // Recipes carry literal inputs only. Explicit plans can additionally
 // declare typed bindings; missing bound fields are resolved only at runtime.
 const inputs=new Map(Object.hasOwn(request,'recipe')?
  (request.inputs??[]).map(s=>[s.stepId,s.input]):
  request.steps.map(s=>[s.id,s.input??{}]));
 if(plan.steps.some(s=>!profile.hasTool(s.mcpTool)||!inputs.has(s.id)))throw new Error('Execution scope or input mismatch');
 const runtimeSha256=runtimeDigest();
 const reviewSha256=sha(JSON.stringify({domain:'korean-skills-reviewed-workflow-v1',
  runtimeSha256,profile:profile.id,request,plan}));
 return {review:{schemaVersion:1,state:'review-ready',reviewSha256,runtimeSha256,plan,
  executionPerformed:false,externalCallsPerformed:false},inputs,profile};
}
export function reviewWorkflow(request,{packId=null}={}){
 return prepare(request,packId).review;
}
export function runReviewedWorkflow(request,expectedSha256,{packId=null}={}){
 if(typeof expectedSha256!=='string'||!HASH.test(expectedSha256))throw new Error('Provide a reviewed lowercase SHA-256.');
 const {review,inputs,profile}=prepare(request,packId);
 if(review.state!=='review-ready')throw new Error('Workflow requires manual or input review. No steps executed.');
 if(!timingSafeEqual(Buffer.from(expectedSha256,'hex'),Buffer.from(review.reviewSha256,'hex')))
  throw new Error('Reviewed workflow SHA-256 mismatch. Review the current plan again. No steps executed.');
 const steps=[],completedResults=new Map();
 let stopped=false,attempted=0,completed=0,failed=0,skipped=0,resultBytes=0,bindingAppliedCount=0;
 for(const step of review.plan.steps){
  const metadata={id:step.id,target:step.target,wave:step.wave,dependsOn:step.dependsOn};
  if(stopped){steps.push({...metadata,status:'skipped',reason:'prior-step-failed'});skipped++;continue;}
  attempted++;
  let result,encoded,reason=null,bindingReceipt=null;
  const input=JSON.parse(JSON.stringify(inputs.get(step.id)));
  if(step.bindings){
   const resolvedBindings=[];
   for(const b of step.bindings){
    const source=completedResults.get(b.fromStep);
    if(!source||!Object.hasOwn(source.result,b.fromField)){reason='binding-source-unavailable';break;}
    const value=source.result[b.fromField];
    if(!validBindingValue(b.unit,value)){reason='binding-value-invalid';break;}
    input[b.toField]=value;
    resolvedBindings.push({...b,sourceResultSha256:source.resultSha256});
   }
   if(reason===null){
    try{
     if(!validateSkillInput(step.target,input,{packId}).schemaMatches)reason='resolved-input-invalid';
    }catch{reason='resolved-input-invalid';}
   }
   if(reason===null){
    bindingAppliedCount+=resolvedBindings.length;
    bindingReceipt={resolvedBindings,resolvedInputSha256:sha(JSON.stringify(input))};
   }
  }
  if(reason===null){
   try{
    // Dispatch only through the existing, scope-checked local registry.
    result=profile.invoke(step.mcpTool,input);
   }catch{reason='local-execution-failed';}
  }
  if(reason===null){
   try{
    encoded=JSON.stringify(result);
    if(typeof encoded!=='string')throw new Error();
    const bytes=Buffer.byteLength(encoded,'utf8');
    if(bytes>MAX_STEP_RESULT_BYTES||resultBytes+bytes>MAX_RESULTS_BYTES)reason='result-size-limit';
    else {
     result=JSON.parse(encoded);
     if(!result||typeof result!=='object'||Array.isArray(result)||!safeJsonTree(result))reason='invalid-result';
     else resultBytes+=bytes;
    }
   }catch{reason='invalid-result';}
  }
  if(reason!==null){
   steps.push({...metadata,status:'failed',reason,...(bindingReceipt??{})});failed++;stopped=true;
  }else{
   const receipt={...metadata,status:'completed',resultSha256:sha(encoded),result,...(bindingReceipt??{})};
   steps.push(receipt);completedResults.set(step.id,receipt);completed++;
  }
 }
 return {schemaVersion:1,state:stopped?'stopped':'completed',
  profile:profile.id,libraryVersion:catalog.version,
  reviewSha256:review.reviewSha256,runtimeSha256:review.runtimeSha256,
  reviewedDigestMatched:true,executionPerformed:attempted>0,
  externalCallsPerformed:false,filesWrittenByWorkflow:false,automaticDataBinding:bindingAppliedCount>0,
  businessApprovalVerified:false,
  summary:{stepCount:steps.length,attempted,completed,failed,skipped,resultBytes,...(review.plan.bindingCount?{bindingAppliedCount}:{})},steps,
  limitation:'Completed means the local helper returned a bounded result, not that a business, legal, evidence or approval check passed. Outputs may include supplied data; review before sharing.'};
}
