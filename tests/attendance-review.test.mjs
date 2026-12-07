import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {buildReport,reportFiles} from '../scripts/reports.mjs';
import {writeReport,verifyReport,verifyReportInput} from '../scripts/report-io.mjs';

const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const sample=()=>read('examples/reports/hr-attendance-review.json'),version=read('catalog.json').version;
const build=q=>buildReport('hr-review',q,version),review=q=>build(q).report.result.attendanceReview;
test('attendance allocations reconcile only linked earning lines, without changing payroll',()=>{
 const q=sample(),before=structuredClone(q),result=build(q).report.result,a=result.attendanceReview;
 assert.deepEqual(a.summary,{employees:3,attendanceRecordsSupplied:2,attendanceMissing:1,dailyRecords:2,
  allocationCount:3,ruleCount:3,totalMinutes:420,expectedWon:205000,comparedExpectedWon:180000,
  comparedEarningsWon:200000,amountMatched:0,amountMismatch:1,notCompared:2,differenceWon:20000,absoluteDifferenceWon:20000});
 const [r1,r2,r3]=a.rows,[extra,night]=r1.attendance.calculations;
 assert.equal(extra.totalMinutes,360);assert.equal(extra.expectedWon,180000);
 assert.equal(extra.recordedEarningWon,200000);assert.equal(extra.differenceWon,20000);assert.equal(extra.reviewStatus,'amount-mismatch');
 assert.equal(night.expectedWon,25000);assert.equal(night.state,'earning-line-not-supplied');assert.equal(night.differenceWon,null);
 assert.equal(r1.reviewStatus,'amount-mismatch');
 assert.equal(r2.attendance.recordState,'no-records-supplied');assert.equal(r2.attendance.calculations[0].expectedWon,null);
 assert.equal(r2.reviewStatus,'comparison-incomplete');assert.equal(r3.reviewStatus,'missing-input');
 assert.equal(result.payrollReview.summary.netWon,4150000);assert.equal(result.payrollReview.summary.differenceWon,-10000);
 assert.equal(a.workTimeCoverageVerified,false);assert.equal(a.legalEntitlementDetermined,false);assert.equal(a.statutoryRateVerified,false);
 assert.equal(a.paymentPerformed,false);assert.equal(result.networkCalled,false);
 assert.deepEqual(q,before);
});
test('rounding once per rule, explicit zero minutes, missing payroll and incomplete evidence remain distinct',()=>{
 const q=sample(),e=q.input.employees[0],a=e.attendance;
 a.rules=[{ref:'R',earningRef:'TIME-EXTRA',hourlyRateWon:101,multiplierBps:10000,rounding:'half-up'}];
 a.records=[{ref:'A',date:'2026-11-03',workedMinutes:1,allocations:[{ruleRef:'R',minutes:1}]},
  {ref:'B',date:'2026-11-04',workedMinutes:1,allocations:[{ruleRef:'R',minutes:1}]}];
 for(const [mode,expected] of [['floor',3],['ceil',4],['half-up',3]]){
  a.rules[0].rounding=mode;
  assert.equal(review(q).rows[0].attendance.calculations[0].expectedWon,expected);
 }
 a.records=[{ref:'A',date:'2026-11-03',workedMinutes:0,allocations:[]}];
 e.payroll.earnings[1].amountWon=0;
 let c=review(q).rows[0].attendance.calculations[0];
 assert.equal(c.expectedWon,0);assert.equal(c.differenceWon,0);assert.equal(c.reviewStatus,'evidence-review-needed');
 delete e.payroll;
 c=review(q).rows[0].attendance.calculations[0];assert.equal(c.state,'payroll-not-supplied');assert.equal(c.differenceWon,null);
 a.records=[];assert.equal(review(q).summary.expectedWon,null);assert.equal(review(q).summary.totalMinutes,null);
});
test('evidence dates and earning evidence are independent from numerical matching',()=>{
 const q=sample(),e=q.input.employees[0];
 e.attendance.rules.pop();
 e.attendance.records[0].allocations=[{ruleRef:'EXTRA',minutes:240}];
 e.payroll.earnings[1].amountWon=210000;
 let r=review(q).rows[0];assert.equal(r.reviewStatus,'user-evidence-recorded');
 q.sources.find(s=>s.ref==='TIME-DAY').validTo='2026-11-03';
 r=review(q).rows[0];assert.equal(r.attendance.calculations[0].differenceWon,0);
 assert.equal(r.reviewStatus,'evidence-review-needed');
 q.sources.find(s=>s.ref==='TIME-DAY').validTo='2026-11-30';
 delete e.payroll.earnings[1].evidenceRef;
 assert.equal(review(q).rows[0].reviewStatus,'evidence-review-needed');
});
test('opposite differences do not hide mismatches in aggregate totals',()=>{
 const q=sample(),e=q.input.employees[0];
 e.payroll.earnings.push({ref:'TIME-NIGHT',amountWon:5000});
 const s=review(q).summary;
 assert.equal(s.differenceWon,0);assert.equal(s.absoluteDifferenceWon,40000);
 assert.equal(s.amountMismatch,2);
});
test('invalid allocation, repeated dates or earning targets, unsafe values and limits fail closed',()=>{
 for(const change of [
  q=>delete q.input.payrollPeriod,
  q=>q.input.employees[0].attendance.records[0].workedMinutes=241,
  q=>q.input.employees[0].attendance.records[0].workedMinutes=1441,
  q=>q.input.employees[0].attendance.records[0].date='2026-10-31',
  q=>q.input.employees[0].attendance.records[0].date='2026-11-31',
  q=>q.input.employees[0].attendance.records[1].date='2026-11-03',
  q=>q.input.employees[0].attendance.records[1].ref='day-a',
  q=>q.input.employees[0].attendance.records[0].allocations[0].minutes=-1,
  q=>q.input.employees[0].attendance.records[0].allocations[1].ruleRef='EXTRA',
  q=>q.input.employees[0].attendance.records[0].allocations[0].ruleRef='UNKNOWN',
  q=>q.input.employees[0].attendance.rules[1].ref='extra',
  q=>q.input.employees[0].attendance.rules[1].earningRef='time-extra',
  q=>q.input.employees[0].attendance.rules[0].hourlyRateWon=-1,
  q=>q.input.employees[0].attendance.rules[0].hourlyRateWon=Number.MAX_SAFE_INTEGER,
  q=>q.input.employees[0].attendance.rules[0].multiplierBps=100001,
  q=>q.input.employees[0].attendance.rules[0].rounding='bad',
  q=>q.input.employees[0].attendance.rules[0].rateSource='PRIVATE-SENTINEL',
  q=>q.input.employees[0].attendance.rules=[],
  q=>q.input.employees[0].attendance.records[0].ref='R-000-00-00000'
 ]){const q=sample();change(q);assert.throws(()=>build(q));}
});
test('attendance CSV, HTML and manifest rebuild preserve earlier report formats',t=>{
 const q=sample(),bundle=build(q),files=reportFiles(bundle);
 assert.equal(files.size,14);assert.ok(files.get('attendance-days.csv').includes('DAY-A'));
 assert.ok(files.get('attendance-pay.csv').includes('"180000"'));assert.ok(files.get('attendance-pay.csv').includes('earning-line-not-supplied'));
 assert.ok(files.get('report.html').includes('시간 기반 급여 항목 대사'));
 assert.ok(bundle.report.evidence.some(e=>e.scope==='employee:EMP-DEMO-01:attendance:day:DAY-A'));
 const old=build(read('examples/reports/hr-payroll-review.json'));
 assert.equal(Object.hasOwn(old.report.result,'attendanceReview'),false);assert.equal(reportFiles(old).size,12);
 const dir=mkdtempSync(join(tmpdir(),'ks-attendance-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const out=join(dir,'report');assert.equal(writeReport(out,files).integrityVerified,true);
 assert.equal(verifyReportInput(out,q,version).inputRebuildMatched,true);
 writeFileSync(join(out,'attendance-pay.csv'),'tampered');
 assert.throws(()=>verifyReport(out));
});
test('CLI generates the same report and rejects malformed attendance without echoing input',()=>{
 const q=sample(),cli=fileURLToPath(new URL('scripts/ks.mjs',root));
 const run=x=>spawnSync(process.execPath,[cli,'report','hr-review'],{input:JSON.stringify(x),encoding:'utf8',timeout:20000});
 const r=run(q);assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout),build(q).report);
 q.input.employees[0].attendance.rules[0].extra='PRIVATE-SENTINEL';
 const bad=run(q);assert.equal(bad.status,1);assert.equal(bad.stdout,'');assert.ok(!bad.stderr.includes('PRIVATE-SENTINEL'));
});
