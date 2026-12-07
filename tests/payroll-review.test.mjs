import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {buildReport,reportFiles} from '../scripts/reports.mjs';
import {writeReport,verifyReport,verifyReportInput} from '../scripts/report-io.mjs';
import {run as payroll} from '../skills/kr-payroll-statement/scripts/run.mjs';

const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const sample=()=>read('examples/reports/hr-payroll-review.json'),version=read('catalog.json').version;
const build=q=>buildReport('hr-review',q,version),review=q=>build(q).report.result.payrollReview;
test('supplied payroll totals and payment reconciliation stay separate from leave and severance',()=>{
 const q=sample(),before=structuredClone(q),result=build(q).report.result,p=result.payrollReview;
 assert.deepEqual(p.period,{start:'2026-11-01',end:'2026-11-30',days:30});
 assert.deepEqual(p.summary,{employees:3,payrollRecordsSupplied:2,missingPayrollRecords:1,
  paymentRecordsSupplied:1,paymentRecordsMissing:1,amountMatched:0,amountMismatch:1,
  grossWon:4300000,deductionsWon:150000,netWon:4150000,comparedNetWon:2350000,
  reportedPaidWon:2340000,differenceWon:-10000,lineCount:5});
 const [a,b,c]=p.rows;
 assert.equal(a.payroll.paymentState,'amount-mismatch');assert.equal(a.payroll.differenceWon,-10000);
 assert.deepEqual(payroll({earnings:a.payroll.earnings.map(x=>x.amountWon),deductions:a.payroll.deductions.map(x=>x.amountWon)}),
  {gross:a.payroll.grossWon,deductions:a.payroll.deductionsWon,net:a.payroll.netWon});
 assert.equal(a.review.status,'amount-mismatch');assert.equal(a.review.lineScopesNeedingReview,1);
 assert.equal(b.payroll.paymentState,'payment-not-supplied');assert.equal(b.payroll.differenceWon,null);
 assert.equal(b.review.status,'payment-review-needed');assert.equal(c.payroll,null);assert.equal(c.review.status,'missing-input');
 assert.equal(result.employees[0].severance.estimateBeforeTaxWon,6600000);
 assert.equal(p.paymentVerified,false);assert.equal(p.workforceCoverageVerified,false);
 assert.equal(p.statutoryDeductionsVerified,false);assert.equal(p.legalPayslipComplianceVerified,false);
 assert.deepEqual(q,before);
});
test('evidence state does not replace arithmetic or authenticate reported payment',()=>{
 const q=sample(),a=q.input.employees[0].payroll;
 a.payment.amountWon=2350000;
 let r=review(q).rows[0];assert.equal(r.payroll.paymentState,'amount-matched');assert.equal(r.review.status,'evidence-review-needed');
 a.deductions[1].evidenceRef='PAY-DEDUCT';
 r=review(q).rows[0];assert.equal(r.review.status,'user-evidence-recorded');
 q.sources.find(x=>x.ref==='PAY-TRANSFER').validTo='2026-11-30';
 const p=review(q);r=p.rows[0];
 assert.equal(r.review.status,'evidence-review-needed');assert.equal(r.review.paymentEvidenceState,'review-needed');
 assert.equal(r.payroll.differenceWon,0);assert.equal(p.paymentVerified,false);
});
test('missing payroll and missing payments are not coerced to zero; explicit zero is retained',()=>{
 const q=sample();for(const e of q.input.employees)delete e.payroll;
 const absent=review(q);
 assert.equal(absent.summary.grossWon,null);assert.equal(absent.summary.netWon,null);assert.equal(absent.summary.reportedPaidWon,null);
 q.input.employees[0].payroll={earnings:[{ref:'ZERO',amountWon:0}],deductions:[],payment:{paidOn:'2026-12-01',amountWon:0}};
 const zero=review(q);
 assert.equal(zero.summary.netWon,0);assert.equal(zero.summary.reportedPaidWon,0);
 assert.equal(zero.summary.differenceWon,0);assert.equal(zero.summary.amountMatched,1);
 q.input.employees[0].payroll.payment=null;
 assert.equal(review(q).summary.differenceWon,null);
});
test('invalid fields, date windows, duplicate line references, unsafe amounts and aggregate limits fail closed',()=>{
 for(const change of [
  q=>delete q.input.payrollPeriod,
  q=>q.input.payrollPeriod.start='2026-02-30',
  q=>q.input.payrollPeriod.start='2026-12-01',
  q=>q.input.payrollPeriod.end='2026-12-05',
  q=>q.input.payrollPeriod.start='2024-01-01',
  q=>q.input.employees[0].payroll.earnings=[],
  q=>q.input.employees[0].payroll.earnings[0].amountWon=-1,
  q=>q.input.employees[0].payroll.earnings[0].amountWon=1.5,
  q=>q.input.employees[0].payroll.deductions[0].amountWon=3000000,
  q=>q.input.employees[0].payroll.deductions[0].ref='base-pay',
  q=>q.input.employees[0].payroll.earnings[0].ref='R-000-00-00000',
  q=>q.input.employees[0].payroll.earnings[0].extra='PRIVATE-SENTINEL',
  q=>q.input.employees[0].payroll.payment.paidOn='2026-10-31',
  q=>q.input.employees[0].payroll.payment.paidOn='2026-12-05',
  q=>q.input.employees[0].payroll.payment.amountWon=null,
  q=>q.input.employees[0].payroll.earnings[0].amountWon=Number.MAX_SAFE_INTEGER
 ]){const q=sample();change(q);assert.throws(()=>build(q));}
 const q=sample();q.input.employees=Array.from({length:11},(_,i)=>({employeeRef:'E'+i,
  payroll:{earnings:Array.from({length:100},(_,j)=>({ref:'L'+j,amountWon:1})),deductions:[]}}));
 q.bindings=[];assert.throws(()=>build(q),/1000 payroll lines/);
});
test('payroll files participate in existing report integrity and exact input rebuild checks',t=>{
 const q=sample(),bundle=build(q),files=reportFiles(bundle);
 assert.equal(files.size,12);
 assert.ok(files.get('payroll-summary.csv').includes('"-10000"'));
 assert.ok(files.get('payroll-lines.csv').includes('DEDUCTION-B'));
 assert.ok(files.get('report.html').includes('직원별 급여 및 지급 대사'));
 const old=read('examples/reports/hr-review.json');
 assert.equal(Object.hasOwn(build(old).report.result,'payrollReview'),false);
 assert.equal(reportFiles(build(old)).size,10);
 const dir=mkdtempSync(join(tmpdir(),'ks-payroll-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const out=join(dir,'report');assert.equal(writeReport(out,files).integrityVerified,true);
 assert.equal(verifyReportInput(out,q,version).inputRebuildMatched,true);
 writeFileSync(join(out,'payroll-lines.csv'),'tampered');
 assert.throws(()=>verifyReport(out));
});
test('root CLI returns the same payroll review, with no actual payment or network access',()=>{
 const q=sample(),cli=fileURLToPath(new URL('scripts/ks.mjs',root));
 const run=x=>spawnSync(process.execPath,[cli,'report','hr-review'],{input:JSON.stringify(x),encoding:'utf8',timeout:20000});
 const good=run(q);assert.equal(good.status,0,good.stderr);
 assert.deepEqual(JSON.parse(good.stdout),build(q).report);
 q.input.employees[0].payroll.earnings[0].extra='PRIVATE-SENTINEL';
 const bad=run(q);assert.equal(bad.status,1);assert.equal(bad.stdout,'');assert.ok(!bad.stderr.includes('PRIVATE-SENTINEL'));
});
