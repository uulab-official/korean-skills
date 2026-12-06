import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {buildReport,reportFiles,reportTypes} from '../scripts/reports.mjs';
import {writeReport,verifyReport,verifyReportInput} from '../scripts/report-io.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const version=read('catalog.json').version,example=type=>read('examples/reports/'+type+'.json');
const build=(type,input=example(type))=>buildReport(type,input,version);
function temp(t){const p=mkdtempSync(join(tmpdir(),'ks-hr-tax-'));t.after(()=>rmSync(p,{recursive:true,force:true}));return p;}
const cli=fileURLToPath(new URL('scripts/ks.mjs',root));
function call(args,input){return spawnSync(process.execPath,[cli,...args],{input,encoding:'utf8',maxBuffer:4*1024*1024,timeout:20000});}

test('six report types, preserving prior reports and adding PII access review',()=>{
 assert.deepEqual(reportTypes,['seller-review','launch-review','calendar-review','hr-review','tax-prep-review','pii-access-review']);
 for(const type of reportTypes)assert.equal(build(type).report.type,type);
});
test('HR combines separate employee ledgers and conditional estimates with per-event evidence',()=>{
 const r=build('hr-review').report,[a,b]=r.result.employees;
 assert.equal(r.result.summary.employees,2);assert.equal(r.result.summary.estimateScenarios,1);assert.equal(r.result.summary.leaveEvents,4);
 assert.equal(a.employeeRef,'EMP-DEMO-01');assert.equal(a.leave.balanceMinutes,6960);assert.equal(a.severance.estimateBeforeTaxWon,6600000);
 assert.equal(a.review.leaveStatus,'review-needed');assert.equal(a.review.leaveEventScopesNeedingReview,1);
 assert.equal(a.leaveEvents.find(e=>e.ref==='E3').evidenceState,'review-needed');
 assert.equal(r.evidence.find(e=>e.scope.endsWith(':leave:event:E3')).sources[0].state,'missing-source');
 assert.equal(a.review.severanceStatus,'user-evidence-recorded');
 assert.equal(b.leave,null);assert.equal(b.review.leaveStatus,'missing-input');assert.equal(b.severance.estimateBeforeTaxWon,null);assert.equal(b.review.severanceStatus,'eligibility-review-needed');
 assert.equal(r.result.actualPaymentDetermined,false);assert.equal(r.approvalGranted,false);assert.equal(r.externalSourcesChecked,false);
 const fs=reportFiles(build('hr-review'));assert.equal(fs.size,10);assert.ok(fs.get('hr-summary.csv').includes('6960'));assert.ok(fs.get('leave-events.csv').includes('E3'));assert.ok(fs.get('severance-estimates.csv').includes('6600000'));
});
test('HR distinguishes missing and empty records, rejects inconsistent periods and duplicates',()=>{
 const x=example('hr-review');
 x.input.employees[1].leave={asOf:x.reportDate,events:[]};
 const e=build('hr-review',x).report.result.employees[1];assert.equal(e.leave.balanceMinutes,0);assert.deepEqual(e.leaveEvents,[]);assert.equal(e.review.leaveStatus,'review-needed');
 for(const mutate of [
  a=>a.input.employees.push(a.input.employees[0]),a=>a.input.employees[0].employeeRef='EMP:BAD',a=>a.input.employees[0].leave.asOf='2026-12-03',
  a=>a.input.employees[0].severance.asOf='2026-12-03',a=>a.input.employees[0].wageBasisPeriod.end='2026-12-05',
  a=>a.input.employees[0].wageBasisPeriod.start='2026-11-30',a=>delete a.input.employees[0].wageBasisPeriod,
  a=>delete a.input.employees[0].severance,a=>a.input.employees[0].realName='PRIVATE-NAME'
 ]){const a=example('hr-review');mutate(a);assert.throws(()=>build('hr-review',a));}
});
test('HR source coverage does not change arithmetic into a legal payment decision',()=>{
 const x=example('hr-review');x.sources.find(s=>s.ref==='DEMO-WAGE-01').validTo='2026-10-31';
 const a=build('hr-review',x).report.result.employees[0];
 assert.equal(a.review.severanceStatus,'review-needed');assert.equal(a.severance.estimateBeforeTaxWon,6600000);assert.equal(a.severance.legalEligibilityVerified,false);
});
test('tax report provides month-level input coverage and separate review flags',()=>{
 const r=build('tax-prep-review').report,v=r.result;
 assert.equal(v.businessRecordedNetWon,650000);assert.equal(v.period.isYearToDate,true);assert.equal(v.period.reviewThrough,'2026-12-04');assert.equal(v.monthly.length,12);
 assert.equal(v.monthly[0].recordCount,5);assert.equal(v.monthly[0].businessRecordedNetWon,650000);assert.equal(v.monthly[1].recordStatus,'no-records-supplied');
 assert.equal(v.coverageState,'user-evidence-recorded');assert.equal(v.recordsCompletenessVerified,false);assert.equal(v.recordsNeedingReview,3);
 assert.ok(v.records.find(x=>x.ref==='R1').reviewFlags.includes('shared-evidence-review'));
 assert.ok(v.records.find(x=>x.ref==='R3').reviewFlags.includes('source-coverage-review'));
 assert.ok(v.records.find(x=>x.ref==='R5').reviewFlags.includes('negative-adjustment-review'));
 assert.equal(v.deductibilityVerified,false);assert.equal(v.taxableIncomeDetermined,false);assert.equal(v.filingPerformed,false);
 const f=reportFiles(build('tax-prep-review'));assert.equal(f.size,10);assert.ok(f.get('tax-monthly.csv').includes('no-records-supplied'));assert.ok(f.get('tax-records.csv').includes('"-100000"'));
});
test('tax cutoff is explicit; future records and year outside scope fail',()=>{
 const a=example('tax-prep-review');a.reportDate='2026-06-30';a.sources=[];a.bindings=[];
 const r=build('tax-prep-review',a).report.result;assert.equal(r.monthly.length,6);assert.equal(r.period.reviewThrough,'2026-06-30');assert.equal(r.coverageState,'missing-evidence');
 a.input.records[0].date='2026-07-01';assert.throws(()=>build('tax-prep-review',a));
 const b=example('tax-prep-review');b.reportDate='2027-01-01';assert.equal(build('tax-prep-review',b).report.result.period.isYearToDate,false);
 const c=example('tax-prep-review');c.reportDate='2025-12-31';c.sources=[];c.bindings=[];assert.throws(()=>build('tax-prep-review',c));
});
test('all report formats can be rebuilt from exact input and verify independently of the local manifest',t=>{
 const base=temp(t);
 for(const type of reportTypes){
  const x=example(type),dest=join(base,type),fs=reportFiles(build(type,x));
  assert.equal(writeReport(dest,fs).integrityVerified,true);
  const v=verifyReportInput(dest,x,version);assert.equal(v.inputRebuildMatched,true);assert.equal(v.inputAuthenticityVerified,false);
  assert.throws(()=>verifyReportInput(dest,x,'0.0.0'));
  const different=structuredClone(x);different.sources.push({ref:'UNUSED-NEW',title:'합성 추가 근거',kind:'internal',reviewState:'unreviewed'});assert.throws(()=>verifyReportInput(dest,different,version));
 }
 // A modified report with a recomputed, unsigned manifest can pass plain
 // integrity verification. Rebuilding from the original input must reject it.
 const dest=join(base,'hr-review'),path=join(dest,'report.md'),manifestPath=join(dest,'manifest.json');
 const bytes=Buffer.from('# modified report\n');writeFileSync(path,bytes);
 const manifest=JSON.parse(readFileSync(manifestPath,'utf8')),row=manifest.files.find(x=>x.name==='report.md');
 row.bytes=bytes.length;row.sha256=createHash('sha256').update(bytes).digest('hex');writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
 assert.equal(verifyReport(dest).integrityVerified,true);
 assert.throws(()=>verifyReportInput(dest,example('hr-review'),version),/differs/);
});
test('CLI bounded UTF-8 input and report-input rebuild contract',t=>{
 const base=temp(t),dest=join(base,'tax-review'),payload=JSON.stringify(example('tax-prep-review'));
 let r=call(['report','tax-prep-review','--out',dest],payload);assert.equal(r.status,0,r.stderr);
 r=call(['verify-report-input',dest],payload);assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).inputRebuildMatched,true);
 r=call(['verify-report-input',dest],JSON.stringify(example('hr-review')));assert.notEqual(r.status,0);assert.equal(r.stdout,'');
 for(const bad of [Buffer.from([0xff,0xfe]),Buffer.alloc(1000001,32)]){
  const p=call(['report','hr-review'],bad);assert.notEqual(p.status,0);assert.equal(p.stdout,'');
  const w=call(['workflow','launch-review'],bad);assert.notEqual(w.status,0);assert.equal(w.stdout,'');
 }
 assert.deepEqual(readdirSync(base),['tax-review']);
});
