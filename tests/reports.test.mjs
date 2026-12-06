import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,symlinkSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {buildReport,reportFiles,csv,reportTypes} from '../scripts/reports.mjs';
import {writeReport,verifyReport} from '../scripts/report-io.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const version=read('catalog.json').version,example=type=>read('examples/reports/'+type+'.json');
function temp(t){const p=mkdtempSync(join(tmpdir(),'ks-report-'));t.after(()=>rmSync(p,{recursive:true,force:true}));return p;}
test('seller report carries arithmetic and separate source coverage states',()=>{
 const r=buildReport('seller-review',example('seller-review'),version).report;
 assert.equal(r.result.products[0].unitEconomics.contribution,7500);
 assert.equal(r.result.settlement.deltaWon,-100);assert.equal(r.state,'review-required');
 assert.equal(r.evidence[0].state,'review-needed');assert.equal(r.evidence[1].state,'missing-evidence');
 assert.equal(r.summary.recordedScopes,0);assert.equal(r.approvalGranted,false);
});
test('launch links checklist evidence and never echoes code contents',()=>{
 const x=example('launch-review');x.input.files[0].content='const email = "PRIVATE_SENTINEL";';
 const r=buildReport('launch-review',x,version);
 assert.equal(r.report.evidence.find(x=>x.scope==='privacy-notice').state,'user-evidence-recorded');
 assert.equal(r.report.evidence.find(x=>x.scope==='account-deletion').sources[0].state,'missing-source');
 for(const text of reportFiles(r).values())assert.ok(!text.includes('PRIVATE_SENTINEL'));
});
test('calendar export requires user confirmation and evidence validity',()=>{
 const x=buildReport('calendar-review',example('calendar-review'),version);
 assert.equal(x.report.result.days.workingDays,5);
 assert.equal(x.report.result.schedule.exportedCount,1);
 assert.equal(x.report.result.schedule.excludedMissingEvidence,1);
 assert.equal(x.report.result.schedule.excludedUnconfirmed,1);
 assert.equal(x.calendarIcs.split('\r\n').filter(s=>s==='BEGIN:VEVENT').length,1);
 assert.ok(!x.calendarIcs.includes('근거 없는'));
 const late=example('calendar-review');late.sources[0].validTo='2026-12-09';
 assert.equal(buildReport('calendar-review',late,version).report.result.schedule.exportedCount,0);
});
test('source validation rejects duplicate refs, unsafe URLs, invalid dates and unknown bindings',()=>{
 for(const mutate of [
  x=>x.sources.push(x.sources[0]),
  x=>Object.assign(x.sources[0],{kind:'vendor',url:'https://example.com/?key=secret'}),
  x=>Object.assign(x.sources[0],{kind:'vendor',url:'javascript:alert(1)'}),
  x=>Object.assign(x.sources[0],{reviewedOn:'2026-12-05'}),
  x=>Object.assign(x.sources[0],{validFrom:'2026-12-30',validTo:'2026-12-01'}),
  x=>x.bindings.push({scope:'unknown',sourceRefs:['A']}),
  x=>x.input.unexpected=true
 ]){const x=example('seller-review');mutate(x);assert.throws(()=>buildReport('seller-review',x,version));}
});
test('HTML escapes all supplied content and CSV neutralizes formulas without changing signed numbers',()=>{
 const x=example('calendar-review');x.sources[0].title='<script>alert(1)</script>';x.input.schedule.events[0].title='=1+1';
 const files=reportFiles(buildReport('calendar-review',x,version));
 assert.ok(!files.get('report.html').includes('<script>alert(1)</script>'));assert.ok(files.get('report.html').includes('&lt;script&gt;'));
 assert.ok(files.get('schedule.csv').includes("\"'=1+1\""));assert.ok(csv([['-1',-1,'＋1']]).includes("\"'-1\",\"-1\",\"'＋1\""));
 assert.ok(files.get('report.html').includes("default-src 'none'"));
});
test('deterministic output, exclusive writes, SHA-256 verification and tamper rejection',t=>{
 const base=temp(t);for(const type of reportTypes){
  const a=reportFiles(buildReport(type,example(type),version)),b=reportFiles(buildReport(type,example(type),version));assert.deepEqual([...a],[...b]);
  const dest=join(base,type);const summary=writeReport(dest,a);assert.equal(summary.integrityVerified,true);assert.equal(summary.authenticityVerified,false);assert.equal(summary.filesVerified,a.size-1);
  assert.throws(()=>writeReport(dest,a));
  assert.equal(verifyReport(dest).integrityVerified,true);
  writeFileSync(join(dest,'report.md'),'tampered');
  assert.throws(()=>verifyReport(dest));
 }
});
test('manifest cannot request arbitrary files, duplicate names or extra output files',t=>{
 const base=temp(t),dest=join(base,'out');const files=reportFiles(buildReport('seller-review',example('seller-review'),version));writeReport(dest,files);
 const original=files.get('manifest.json'),m=JSON.parse(original);
 m.files[0].name='../private.txt';writeFileSync(join(dest,'manifest.json'),JSON.stringify(m));assert.throws(()=>verifyReport(dest));
 writeFileSync(join(dest,'manifest.json'),original);writeFileSync(join(dest,'extra.txt'),'x');assert.throws(()=>verifyReport(dest));
});
test('CLI report example, preview, export and verify',t=>{
 const base=temp(t),dest=join(base,'review'),cli=fileURLToPath(new URL('scripts/ks.mjs',root));
 const call=(args,input)=>spawnSync(process.execPath,[cli,...args],{input,encoding:'utf8',timeout:20000});
 const ex=call(['report-example','calendar-review']);assert.equal(ex.status,0,ex.stderr);
 const preview=call(['report','calendar-review'],ex.stdout);assert.equal(preview.status,0,preview.stderr);assert.equal(JSON.parse(preview.stdout).state,'review-required');assert.deepEqual(readdirSync(base),[]);
 const result=call(['report','calendar-review','--out',dest],ex.stdout);assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).integrityVerified,true);
 assert.equal(call(['verify-report',dest]).status,0);
 assert.notEqual(call(['report','calendar-review','--out',dest],ex.stdout).status,0);
 assert.notEqual(call(['report','../../package.json'],'{}').status,0);
});

