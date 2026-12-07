import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash,webcrypto} from 'node:crypto';
import vm from 'node:vm';
import {verifyWorkflowReceipt} from '../scripts/workflow-receipt.mjs';
import {reviewWorkflow,runReviewedWorkflow} from '../scripts/reviewed-workflow.mjs';
import {createSite} from '../scripts/build-site.mjs';

const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const digest=text=>createHash('sha256').update(text,'utf8').digest('hex');
const verify=(value,options={})=>verifyWorkflowReceipt(value,{sha256:digest,...options});
const execute=(q,packId=null)=>runReviewedWorkflow(q,reviewWorkflow(q,{packId}).reviewSha256,{packId});
const sample=()=>execute(read('examples/plans/bound-quotation.json'));
const cli=fileURLToPath(new URL('scripts/ks.mjs',root));
test('completed receipts check result digests, typed lineage, counts and optional trusted digests without replay',async()=>{
 const raw=sample(),before=structuredClone(raw),r=await verify(raw);
 assert.equal(r.state,'receipt-consistent');assert.equal(r.reportedExecutionState,'completed');
 assert.equal(r.receiptSha256,digest(JSON.stringify(raw)));
 assert.equal(r.summary.completed,2);assert.equal(r.summary.bindingAppliedCount,1);
 assert.equal(r.steps[1].bindings[0].sourceResultSha256,r.steps[0].resultSha256);
 assert.equal(r.expectedReceiptSha256Matched,false);assert.equal(r.executionAuthenticated,false);
 assert.equal(r.originalInputsVerified,false);assert.equal(r.resolvedInputHashesRecomputed,false);
 assert.equal(r.executionPerformed,false);assert.equal(r.externalCallsPerformed,false);
 assert.ok(r.steps.every(s=>!Object.hasOwn(s,'result')));
 assert.deepEqual(raw,before);
 const trusted=await verify(raw,{expectedReceiptSha256:r.receiptSha256,expectedReviewSha256:raw.reviewSha256});
 assert.equal(trusted.expectedReceiptSha256Matched,true);assert.equal(trusted.expectedReviewSha256Matched,true);
 await assert.rejects(verify(raw,{expectedReceiptSha256:'0'.repeat(64)}),/digest mismatch/);
 await assert.rejects(verify(raw,{expectedReviewSha256:'0'.repeat(64)}),/digest mismatch/);
 // Scope checks use the shipped contract; preview-only targets cannot be claimed.
 const scoped=execute({steps:[{id:'a',target:'kr-korean-currency',input:{won:3}}]},'korean-documents');
 assert.equal((await verify(scoped)).profile,'korean-documents');
 scoped.profile='small-business';await assert.rejects(verify(scoped));
});
test('failed and skipped receipts remain inspectable, with honest attempted counts',async()=>{
 const raw=execute({steps:[
  {id:'first',target:'kr-korean-currency',input:{won:1000}},
  {id:'bad',target:'kr-business-days',dependsOn:['first'],input:{start:'2026-02-30',end:'2026-03-02',weekendIsoDays:[],excludedDates:[]}},
  {id:'last',target:'kr-korean-currency',input:{won:1}}
 ]});
 const report=await verify(raw);assert.equal(report.reportedExecutionState,'stopped');
 assert.deepEqual(report.steps.map(s=>s.status),['completed','failed','skipped']);
 assert.equal(report.summary.attempted,2);assert.equal(report.summary.failed,1);
 assert.equal(report.steps[2].reason,'prior-step-failed');
 const bad=structuredClone(raw);bad.steps[2].status='completed';await assert.rejects(verify(bad));
 const q=read('examples/plans/bound-quotation.json');
 q.steps[0]={id:'quote',target:'kr-korean-currency',input:{won:-1}};
 q.steps[1]={id:'display',target:'kr-business-profit',dependsOn:['quote'],input:{variableCost:1,fixedCost:0,units:1},bindings:[{fromStep:'quote',fromField:'won',toField:'price'}]};
 const invalid=execute(q);assert.equal(invalid.steps[1].reason,'resolved-input-invalid');
 assert.equal((await verify(invalid)).summary.bindingAppliedCount,0);
});
test('tampered results, claims, graph and binding lineage are rejected without echoing private values',async()=>{
 for(const change of [
  r=>r.steps[0].result.total++,
  r=>r.steps[1].resolvedBindings[0].sourceResultSha256='0'.repeat(64),
  r=>r.steps[1].resolvedBindings[0].unit='days',
  r=>r.steps[1].resolvedBindings[0].toField='constructor',
  r=>r.steps[1].resolvedBindings.push({...r.steps[1].resolvedBindings[0]}),
  r=>delete r.steps[1].resolvedInputSha256,
  r=>r.steps[1].dependsOn=[],
  r=>r.steps[1].wave=3,
  r=>r.steps[1].id=r.steps[0].id,
  r=>r.steps.reverse(),
  r=>r.steps[0].target='kr-hwpx-document',
  r=>r.summary.completed++,
  r=>r.summary.resultBytes++,
  r=>r.summary.bindingAppliedCount=0,
  r=>r.automaticDataBinding=false,
  r=>r.externalCallsPerformed=true,
  r=>r.businessApprovalVerified=true,
  r=>r.libraryVersion='2099.0.0',
  r=>r['PRIVATE-KEY']='PRIVATE-VALUE'
 ]){
  const r=sample();change(r);await assert.rejects(verify(r),e=>!e.message.includes('PRIVATE'));
 }
 const r=sample(),trusted=(await verify(r)).receiptSha256;
 // Self-consistent metadata can be forged; independent full receipt digest
 // catches a change that per-step hashes alone cannot.
 r.reviewSha256='a'.repeat(64);
 assert.equal((await verify(r)).executionAuthenticated,false);
 await assert.rejects(verify(r,{expectedReceiptSha256:trusted}),/digest mismatch/);
 await assert.rejects(verify(JSON.parse('{"__proto__":{}}')));
});
test('CLI and browser use the same verifier with bounded input and no raw result echo',async()=>{
 const raw=sample(),expected=await verify(raw);
 const proc=spawnSync(process.execPath,[cli,'verify-workflow-result'],{input:JSON.stringify(raw),encoding:'utf8',timeout:30000});
 assert.equal(proc.status,0,proc.stderr);assert.deepEqual(JSON.parse(proc.stdout),expected);
 const bad=spawnSync(process.execPath,[cli,'verify-workflow-result','--sha256','0'.repeat(64)],{input:JSON.stringify(raw),encoding:'utf8',timeout:30000});
 assert.equal(bad.status,1);assert.equal(bad.stdout,'');
 const site=createSite(),context=vm.createContext({TextEncoder,crypto:webcrypto});
 vm.runInContext(site.files.get('workflow-engine.js'),context,{timeout:3000});
 const web=context.KoreanSkillsWorkflow;
 assert.deepEqual(JSON.parse(JSON.stringify(await web.verifyReceipt(raw))),expected);
 raw.steps[0].result.total++;
 await assert.rejects(web.verifyReceipt(raw));
 assert.equal(web.execute,undefined);
 const ui=site.files.get('workflow-receipt-ui.js');
 assert.doesNotMatch(ui,/\b(?:innerHTML|outerHTML|insertAdjacentHTML|fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|eval)\b/);
 assert.ok(site.files.get('workflow.html').includes('workflow-results'));
});
