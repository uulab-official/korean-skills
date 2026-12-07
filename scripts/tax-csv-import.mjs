// SPDX-License-Identifier: Apache-2.0
// Strict, offline CSV-to-report preparation. No automatic matching or tax
// classification. The existing report engine remains the validation authority.
import {createHash} from 'node:crypto';
import {run as parseCsv} from '../skills/kr-korean-csv/scripts/run.mjs';
import {buildReport} from './reports.mjs';
import {safeJsonTree} from './json-boundary.mjs';

const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const own=(o,k)=>Object.hasOwn(o,k);
const HASH=/^[0-9a-f]{64}$/;
const fail=m=>{throw Error(m);};
function exact(o,required,optional=[]){
 if(!o||typeof o!=='object'||Array.isArray(o)||!required.every(k=>own(o,k))||
  Object.keys(o).some(k=>!required.includes(k)&&!optional.includes(k)))fail('Invalid import fields');
}
function label(v){
 if(typeof v!=='string'||!/^[A-Za-z][A-Za-z0-9._-]{0,39}$/.test(v)||/\d{10}/.test(v.replace(/[._-]/g,'')))fail('Use pseudonymous references');
 return v;
}
function number(v,signed=false){
 // Accept canonical integer decimal strings, including negative adjustments.
 // No separators, whitespace, scientific notation, formulas or implicit zero.
 if(typeof v!=='string'||!(signed?/^(?:0|-?[1-9]\d{0,15})$/:/^(?:0|[1-9]\d{0,15})$/).test(v))fail('Invalid whole-won integer');
 const n=Number(v);if(!Number.isSafeInteger(n))fail('Amount outside safe integer range');
 return n;
}
function choice(v,values){if(!values.includes(v))fail('Invalid explicit classification');return v;}
function day(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000'))fail('Invalid date');
 const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)fail('Invalid date');
 return v;
}
const optional=(o,k,v,convert)=>{if(v!=='')o[k]=convert(v);};
const tables={
 ledger:{english:['ref','date','kind','scope','amountWon','evidenceRef'],korean:['거래참조','일자','구분','분류','금액','증빙참조'],max:1000,
  row:([ref,date,kind,scope,won,evidence])=>{
   const r={ref:label(ref),date:day(date),kind:choice(kind,['income','expense']),scope:choice(scope,['business','non-business','unclassified']),amountWon:number(won,true)};
   if(r.amountWon===0)fail('Zero amount ledger record');
   optional(r,'evidenceRef',evidence,label);return r;
  }},
 vat:{english:['ref','date','kind','effect','supplyWon','rateBps','recordedTaxWon','deduction','ledgerRef','ledgerBasis','evidenceRef'],
  korean:['자료참조','일자','구분','증감','공급가액','세율bps','기록세액','공제분류','장부참조','장부기준','증빙참조'],max:1000,
  row:([ref,date,kind,effect,supply,rate,tax,deduction,ledger,basis,evidence])=>{
   const r={ref:label(ref),date:day(date),kind:choice(kind,['sale','purchase']),effect:choice(effect,['add','subtract']),supplyWon:number(supply),rateBps:number(rate)};
   if(r.rateBps>10000)fail('Invalid explicit rate');
   optional(r,'recordedTaxWon',tax,number);
   if(r.kind==='purchase')r.deduction=choice(deduction,['included','excluded','unreviewed']);
   else if(deduction!=='')fail('Purchase classification on sale');
   if((ledger==='')!==(basis===''))fail('Incomplete VAT ledger link');
   if(ledger!=='')r.ledgerLink={recordRef:label(ledger),basis:choice(basis,['supply','gross-recorded-tax'])};
   optional(r,'evidenceRef',evidence,label);return r;
  }},
 accounts:{english:['ref','openingBalanceWon','closingBalanceWon','evidenceRef'],korean:['계좌참조','시작잔액','종료잔액','증빙참조'],max:30,
  row:([ref,opening,closing,evidence])=>{
   const r={ref:label(ref)};
   optional(r,'openingBalanceWon',opening,v=>number(v,true));
   optional(r,'closingBalanceWon',closing,v=>number(v,true));
   optional(r,'evidenceRef',evidence,label);return r;
  }},
 transactions:{english:['ref','accountRef','date','direction','amountWon','classification','transferRef','evidenceRef'],
  korean:['입출금참조','계좌참조','일자','방향','금액','분류','이체참조','증빙참조'],max:1000,
  row:([ref,account,date,direction,won,classification,transfer,evidence])=>{
   const r={ref:label(ref),accountRef:label(account),date:day(date),direction:choice(direction,['in','out']),amountWon:number(won),
    classification:choice(classification,['ledger','internal-transfer','unallocated'])};
   optional(r,'transferRef',transfer,label);optional(r,'evidenceRef',evidence,label);return r;
  }},
 allocations:{english:['transactionRef','recordRef','amountWon'],korean:['입출금참조','장부참조','배분액'],max:4000,
  row:([tx,record,won])=>({transactionRef:label(tx),recordRef:label(record),amountWon:number(won)})}
};
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
export function taxCsvTemplates(language='ko'){
 if(!['ko','en'].includes(language))fail('Choose ko or en');
 return Object.fromEntries(Object.entries(tables).map(([name,t])=>[name,t[language==='ko'?'korean':'english'].join(',')+'\r\n']));
}
function readTable(name,text,metadata){
 const t=tables[name];
 if(typeof text!=='string'||Buffer.byteLength(text,'utf8')>500000)fail('CSV byte limit exceeded');
 let parsed;try{parsed=parseCsv({text});}catch{fail('Invalid CSV syntax in '+name);}
 if(!same(parsed.headers,t.english)&&!same(parsed.headers,t.korean))fail('Unexpected CSV headers in '+name);
 if(parsed.rows.length>t.max)fail('CSV row limit exceeded in '+name);
 const rows=parsed.rows.map((row,i)=>{
  try{return t.row(row);}catch{fail('Invalid '+name+' CSV record '+(i+2));}
 });
 metadata.push({table:name,records:rows.length,sourceSha256:sha(text),headerLanguage:same(parsed.headers,t.korean)?'ko':'en'});
 return rows;
}
export function prepareTaxCsv(input,version){
 if(!safeJsonTree(input)||Buffer.byteLength(JSON.stringify(input)??'','utf8')>1000000)fail('Invalid bounded import input');
 exact(input,['reportDate','taxYear','ledgerCsv'],['vat','cash','sources','bindings']);
 const metadata=[],records=readTable('ledger',input.ledgerCsv,metadata);
 const envelope={reportDate:day(input.reportDate),input:{taxYear:input.taxYear,records},sources:input.sources??[],bindings:input.bindings??[]};
 if(own(input,'vat')){
  exact(input.vat,['period','rounding','documentsCsv']);
  envelope.input.vatReview={period:input.vat.period,rounding:input.vat.rounding,documents:readTable('vat',input.vat.documentsCsv,metadata)};
 }
 if(own(input,'cash')){
  exact(input.cash,['period','accountsCsv','transactionsCsv','allocationsCsv']);
  const accounts=readTable('accounts',input.cash.accountsCsv,metadata),transactions=readTable('transactions',input.cash.transactionsCsv,metadata),
   allocations=readTable('allocations',input.cash.allocationsCsv,metadata);
  const map=new Map();
  for(const t of transactions){
   if(map.has(t.ref.toLowerCase()))fail('Duplicate transaction reference');
   map.set(t.ref.toLowerCase(),t);
   if(t.classification==='ledger')t.allocations=[];
  }
  for(const a of allocations){
   const t=map.get(a.transactionRef.toLowerCase());
   if(!t||t.ref!==a.transactionRef||t.classification!=='ledger')fail('Allocation must reference a declared ledger transaction');
   t.allocations.push({recordRef:a.recordRef,amountWon:a.amountWon});
  }
  envelope.input.cashReview={period:input.cash.period,accounts,transactions};
 }
 if(!safeJsonTree(envelope)||Buffer.byteLength(JSON.stringify(envelope),'utf8')>1000000)fail('Converted report input exceeds limit');
 // Validate every report constraint including periods, allocation totals,
 // source bindings and evidence scopes before allowing conversion.
 let report;try{report=buildReport('tax-prep-review',envelope,version).report;}
 catch{fail('Converted input failed report validation; check periods, references, classifications, amounts and evidence');}
 const inputSha256=sha(JSON.stringify(envelope));
 const reviewSha256=sha(JSON.stringify({domain:'korean-skills-tax-csv-v1',version,metadata,inputSha256}));
 const review={schemaVersion:1,state:'review-ready',version,tables:metadata,inputSha256,reviewSha256,
  ledgerRecords:records.length,vatDocuments:report.result.vatReview?.summary.documentCount??null,
  cashTransactions:report.result.cashReview?.summary.transactionCount??null,
  reviewNeededScopes:report.summary.reviewNeededScopes,networkCalled:false,filesWritten:false,
  sourceAuthenticityVerified:false,taxReturnAmountDetermined:false,
  limitation:'CSV conversion and validation of supplied records only. No source authenticity, tax classification, completeness, payment or filing certification.'};
 const preview={businessRecordedNetWon:report.result.businessRecordedNetWon,
  vat:report.result.vatReview?.summary??null,cash:report.result.cashReview?.summary??null};
 return {review,envelope,preview};
}
export function importTaxCsv(input,version,expectedSha256){
 if(typeof expectedSha256!=='string'||!HASH.test(expectedSha256))fail('A reviewed lowercase SHA-256 is required');
 const {review,envelope}=prepareTaxCsv(input,version);
 if(review.reviewSha256!==expectedSha256)fail('CSV import review digest mismatch');
 return envelope;
}
