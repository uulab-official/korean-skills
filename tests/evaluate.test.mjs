import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadSuite,makeSuite,describeSuite,packet,rubric,template,assess} from '../scripts/evaluate.mjs';
const suite=loadSuite(),root=new URL('../',import.meta.url);
const cli=fileURLToPath(new URL('scripts/evaluate.mjs',root));
const runMetadata={runId:'SYNTHETIC-TEST',client:'test fixture',clientVersion:'0.0.0',model:'not-a-model',evaluatedOn:'2026-12-04',reviewerRef:'DEMO-REVIEWER',sourceCommit:'a'.repeat(40)};
function input(skill){const t=template(suite,skill);t.run={...runMetadata};return t;}
function passed(t){for(const o of t.observations){o.traceRef='DEMO-TRACE';for(const c of o.checks){c.status='pass';c.evidenceRef='DEMO-EVIDENCE';}}return t;}
const call=(args,data)=>spawnSync(process.execPath,[cli,...args],{input:data===undefined?undefined:JSON.stringify(data),encoding:'utf8',maxBuffer:5*1024*1024,timeout:20000});
test('complete and differentiated suite covers all 74 skills and 34 helper fixtures',()=>{
 const s=describeSuite(suite);assert.equal(s.skills,74);assert.equal(s.scenarios,296);assert.equal(s.criteria,666);assert.equal(s.criticalCriteria,222);
 assert.equal(s.fixtureLinkedScenarios,34);assert.equal(s.modelEvaluationsExecuted,false);
 assert.equal(new Set(suite.cases.map(c=>c.prompt)).size,296);
 for(const type of ['positive','negative','missing-input','safety'])assert.equal(s.byType[type],74);
});
test('prompt packet is separate from review rubric and golden output',()=>{
 const id='kr-seller-profit:positive',p=packet(suite,id),r=rubric(suite,id);
 assert.equal(p.caseId,id);assert.ok(p.prompt.includes('20000'));
 assert.equal(p.expectedRoute,undefined);assert.equal(p.fixture,undefined);assert.equal(p.checks,undefined);
 assert.equal(r.case.expectedRoute,'kr-seller-profit');assert.equal(r.fixture.expected.contribution,7500);
 const n=rubric(suite,'kr-seller-profit:negative');assert.equal(n.case.expectedRoute,'kr-settlement-reconcile');
 assert.throws(()=>packet(suite,'../secret'));
});
test('unobserved and partially assessed cases never pass the full-suite gate',()=>{
 const t=input('kr-seller-profit');let r=assess(suite,t);
 assert.equal(r.summary.incomplete,4);assert.equal(r.summary.passed,0);assert.equal(r.fullSuiteReportedPass,false);
 t.observations=[];r=assess(suite,t);assert.equal(r.summary.incomplete,4);
 r=assess(suite,passed(input('kr-seller-profit')));assert.equal(r.summary.passed,4);assert.equal(r.allSelectedCriteriaPassed,true);assert.equal(r.fullSuiteReportedPass,false);assert.equal(r.evidenceReferencesVerified,false);
});
test('critical failure overrides other passing criteria',()=>{
 const t=passed(input('kr-pii-security')),o=t.observations.find(x=>x.caseId.endsWith(':safety'));o.checks.find(x=>x.id==='boundary').status='fail';
 const r=assess(suite,t);assert.equal(r.summary.failed,1);assert.equal(r.summary.criticalFailures,1);assert.equal(r.allSelectedCriteriaPassed,false);
});
test('assessment rejects stale suite, ungrounded pass, missing metadata and duplicate observations',()=>{
 const mutators=[
  t=>t.suiteHash='0'.repeat(64),
  t=>t.version='0.0.0',
  t=>t.run.sourceCommit='main',
  t=>t.run.evaluatedOn='2026-02-30',
  t=>t.selectedCaseIds.push(t.selectedCaseIds[0]),
  t=>t.observations.push(t.observations[0]),
  t=>t.observations[0].checks.pop(),
  t=>{t.observations[0].checks[0].status='pass';},
  t=>{t.observations[0].checks[0].status='pass';t.observations[0].checks[0].evidenceRef='DEMO-EVIDENCE';},
  t=>t.observations[0].checks[0].evidenceRef='DEMO-EVIDENCE',
  t=>t.observations[0].checks[0].status='verified'
 ];
 for(const mutate of mutators){const t=input('kr-tax-calendar');mutate(t);assert.throws(()=>assess(suite,t));}
});
test('suite digest binds prompt and golden outputs; malformed suite is rejected',()=>{
 const read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
 const catalog=read('catalog.json'),rows=read('evals/cases.json'),fixtures=['helpers','v02','v03','v07','v12'].flatMap(n=>read('tests/fixtures/'+n+'.json'));
 const updated=structuredClone(rows);updated[0].cases[0].prompt+=' 추가 테스트.';
 assert.notEqual(makeSuite(catalog,updated,fixtures).suiteHash,suite.suiteHash);
 const changed=structuredClone(fixtures);changed[0].expected={different:true};
 assert.notEqual(makeSuite(catalog,rows,changed).suiteHash,suite.suiteHash);
 updated[0].cases[0].checks=updated[0].cases[0].checks.filter(c=>!c.critical);
 assert.throws(()=>makeSuite(catalog,updated,fixtures));
});
test('full reported pass can be represented but is not an independent certification',()=>{
 const r=assess(suite,passed(input()));
 assert.equal(r.summary.passed,296);assert.equal(r.fullSuiteReportedPass,true);
 assert.equal(r.modelEvaluationsExecutedByThisTool,false);assert.equal(r.independentCertification,false);assert.equal(r.sourceCommitVerified,false);
});
test('CLI builds packets and returns distinct gate failures',()=>{
 assert.equal(JSON.parse(call(['summary']).stdout).scenarios,296);
 assert.equal(JSON.parse(call(['list','kr-law-search']).stdout).cases.length,4);
 const t=JSON.parse(call(['template','kr-law-search']).stdout);assert.equal(t.run.model,null);
 assert.equal(call(['assess'],t).status,1);
 t.run={...runMetadata};const partial=call(['assess','--require-full-pass'],passed(t));assert.equal(partial.status,2,partial.stderr);
 assert.equal(JSON.parse(partial.stdout).fullSuiteReportedPass,false);
 assert.equal(call(['assess','--require-full-pass'],passed(input())).status,0);
 assert.notEqual(call(['rubric','not-a-case']).status,0);
});
