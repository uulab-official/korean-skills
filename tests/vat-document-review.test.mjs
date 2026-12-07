import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {buildReport,reportFiles} from '../scripts/reports.mjs';
import {writeReport,verifyReport,verifyReportInput} from '../scripts/report-io.mjs';
import {run as vat} from '../skills/kr-vat-estimate/scripts/run.mjs';

const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const sample=()=>read('examples/reports/tax-vat-review.json'),version=read('catalog.json').version;
const build=q=>buildReport('tax-prep-review',q,version),review=q=>build(q).report.result.vatReview;
test('signed sales and purchases reconcile without inventing unreviewed deduction eligibility',()=>{
 const q=sample(),before=structuredClone(q),r=build(q).report.result,v=r.vatReview,s=v.summary;
 assert.equal(r.businessRecordedNetWon,650000);
 assert.deepEqual(s,{documentCount:5,saleCount:2,purchaseCount:3,saleSupplyWon:900000,purchaseSupplyWon:330000,
  outputTaxWon:90000,includedInputTaxWon:25000,excludedInputTaxWon:5000,unreviewedInputTaxWon:3000,unreviewedPurchases:1,
  netScenarioWon:null,taxAmountsCompared:4,taxAmountsMissing:1,taxAmountMismatches:1,taxDifferenceWon:-1000,absoluteTaxDifferenceWon:1000,
  ledgerLinksSupplied:5,ledgerAmountsCompared:3,ledgerMismatches:0,ledgerLinksNeedingReview:2});
 assert.equal(v.documents.find(r=>r.ref==='SALE-ADJ').expectedTaxWon,-10000);
 assert.equal(v.documents.find(r=>r.ref==='SALE-ADJ').ledger.differenceWon,0);
 assert.equal(v.documents.find(r=>r.ref==='BUY-A').taxState,'amount-mismatch');
 assert.equal(v.documents.find(r=>r.ref==='BUY-B').ledger.state,'record-classification-review');
 assert.equal(v.documents.find(r=>r.ref==='BUY-C').ledger.state,'record-classification-review');
 assert.equal(v.monthly.length,3);
 assert.equal(v.monthly[1].recordState,'no-documents-supplied');assert.equal(v.monthly[1].outputTaxWon,null);
 assert.equal(v.coverageState,'user-evidence-recorded');assert.equal(v.taxReturnAmountDetermined,false);
 assert.equal(v.deductibilityVerified,false);assert.equal(v.filingPerformed,false);assert.equal(r.networkCalled,false);
 assert.deepEqual(q,before);
 q.input.vatReview.documents[2].deduction='excluded';
 assert.equal(review(q).summary.netScenarioWon,65000);
});
test('the existing per-line rounding helper is preserved; negative adjustments negate rounded values',()=>{
 const q=sample(),v=q.input.vatReview;
 v.documents=[{ref:'D-A',date:'2026-01-02',kind:'sale',effect:'add',supplyWon:15,rateBps:1000,recordedTaxWon:2},
 {ref:'D-B',date:'2026-01-03',kind:'purchase',effect:'subtract',supplyWon:15,rateBps:1000,recordedTaxWon:2,deduction:'included'}];
 for(const rounding of ['floor','ceil','half-up']){
  v.rounding=rounding;
  const expected=vat({rounding,sales:[{supply:15,rateBps:1000}],deductiblePurchases:[]}).outputTax;
  const r=review(q);
  assert.equal(r.documents[0].expectedTaxWon,expected);assert.equal(r.documents[1].expectedTaxWon,-expected);
  assert.equal(r.summary.netScenarioWon,expected*2);
  assert.equal(r.summary.taxDifferenceWon,0);
  assert.equal(r.summary.absoluteTaxDifferenceWon,2*Math.abs(2-expected));
 }
 v.documents=[];const r=review(q);
 assert.equal(r.summary.documentCount,0);assert.equal(r.summary.netScenarioWon,null);assert.equal(r.summary.outputTaxWon,null);
 assert.ok(r.monthly.every(m=>m.recordState==='no-documents-supplied'&&m.netScenarioWon===null));
});
test('gross ledger basis uses recorded tax rather than expected tax and reports dates separately',()=>{
 const q=sample(),sale=q.input.vatReview.documents[0],purchase=q.input.vatReview.documents[1];
 sale.ledgerLink.basis='gross-recorded-tax';q.input.records[0].amountWon=1100000;
 purchase.ledgerLink.basis='gross-recorded-tax';q.input.records[1].amountWon=274000;
 let v=review(q);
 assert.equal(v.documents[0].ledger.state,'matched');assert.equal(v.documents[1].ledger.state,'matched');
 assert.equal(v.documents[1].taxDifferenceWon,-1000);
 q.input.records[1].date='2026-01-04';
 v=review(q);assert.equal(v.documents[1].ledger.state,'date-mismatch');
 q.input.records[1].amountWon=275000;
 assert.equal(review(q).documents[1].ledger.state,'amount-and-date-mismatch');
 delete purchase.recordedTaxWon;
 assert.equal(review(q).documents[1].ledger.state,'recorded-tax-required');
 purchase.ledgerLink.recordRef='NOT-SUPPLIED';
 assert.equal(review(q).documents[1].ledger.state,'record-not-supplied');
});
test('document and linked ledger evidence remain independent of amount matching',()=>{
 const q=sample(),sale=q.input.vatReview.documents[0];
 q.sources.find(s=>s.ref==='DOC1').validTo='2026-01-01';
 const r=review(q).documents[0];
 assert.equal(r.taxState,'amount-matched');assert.equal(r.ledger.state,'matched');
 assert.ok(r.reviewFlags.includes('document-evidence-review'));assert.ok(r.reviewFlags.includes('ledger-evidence-review'));
 delete sale.ledgerLink;assert.equal(review(q).documents[0].ledger,null);
});
test('invalid directions, dates, classifications, unsafe amounts and reused links fail closed',()=>{
 for(const change of [
  q=>q.input.vatReview=null,
  q=>q.input.vatReview.period.start='2025-12-31',
  q=>q.input.vatReview.period.end='2026-12-05',
  q=>q.input.vatReview.period.start='2026-02-30',
  q=>q.input.vatReview.rounding='bad',
  q=>q.input.vatReview.documents[0].date='2026-04-01',
  q=>q.input.vatReview.documents[0].effect='unknown',
  q=>q.input.vatReview.documents[0].deduction='included',
  q=>delete q.input.vatReview.documents[1].deduction,
  q=>q.input.vatReview.documents[1].deduction='automatic',
  q=>q.input.vatReview.documents[1].ref='sale-a',
  q=>q.input.vatReview.documents[1].ref='R-000-00-00000',
  q=>q.input.vatReview.documents[0].supplyWon=-1,
  q=>q.input.vatReview.documents[0].recordedTaxWon=-1,
  q=>q.input.vatReview.documents[0].rateBps=10001,
  q=>q.input.vatReview.documents[1].ledgerLink.recordRef='R1',
  q=>q.input.vatReview.documents[0].ledgerLink.basis='guess',
  q=>q.input.vatReview.documents[0].ledgerLink.extra='PRIVATE-SENTINEL',
  q=>q.input.vatReview.documents[0].extra='PRIVATE-SENTINEL',
  q=>{const d=q.input.vatReview.documents[0];d.supplyWon=Number.MAX_SAFE_INTEGER;d.recordedTaxWon=100;d.ledgerLink.basis='gross-recorded-tax';}
 ]){const q=sample();change(q);assert.throws(()=>build(q));}
});
test('VAT CSV and HTML export and rebuild preserve earlier report formats',t=>{
 const q=sample(),bundle=build(q),files=reportFiles(bundle);
 assert.equal(files.size,12);
 assert.ok(files.get('vat-documents.csv').includes('"-10000"'));
 assert.ok(files.get('vat-monthly.csv').includes('no-documents-supplied'));
 assert.ok(files.get('report.html').includes('자료별 세액 및 장부 대사'));
 assert.ok(bundle.report.evidence.some(e=>e.scope==='vat:document:SALE-A'));
 const old=build(read('examples/reports/tax-prep-review.json'));
 assert.equal(Object.hasOwn(old.report.result,'vatReview'),false);assert.equal(reportFiles(old).size,10);
 const dir=mkdtempSync(join(tmpdir(),'ks-vat-review-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const out=join(dir,'report');assert.equal(writeReport(out,files).integrityVerified,true);
 assert.equal(verifyReportInput(out,q,version).inputRebuildMatched,true);
 writeFileSync(join(out,'vat-documents.csv'),'tampered');
 assert.throws(()=>verifyReport(out));
});
test('root CLI returns the same report and rejects malformed fields without echoing input',()=>{
 const q=sample(),cli=fileURLToPath(new URL('scripts/ks.mjs',root));
 const run=x=>spawnSync(process.execPath,[cli,'report','tax-prep-review'],{input:JSON.stringify(x),encoding:'utf8',timeout:20000});
 const good=run(q);assert.equal(good.status,0,good.stderr);assert.deepEqual(JSON.parse(good.stdout),build(q).report);
 q.input.vatReview.documents[0].extra='PRIVATE-SENTINEL';
 const bad=run(q);assert.equal(bad.status,1);assert.equal(bad.stdout,'');assert.ok(!bad.stderr.includes('PRIVATE-SENTINEL'));
});
