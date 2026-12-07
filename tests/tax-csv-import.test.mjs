import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {prepareTaxCsv,importTaxCsv,taxCsvTemplates} from '../scripts/tax-csv-import.mjs';
import {buildReport} from '../scripts/reports.mjs';

const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const sample=()=>read('examples/import/tax-csv.json'),version=read('catalog.json').version;
const prepare=q=>prepareTaxCsv(q,version),sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const cli=fileURLToPath(new URL('scripts/ks.mjs',root));
const call=(args,q)=>spawnSync(process.execPath,[cli,...args],{input:q===undefined?'':JSON.stringify(q),encoding:'utf8',timeout:20000});

test('five CSV tables convert to the original tax, VAT and cash report input',()=>{
 const q=sample(),before=structuredClone(q),p=prepare(q);
 const expected=read('examples/reports/tax-cash-review.json');
 assert.deepEqual(p.envelope,expected);
 assert.deepEqual(buildReport('tax-prep-review',p.envelope,version),buildReport('tax-prep-review',expected,version));
 assert.deepEqual(p.review.tables.map(t=>[t.table,t.records,t.headerLanguage]),[
  ['ledger',5,'ko'],['vat',5,'ko'],['accounts',2,'ko'],['transactions',7,'ko'],['allocations',4,'ko']
 ]);
 assert.equal(p.review.tables[0].sourceSha256,sha(q.ledgerCsv));
 assert.equal(p.review.inputSha256,sha(JSON.stringify(p.envelope)));
 assert.equal(p.review.state,'review-ready');
 assert.equal(p.review.networkCalled,false);assert.equal(p.review.filesWritten,false);
 assert.equal(p.review.sourceAuthenticityVerified,false);assert.equal(p.review.taxReturnAmountDetermined,false);
 assert.ok(!JSON.stringify(p.review).includes('CASH-A'));
 assert.ok(!JSON.stringify(p.review).includes('DOC1'));
 assert.deepEqual(importTaxCsv(q,version,p.review.reviewSha256),expected);
 assert.deepEqual(q,before);
});
test('Korean and English headers, UTF-8 BOM and quoted canonical fields are accepted',()=>{
 const q=sample(),p=prepare(q);
 const templates=taxCsvTemplates('en');
 q.ledgerCsv='\uFEFF'+templates.ledger+q.ledgerCsv.split('\r\n').slice(1).join('\r\n');
 q.ledgerCsv=q.ledgerCsv.replace('R1,2026','"R1",2026');
 const result=prepare(q);
 assert.equal(result.review.tables[0].headerLanguage,'en');
 assert.deepEqual(result.envelope,p.envelope);
 assert.notEqual(result.review.reviewSha256,p.review.reviewSha256);
 assert.throws(()=>importTaxCsv(q,version,p.review.reviewSha256),/digest mismatch/);
 assert.throws(()=>taxCsvTemplates('xx'));
 for(const language of ['ko','en']){
  const t=taxCsvTemplates(language);
  assert.deepEqual(Object.keys(t),['ledger','vat','accounts','transactions','allocations']);
  assert.ok(Object.values(t).every(v=>v.endsWith('\r\n')));
 }
});
test('minimal ledger import preserves signed adjustments and rejects zero ledger records',()=>{
 const q={reportDate:'2026-12-04',taxYear:2026,ledgerCsv:taxCsvTemplates().ledger+
  'REF-A,2026-01-01,income,business,-100,\r\nREF-B,2026-01-02,expense,unclassified,1,\r\n'};
 const p=prepare(q);
 assert.deepEqual(p.envelope.input.records.map(r=>r.amountWon),[-100,1]);
 assert.equal(p.review.vatDocuments,null);assert.equal(p.review.cashTransactions,null);
 assert.ok(!Object.hasOwn(p.envelope.input.records[0],'evidenceRef'));
 const zero=structuredClone(q);zero.ledgerCsv=zero.ledgerCsv.replace('unclassified,1,','unclassified,0,');
 assert.throws(()=>prepare(zero),/Invalid ledger CSV record 3/);
 q.ledgerCsv=taxCsvTemplates().ledger;
 assert.equal(prepare(q).review.ledgerRecords,0);
});
test('invalid CSV rows and header shapes are rejected without echoing original fields',()=>{
 const invalid=[
  q=>q.ledgerCsv=q.ledgerCsv.replace('거래참조','PRIVATE-SENTINEL'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('일자','거래참조'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('1000000','"1,000,000"'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('1000000','1e6'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('1000000','+1000000'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('1000000','9007199254740992'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('1000000',''),
  q=>q.ledgerCsv=q.ledgerCsv.replace('1000000','"=PRIVATE-SENTINEL"'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('R1,','@PRIVATE-SENTINEL,'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('R1,','R-000-00-00000,'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('2026-01-02','2026-02-30'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('income','guess'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('business','자동분류'),
  q=>q.ledgerCsv+='"unterminated',
  q=>q.ledgerCsv+='\r\n',
  q=>q.ledgerCsv+='\u0000',
  q=>q.ledgerCsv='가'.repeat(170000),
  q=>q.ledgerCsv=taxCsvTemplates().ledger+Array.from({length:1001},(_,i)=>'R'+i+',2026-01-01,income,business,1,').join('\r\n')
 ];
 for(const change of invalid){
  const q=sample();change(q);
  assert.throws(()=>prepare(q),e=>!e.message.includes('PRIVATE-SENTINEL'));
 }
});
test('cross-table and report validation reject incomplete links, over-allocation and unknown scopes',()=>{
 const changes=[
  q=>q.cash.allocationsCsv=q.cash.allocationsCsv.replace('IN-A,','UNKNOWN-TX,'),
  q=>q.cash.allocationsCsv=q.cash.allocationsCsv.replace('IN-A,','in-a,'),
  q=>q.cash.allocationsCsv=q.cash.allocationsCsv.replace('600000','600001'),
  q=>q.cash.allocationsCsv=q.cash.allocationsCsv.replace('R1,','R3,'),
  q=>q.cash.transactionsCsv=q.cash.transactionsCsv.replace('IN-A,','IN-B,'),
  q=>q.cash.transactionsCsv=q.cash.transactionsCsv.replace('CASH-A,','NOT-FOUND,'),
  q=>q.cash.accountsCsv=q.cash.accountsCsv.replace('CASH-B,','cash-a,'),
  q=>q.vat.documentsCsv=q.vat.documentsCsv.replace('R1,supply','R1,'),
  q=>q.vat.documentsCsv=q.vat.documentsCsv.replace('1000,100000','10001,100000'),
  q=>q.vat.documentsCsv=q.vat.documentsCsv.replace('included','guess'),
  q=>q.cash.period.end='2026-12-05',
  q=>q.bindings.push({scope:'unknown-scope',sourceRefs:['DOC1']}),
  q=>q.extra=true
 ];
 for(const change of changes){const q=sample();change(q);assert.throws(()=>prepare(q));}
});
test('digest comparison detects changed rows, source metadata and report version',()=>{
 const q=sample(),p=prepare(q);
 assert.throws(()=>importTaxCsv(q,version,'0'.repeat(64)),/digest mismatch/);
 assert.throws(()=>importTaxCsv(q,version,'bad'),/SHA-256/);
 const a=structuredClone(q);a.sources[0].title+=' 수정';
 assert.throws(()=>importTaxCsv(a,version,p.review.reviewSha256),/digest mismatch/);
 const b=structuredClone(q);b.cash.accountsCsv=b.cash.accountsCsv.replace('700000','700001');
 assert.throws(()=>importTaxCsv(b,version,p.review.reviewSha256),/digest mismatch/);
 assert.throws(()=>importTaxCsv(q,'99.0.0',p.review.reviewSha256),/digest mismatch/);
});
test('root CLI supports templates, review, digest-bound conversion and report input parity',()=>{
 const q=sample(),templates=call(['tax-csv-templates','--lang','en']);
 assert.equal(templates.status,0,templates.stderr);assert.deepEqual(JSON.parse(templates.stdout),taxCsvTemplates('en'));
 const result=call(['review-tax-csv'],q);assert.equal(result.status,0,result.stderr);
 const review=JSON.parse(result.stdout);assert.deepEqual(review,prepare(q).review);
 const imported=call(['import-tax-csv','--expect-sha256',review.reviewSha256],q);
 assert.equal(imported.status,0,imported.stderr);const envelope=JSON.parse(imported.stdout);
 assert.deepEqual(envelope,prepare(q).envelope);
 const report=call(['report','tax-prep-review'],envelope);
 assert.equal(report.status,0,report.stderr);
 assert.equal(JSON.parse(report.stdout).result.cashReview.summary.netMovementWon,800000);
 for(const args of [['import-tax-csv'],['import-tax-csv','--expect-sha256','0'.repeat(64)],['tax-csv-templates','--lang','bad']]){
  const r=call(args,q);assert.equal(r.status,1);assert.equal(r.stdout,'');
 }
 q.ledgerCsv=q.ledgerCsv.replace('R1,','PRIVATE SENTINEL,');
 const bad=call(['review-tax-csv'],q);assert.equal(bad.status,1);assert.equal(bad.stdout,'');assert.ok(!bad.stderr.includes('PRIVATE SENTINEL'));
});
