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
const sample=()=>read('examples/reports/tax-cash-review.json'),version=read('catalog.json').version;
const build=q=>buildReport('tax-prep-review',q,version),review=q=>build(q).report.result.cashReview;
test('split receipts, refunds, transfers and balances reconcile without changing tax ledger amounts',()=>{
 const q=sample(),before=structuredClone(q),r=build(q).report.result,v=r.cashReview;
 assert.deepEqual(v.summary,{accountCount:2,transactionCount:7,incomingWon:1350000,outgoingWon:550000,netMovementWon:800000,
  nonTransferClassifiedNetWon:800000,allocationCount:4,unallocatedWon:150000,transferPairsMatched:1,transferPairsNeedingReview:0,
  ledgerRecords:3,ledgerAmountMatched:3,ledgerRecordsNeedingReview:0,balanceMismatches:0});
 assert.equal(v.accounts[0].expectedClosingBalanceWon,700000);assert.equal(v.accounts[1].expectedClosingBalanceWon,200000);
 assert.equal(v.accounts[0].state,'balance-matched');assert.equal(v.transferPairs[0].state,'transfer-matched');
 const receipt=v.ledgerRows.find(x=>x.recordRef==='R1');
 assert.equal(receipt.allocatedWon,1000000);assert.deepEqual(receipt.transactionRefs,['IN-A','IN-B']);assert.equal(receipt.state,'amount-matched');
 const refund=v.ledgerRows.find(x=>x.recordRef==='R5');
 assert.equal(refund.expectedSignedWon,-100000);assert.equal(refund.expectedMagnitudeWon,100000);
 assert.equal(r.businessRecordedNetWon,650000);assert.equal(r.vatReview.summary.outputTaxWon,90000);
 assert.equal(v.bankConnectionPerformed,false);assert.equal(v.sourceCompletenessVerified,false);assert.equal(v.taxClassificationVerified,false);
 assert.deepEqual(q,before);
});
test('partial and excess allocations remain visible; equal totals never prove individual matches',()=>{
 const q=sample(),t=q.input.cashReview.transactions;
 t[0].allocations[0].amountWon=500000;
 let r=review(q);
 assert.equal(r.ledgerRows.find(x=>x.recordRef==='R1').state,'partially-allocated');
 assert.equal(r.ledgerRows.find(x=>x.recordRef==='R1').differenceWon,-100000);
 assert.equal(r.summary.unallocatedWon,250000);
 t[6].classification='ledger';t[6].allocations=[{recordRef:'R1',amountWon:150000}];
 r=review(q);
 assert.equal(r.ledgerRows.find(x=>x.recordRef==='R1').state,'over-allocated');
 assert.equal(r.ledgerRows.find(x=>x.recordRef==='R1').differenceWon,50000);
 assert.equal(r.summary.ledgerRecordsNeedingReview,1);
});
test('unpaired or unequal transfers and balance discrepancies are not treated as matched',()=>{
 const q=sample();q.input.cashReview.transactions[5].amountWon=190000;
 let r=review(q);
 assert.equal(r.transferPairs[0].state,'transfer-review-needed');
 assert.equal(r.transferPairs[0].amountDifferenceWon,-10000);
 assert.equal(r.accounts[1].balanceDifferenceWon,10000);assert.equal(r.summary.balanceMismatches,1);
 assert.equal(r.summary.nonTransferClassifiedNetWon,800000);
 q.input.cashReview.transactions.splice(5,1);
 r=review(q);assert.equal(r.transferPairs[0].state,'transfer-review-needed');
 assert.equal(r.transferPairs[0].amountDifferenceWon,null);
 assert.equal(r.accounts[1].state,'no-transactions-supplied');assert.equal(r.accounts[1].expectedClosingBalanceWon,null);
});
test('empty supplied transactions and missing balances are never silently confirmed',()=>{
 const q=sample();q.input.cashReview.transactions=[];
 const r=review(q);assert.equal(r.summary.netMovementWon,null);assert.equal(r.summary.incomingWon,null);
 assert.equal(r.summary.unallocatedWon,null);assert.equal(r.summary.ledgerRecordsNeedingReview,3);
 assert.ok(r.accounts.every(a=>a.state==='no-transactions-supplied'&&a.balanceDifferenceWon===null));
 const p=sample();delete p.input.cashReview.accounts[0].openingBalanceWon;
 assert.equal(review(p).accounts[0].state,'balance-not-supplied');
});
test('allocation signs, explicit classifications, duplicate ids and bounded amounts fail closed',()=>{
 for(const mutate of [
  q=>q.input.cashReview=null,
  q=>q.input.cashReview.period.end='2026-12-05',
  q=>q.input.cashReview.period.start='2025-12-31',
  q=>q.input.cashReview.accounts[1].ref='cash-a',
  q=>q.input.cashReview.accounts[0].ref='R-000-00-00000',
  q=>q.input.cashReview.transactions[0].accountRef='unknown',
  q=>q.input.cashReview.transactions[1].ref='in-a',
  q=>q.input.cashReview.transactions[0].date='2026-02-30',
  q=>q.input.cashReview.transactions[0].direction='out',
  q=>q.input.cashReview.transactions[0].amountWon=0,
  q=>q.input.cashReview.transactions[0].allocations[0].recordRef='R3',
  q=>q.input.cashReview.transactions[0].allocations[0].amountWon=600001,
  q=>q.input.cashReview.transactions[0].allocations.push({recordRef:'R1',amountWon:1}),
  q=>q.input.cashReview.transactions[0].transferRef='MOVE-A',
  q=>delete q.input.cashReview.transactions[4].transferRef,
  q=>q.input.cashReview.transactions[4].allocations=[],
  q=>q.input.cashReview.transactions[6].allocations=[],
  q=>q.input.cashReview.transactions[0].extra='PRIVATE-SENTINEL',
  q=>q.input.cashReview.accounts[0].openingBalanceWon=Number.MAX_SAFE_INTEGER
 ]){const q=sample();mutate(q);assert.throws(()=>build(q));}
});
test('cash files combine with VAT and participate in exact input rebuild and tamper checks',t=>{
 const q=sample(),bundle=build(q),files=reportFiles(bundle);
 assert.equal(files.size,16);
 for(const name of ['cash-accounts.csv','cash-transactions.csv','cash-ledger.csv','cash-transfers.csv','vat-documents.csv'])
  assert.ok(files.has(name),name);
 assert.ok(files.get('cash-transactions.csv').includes('partially-allocated')===false);
 assert.ok(files.get('cash-ledger.csv').includes('R1'));assert.ok(files.get('report.html').includes('가명 계좌별 잔액 대사'));
 assert.equal(bundle.report.result.cashReview.coverageState,'user-evidence-recorded');
 const old=build(read('examples/reports/tax-vat-review.json'));
 assert.equal(reportFiles(old).size,12);assert.equal(Object.hasOwn(old.report.result,'cashReview'),false);
 const dir=mkdtempSync(join(tmpdir(),'ks-cash-review-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const out=join(dir,'report');assert.equal(writeReport(out,files).integrityVerified,true);
 assert.equal(verifyReportInput(out,q,version).inputRebuildMatched,true);
 writeFileSync(join(out,'cash-ledger.csv'),'tampered');assert.throws(()=>verifyReport(out));
});
test('CLI returns the same review and rejects malformed fields without echoing data',()=>{
 const q=sample(),cli=fileURLToPath(new URL('scripts/ks.mjs',root));
 const run=x=>spawnSync(process.execPath,[cli,'report','tax-prep-review'],{input:JSON.stringify(x),encoding:'utf8',timeout:20000});
 const good=run(q);assert.equal(good.status,0,good.stderr);assert.deepEqual(JSON.parse(good.stdout),build(q).report);
 q.input.cashReview.transactions[0].extra='PRIVATE-SENTINEL';
 const bad=run(q);assert.equal(bad.status,1);assert.equal(bad.stdout,'');assert.ok(!bad.stderr.includes('PRIVATE-SENTINEL'));
});
