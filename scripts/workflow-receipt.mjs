// SPDX-License-Identifier: Apache-2.0
// Shared, read-only receipt consistency checks. Never re-executes helpers.
import {safeJsonTree} from './json-boundary.mjs';
import {skillContract} from './skill-contracts.mjs';
import {checkedBindingUnit,validBindingValue} from './workflow-bindings.mjs';
import {matches} from './mcp-schemas.mjs';

const HASH=/^[0-9a-f]{64}$/;
const ID=/^[a-z][a-z0-9-]{0,31}$/;
const FIELD=/^[a-zA-Z][a-zA-Z0-9]{0,63}$/;
const MAX_STEP_RESULT_BYTES=128*1024,MAX_RESULTS_BYTES=512*1024;
const LOCAL_FAILURES=['local-execution-failed','result-size-limit','invalid-result'];
const BINDING_FAILURES=['binding-source-unavailable','binding-value-invalid','resolved-input-invalid'];
const LIMITATION='Completed means the local helper returned a bounded result, not that a business, legal, evidence or approval check passed. Outputs may include supplied data; review before sharing.';
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const hash=v=>typeof v==='string'&&HASH.test(v);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const bytes=s=>new TextEncoder().encode(s).length;
function requireCheck(condition){
 if(!condition)throw new Error('Invalid or inconsistent workflow receipt.');
}
function keys(value,required,optional=[]){
 requireCheck(object(value)&&required.every(k=>Object.hasOwn(value,k))&&
  Object.keys(value).every(k=>required.includes(k)||optional.includes(k)));
}
export async function verifyWorkflowReceipt(receipt,{sha256,expectedReceiptSha256=null,expectedReviewSha256=null}={}){
 requireCheck(typeof sha256==='function'&&object(receipt)&&safeJsonTree(receipt));
 requireCheck((expectedReceiptSha256===null||hash(expectedReceiptSha256))&&
  (expectedReviewSha256===null||hash(expectedReviewSha256)));
 // Freeze the reviewed snapshot before asynchronous hashing. JSON key order
 // is deliberately retained, matching the executor's compact serialization.
 const serialized=JSON.stringify(receipt);
 requireCheck(serialized.length<=1000000&&bytes(serialized)<=1000000);
 const r=JSON.parse(serialized);
 keys(r,['schemaVersion','state','profile','libraryVersion','reviewSha256','runtimeSha256',
  'reviewedDigestMatched','executionPerformed','externalCallsPerformed','filesWrittenByWorkflow',
  'automaticDataBinding','businessApprovalVerified','summary','steps','limitation']);
 requireCheck(r.schemaVersion===1&&['completed','stopped'].includes(r.state)&&
  typeof r.profile==='string'&&ID.test(r.profile)&&hash(r.reviewSha256)&&hash(r.runtimeSha256)&&
  r.reviewedDigestMatched===true&&r.executionPerformed===true&&r.externalCallsPerformed===false&&
  r.filesWrittenByWorkflow===false&&typeof r.automaticDataBinding==='boolean'&&
  r.businessApprovalVerified===false&&r.limitation===LIMITATION&&
  Array.isArray(r.steps)&&r.steps.length>=1&&r.steps.length<=20);
 if(expectedReviewSha256!==null&&expectedReviewSha256!==r.reviewSha256)
  throw new Error('Workflow receipt review digest mismatch.');
 keys(r.summary,['stepCount','attempted','completed','failed','skipped','resultBytes'],['bindingAppliedCount']);
 requireCheck(Object.values(r.summary).every(count));
 const packId=r.profile==='all'?null:r.profile;
 const previous=new Map(),rows=[];
 let completed=0,failed=0,skipped=0,resultBytes=0,bindingAppliedCount=0;
 for(const s of r.steps){
  keys(s,['id','target','wave','dependsOn','status'],['reason','result','resultSha256','resolvedBindings','resolvedInputSha256']);
  requireCheck(typeof s.id==='string'&&ID.test(s.id)&&!previous.has(s.id)&&
   typeof s.target==='string'&&Array.isArray(s.dependsOn)&&s.dependsOn.length<=19&&
   new Set(s.dependsOn).size===s.dependsOn.length&&s.dependsOn.every(d=>previous.has(d)));
  const c=skillContract(s.target,{packId});
  requireCheck(c.libraryVersion===r.libraryVersion&&['local-helper','local-workflow'].includes(c.capability)&&!!c.mcpTool);
  const wave=1+Math.max(0,...s.dependsOn.map(d=>previous.get(d).wave));
  requireCheck(s.wave===wave&&['completed','failed','skipped'].includes(s.status)&&
   (failed===0?s.status!=='skipped':s.status==='skipped'));
  const hasResult=Object.hasOwn(s,'result'),hasHash=Object.hasOwn(s,'resultSha256'),
   hasBindings=Object.hasOwn(s,'resolvedBindings'),hasInputHash=Object.hasOwn(s,'resolvedInputSha256');
  requireCheck(hasBindings===hasInputHash);
  if(s.status==='completed'){
   requireCheck(!Object.hasOwn(s,'reason')&&hasResult&&object(s.result)&&hasHash&&hash(s.resultSha256)&&
    s.dependsOn.every(d=>previous.get(d).status==='completed'));
   const encoded=JSON.stringify(s.result),size=bytes(encoded);
   resultBytes+=size;
   requireCheck(size<=MAX_STEP_RESULT_BYTES&&resultBytes<=MAX_RESULTS_BYTES);
   if(await sha256(encoded)!==s.resultSha256)throw new Error('Workflow step result digest mismatch.');
   completed++;
  }else{
   requireCheck(!hasResult&&!hasHash);
   if(s.status==='skipped'){
    requireCheck(s.reason==='prior-step-failed'&&!hasBindings);skipped++;
   }else{
    requireCheck([...LOCAL_FAILURES,...BINDING_FAILURES].includes(s.reason)&&
     !(hasBindings&&BINDING_FAILURES.includes(s.reason))&&
     s.dependsOn.every(d=>previous.get(d).status==='completed'));
    failed++;
   }
  }
  const bindings=[];
  if(hasBindings){
   requireCheck(hash(s.resolvedInputSha256)&&Array.isArray(s.resolvedBindings)&&
    s.resolvedBindings.length>=1&&s.resolvedBindings.length<=16);
   const seen=new Set();
   for(const b of s.resolvedBindings){
    keys(b,['fromStep','fromField','toField','unit','sourceResultSha256']);
    const source=previous.get(b.fromStep);
    requireCheck(source?.status==='completed'&&s.dependsOn.includes(b.fromStep)&&
     typeof b.fromField==='string'&&FIELD.test(b.fromField)&&typeof b.toField==='string'&&FIELD.test(b.toField)&&
     !seen.has(b.toField)&&b.sourceResultSha256===source.resultSha256&&Object.hasOwn(source.result,b.fromField));
    const unit=checkedBindingUnit(source.target,s.target,b.fromField,b.toField);
    requireCheck(unit===b.unit&&validBindingValue(unit,source.result[b.fromField])&&
     matches(c.inputSchema.properties[b.toField],source.result[b.fromField]));
    seen.add(b.toField);bindings.push({...b});
    bindingAppliedCount++;requireCheck(bindingAppliedCount<=64);
   }
  }
  rows.push({id:s.id,target:s.target,title:c.title,wave:s.wave,dependsOn:[...s.dependsOn],
   status:s.status,resultSha256:s.resultSha256??null,reason:s.reason??null,bindings,
   resolvedInputSha256:s.resolvedInputSha256??null});
  previous.set(s.id,s);
 }
 const actual={stepCount:r.steps.length,attempted:completed+failed,completed,failed,skipped,resultBytes};
 requireCheck(Object.entries(actual).every(([k,v])=>r.summary[k]===v)&&
  (r.summary.bindingAppliedCount??0)===bindingAppliedCount&&
  r.automaticDataBinding===(bindingAppliedCount>0)&&
  r.state===(failed?'stopped':'completed'));
 const receiptSha256=await sha256(serialized);
 requireCheck(hash(receiptSha256));
 if(expectedReceiptSha256!==null&&expectedReceiptSha256!==receiptSha256)
  throw new Error('Workflow receipt digest mismatch.');
 return {schemaVersion:1,state:'receipt-consistent',reportedExecutionState:r.state,
  profile:r.profile,libraryVersion:r.libraryVersion,receiptSha256,reviewSha256:r.reviewSha256,
  runtimeSha256:r.runtimeSha256,stepHashesVerified:true,recordedBindingLineageChecked:true,
  expectedReceiptSha256Matched:expectedReceiptSha256!==null,expectedReviewSha256Matched:expectedReviewSha256!==null,
  executionAuthenticated:false,originalInputsVerified:false,resolvedInputHashesRecomputed:false,
  businessApprovalVerified:false,executionPerformed:false,externalCallsPerformed:false,
  summary:{...actual,bindingAppliedCount},steps:rows,
  limitation:'Receipt consistency and optional trusted digest comparison only. No replay, execution authentication, original-input verification, or business approval.'};
}
