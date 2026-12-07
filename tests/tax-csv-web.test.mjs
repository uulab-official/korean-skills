import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import vm from 'node:vm';
import {createSite} from '../scripts/build-site.mjs';
import {prepareTaxCsv,taxCsvTemplates} from '../scripts/tax-csv-import.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const {files}=createSite(),version=read('catalog.json').version;
const plain=x=>JSON.parse(JSON.stringify(x));
function browser(){
 const ctx=vm.createContext({TextEncoder,URL,crypto:webcrypto});
 vm.runInContext(files.get('tax-csv-engine.js'),ctx,{timeout:3000});
 return ctx.KoreanSkillsTaxCsv;
}
test('browser CSV converter matches CLI review, digests, preview and envelope exactly',async()=>{
 const web=browser(),sample=read('examples/import/tax-csv.json');
 assert.equal(web.version,version);assert.deepEqual(plain(web.example()),sample);
 for(const lang of ['ko','en'])assert.deepEqual(plain(web.templates(lang)),taxCsvTemplates(lang));
 const en=structuredClone(sample);en.ledgerCsv='\uFEFF'+taxCsvTemplates('en').ledger+sample.ledgerCsv.split('\r\n').slice(1).join('\r\n');
 const minimal={reportDate:sample.reportDate,taxYear:sample.taxYear,ledgerCsv:taxCsvTemplates().ledger};
 for(const input of [sample,en,minimal]){
  const actual=plain(await web.prepare(input)),expected=prepareTaxCsv(input,version);
  assert.deepEqual(actual,expected);
  assert.equal(actual.review.networkCalled,false);assert.equal(actual.review.filesWritten,false);
  assert.equal(actual.review.sourceAuthenticityVerified,false);
 }
});
test('browser tax report validation rejects the same invalid records and links as CLI',async()=>{
 const web=browser(),sample=read('examples/import/tax-csv.json');
 for(const change of [
  q=>q.ledgerCsv=q.ledgerCsv.replace('1000000','0'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('R1,','@PRIVATE-SENTINEL,'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('일자','거래참조'),
  q=>q.ledgerCsv=q.ledgerCsv.replace('1000000','"=PRIVATE-SENTINEL"'),
  q=>q.vat.documentsCsv=q.vat.documentsCsv.replace('included','unknown'),
  q=>q.cash.allocationsCsv=q.cash.allocationsCsv.replace('600000','600001'),
  q=>q.bindings.push({scope:'unknown-scope',sourceRefs:['DOC1']}),
  q=>q.cash.period.end='2026-12-05'
 ]){
  const q=structuredClone(sample);change(q);
  assert.throws(()=>prepareTaxCsv(q,version));
  await assert.rejects(web.prepare(q),e=>!String(e.message).includes('PRIVATE-SENTINEL'));
 }
});
test('static studio is local-only, has five CSV inputs and no execution API',()=>{
 const web=browser(),html=files.get('workflow.html'),script=files.get('tax-csv-ui.js');
 assert.ok(html.includes('id="tax-csv"'));assert.ok(html.includes('tax-csv-engine.js'));
 assert.ok(files.get('index.html').includes('href="workflow.html#tax-csv"'));
 for(const name of ['ledger','vat','accounts','transactions','allocations'])assert.ok(html.includes('id="tc-'+name+'-file"'));
 assert.deepEqual(Object.keys(web).sort(),['example','prepare','templates','version']);
 assert.ok(html.includes("connect-src 'none'"));
 assert.doesNotMatch(script,/\b(?:innerHTML|outerHTML|insertAdjacentHTML|fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB)\b/);
});