test('PII report separates policy evidence, scenario evidence and expectation mismatches',()=>{
 const r=buildReport('pii-access-review',example('pii-access-review'),version).report;
 assert.equal(r.result.summary.cases,8);assert.equal(r.result.summary.unexpectedAllow,1);
 assert.equal(r.result.summary.unexpectedDeny,1);assert.equal(r.result.summary.reasonMismatch,1);
 assert.equal(r.result.policyEvidenceState,'user-evidence-recorded');
 assert.equal(r.result.results.find(x=>x.requestId==='CASE-01').evidenceState,'user-evidence-recorded');
 const expiry=r.result.results.find(x=>x.requestId==='CASE-04');
 assert.equal(expiry.scenarioDateKst,'2026-12-05');assert.equal(expiry.actualDecision,'deny');assert.equal(expiry.evidenceState,'review-needed');
 assert.equal(r.result.results.find(x=>x.requestId==='CASE-06').status,'unexpected-allow');
 assert.equal(r.evidence.find(x=>x.scope==='case:CASE-06').sources[0].state,'missing-source');
 assert.equal(r.summary.evidenceScopes,9);assert.equal(r.summary.recordedScopes,2);
 assert.equal(r.state,'review-required');assert.equal(r.approvalGranted,false);assert.equal(r.result.authorizationEnforced,false);assert.equal(r.result.auditPersisted,false);
});
test('PII report flags future KST scenarios without treating evidence as a passing test',()=>{
 const x=example('pii-access-review');x.input.cases[5].asOf='2026-12-05T15:00:00Z';
 x.bindings=x.bindings.filter(b=>b.scope!=='case:CASE-06');
 x.bindings.push({scope:'case:CASE-08',sourceRefs:['SRC-CASE-01']});
 const r=buildReport('pii-access-review',x,version).report;
 assert.equal(r.result.plannedScenarioCount,1);
 const future=r.result.results.find(x=>x.requestId==='CASE-06');
 assert.equal(future.scenarioDateKst,'2026-12-06');assert.equal(future.plannedScenario,true);
 assert.equal(r.result.policyEvidenceState,'review-needed');
 const mismatch=r.result.results.find(x=>x.requestId==='CASE-08');
 assert.equal(mismatch.status,'reason-mismatch');assert.equal(mismatch.evidenceState,'user-evidence-recorded');
 x.bindings.push({scope:'case:UNKNOWN',sourceRefs:['SRC-POLICY']});
 assert.throws(()=>buildReport('pii-access-review',x,version));
});
test('PII report exports three review CSVs and a local audit preview only',()=>{
 const x=example('pii-access-review'),bundle=buildReport('pii-access-review',x,version),files=reportFiles(bundle);
 assert.equal(files.size,9);
 assert.ok(files.get('access-cases.csv').includes('CASE-01'));
 assert.ok(!files.get('access-mismatches.csv').includes('CASE-01'));
 for(const id of ['CASE-06','CASE-07','CASE-08'])assert.ok(files.get('access-mismatches.csv').includes(id));
 assert.ok(files.get('report.html').includes('권한 정책 검토 요약'));
 assert.ok(!files.has('schedule.ics'));
 const allMatch=example('pii-access-review');allMatch.input.cases=allMatch.input.cases.slice(0,5);allMatch.bindings=allMatch.bindings.filter(b=>b.scope!=='case:CASE-06');
 const matching=reportFiles(buildReport('pii-access-review',allMatch,version));
 assert.equal(matching.get('access-mismatches.csv').trim().split('\r\n').length,1);
 x.input.cases[0].rawValue='PRIVATE_SENTINEL';
 assert.throws(()=>buildReport('pii-access-review',x,version));
});
