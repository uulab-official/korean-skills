// SPDX-License-Identifier: Apache-2.0
// Offline review of supplied document amounts, explicit rates and ledger links.
// No inferred tax classification, eligibility, filing amount or external lookup.
import {run as vat} from '../skills/kr-vat-estimate/scripts/run.mjs';

const fail=m=>{throw new Error(m);};
const own=(v,k)=>Object.hasOwn(v,k);
function keys(v,required,optional=[]){
 if(!v||typeof v!=='object'||Array.isArray(v)||!required.every(k=>own(v,k))||
  Object.keys(v).some(k=>!required.includes(k)&&!optional.includes(k)))fail('Invalid VAT review fields');
}
function day(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000'))fail('Invalid VAT review date');
 const d=new Date(v+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)fail('Invalid VAT review date');
 return v;
}
function ref(v){
 if(typeof v!=='string'||!/^[A-Za-z][A-Za-z0-9._-]{0,39}$/.test(v)||/\d{10}/.test(v.replace(/[._-]/g,'')))fail('Use a pseudonymous VAT document reference');
 return v;
}
function evidenceRef(v){
 if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))fail('Invalid VAT review reference');
 return v;
}
function amount(v,max=Number.MAX_SAFE_INTEGER){
 if(!Number.isSafeInteger(v)||v<0||v>max)fail('Invalid VAT review amount or rate');
 return v;
}
function safe(v){
 if(v>BigInt(Number.MAX_SAFE_INTEGER)||v<BigInt(Number.MIN_SAFE_INTEGER))fail('VAT review result exceeds safe integer range');
 return Number(v);
}
function sum(rows,field){
 return rows.length?safe(rows.reduce((n,r)=>n+BigInt(r[field]),0n)):null;
}
function metrics(rows){
 const sales=rows.filter(r=>r.kind==='sale'),purchases=rows.filter(r=>r.kind==='purchase');
 const included=purchases.filter(r=>r.deduction==='included'),excluded=purchases.filter(r=>r.deduction==='excluded');
 const unreviewed=purchases.filter(r=>r.deduction==='unreviewed');
 const compared=rows.filter(r=>r.taxDifferenceWon!==null);
 const links=rows.filter(r=>r.ledger?.differenceWon!==null&&r.ledger?.differenceWon!==undefined);
 const taxTotal=list=>safe(list.reduce((n,r)=>n+BigInt(r.expectedTaxWon),0n));
 const outputTaxWon=rows.length?taxTotal(sales):null,includedInputTaxWon=rows.length?taxTotal(included):null;
 const ledgerMismatches=rows.filter(r=>r.ledger&&['amount-mismatch','date-mismatch','amount-and-date-mismatch'].includes(r.ledger.state)).length;
 return {documentCount:rows.length,saleCount:sales.length,purchaseCount:purchases.length,
  saleSupplyWon:rows.length?(sum(sales,'signedSupplyWon')??0):null,
  purchaseSupplyWon:rows.length?(sum(purchases,'signedSupplyWon')??0):null,
  outputTaxWon,includedInputTaxWon,excludedInputTaxWon:rows.length?taxTotal(excluded):null,
  unreviewedInputTaxWon:rows.length?taxTotal(unreviewed):null,unreviewedPurchases:unreviewed.length,
  netScenarioWon:!rows.length||unreviewed.length?null:safe(BigInt(outputTaxWon)-BigInt(includedInputTaxWon)),
  taxAmountsCompared:compared.length,taxAmountsMissing:rows.length-compared.length,
  taxAmountMismatches:compared.filter(r=>r.taxDifferenceWon!==0).length,
  taxDifferenceWon:sum(compared,'taxDifferenceWon'),
  absoluteTaxDifferenceWon:compared.length?safe(compared.reduce((n,r)=>n+BigInt(Math.abs(r.taxDifferenceWon)),0n)):null,
  ledgerLinksSupplied:rows.filter(r=>r.ledger!==null).length,ledgerAmountsCompared:links.length,
  ledgerMismatches,ledgerLinksNeedingReview:rows.filter(r=>r.ledger&&r.ledger.state!=='matched').length};
}
export function prepareVatDocumentReview(config,ledger,reviewThrough,scope){
 keys(config,['period','rounding','documents']);
 keys(config.period,['start','end']);
 const start=day(config.period.start),end=day(config.period.end),year=String(ledger.taxYear).padStart(4,'0');
 if(start>end||start<year+'-01-01'||end>reviewThrough)fail('VAT review period outside supplied ledger cutoff');
 if(!['floor','ceil','half-up'].includes(config.rounding))fail('Invalid VAT rounding');
 if(!Array.isArray(config.documents)||config.documents.length>1000)fail('Maximum 1000 VAT documents');
 const coverageScope=scope('vat-period',start,end);
 const byRef=new Map(ledger.records.map(r=>[r.ref,r])),seen=new Set(),linked=new Set();
 const documents=config.documents.map(r=>{
  keys(r,['ref','date','kind','effect','supplyWon','rateBps'],['recordedTaxWon','deduction','ledgerLink','evidenceRef']);
  const documentRef=ref(r.ref),date=day(r.date);
  if(seen.has(documentRef.toLowerCase()))fail('Duplicate VAT document reference');
  seen.add(documentRef.toLowerCase());
  if(date<start||date>end||!['sale','purchase'].includes(r.kind)||!['add','subtract'].includes(r.effect))fail('Invalid VAT document date, kind or effect');
  const supplyWon=amount(r.supplyWon),rateBps=amount(r.rateBps,10000);
  if(r.kind==='purchase'?!['included','excluded','unreviewed'].includes(r.deduction):own(r,'deduction'))fail('Explicit purchase deduction classification required; not allowed on sales');
  const deduction=r.kind==='purchase'?r.deduction:null,sign=r.effect==='subtract'?-1n:1n;
  const expected=vat({rounding:config.rounding,sales:[{supply:supplyWon,rateBps}],deductiblePurchases:[]}).outputTax;
  const expectedTaxWon=safe(sign*BigInt(expected));
  const recordedTaxWon=r.recordedTaxWon==null?null:safe(sign*BigInt(amount(r.recordedTaxWon)));
  const signedSupplyWon=safe(sign*BigInt(supplyWon));
  const taxDifferenceWon=recordedTaxWon===null?null:safe(BigInt(recordedTaxWon)-BigInt(expectedTaxWon));
  let link=null;
  if(own(r,'ledgerLink')){
   keys(r.ledgerLink,['recordRef','basis']);
   const recordRef=evidenceRef(r.ledgerLink.recordRef),basis=r.ledgerLink.basis;
   if(!['supply','gross-recorded-tax'].includes(basis)||linked.has(recordRef))fail('Invalid or repeated VAT ledger link');
   linked.add(recordRef);
   const target=byRef.get(recordRef),expectedLedgerWon=basis==='supply'?signedSupplyWon:
    recordedTaxWon===null?null:safe(BigInt(signedSupplyWon)+BigInt(recordedTaxWon));
   let state,differenceWon=null,dateMatches=null;
   if(!target)state='record-not-supplied';
   else if(target.kind!==(r.kind==='sale'?'income':'expense')||target.scope!=='business')state='record-classification-review';
   else if(expectedLedgerWon===null)state='recorded-tax-required';
   else{
    differenceWon=safe(BigInt(target.amountWon)-BigInt(expectedLedgerWon));
    dateMatches=target.date===date;
    state=differenceWon!==0?(dateMatches?'amount-mismatch':'amount-and-date-mismatch'):dateMatches?'matched':'date-mismatch';
   }
   link={recordRef,basis,state,expectedLedgerWon,recordedLedgerWon:target?.amountWon??null,
    recordedLedgerDate:target?.date??null,dateMatches,differenceWon,
    evidenceScope:target?'record:'+target.ref:null};
  }
  const source=own(r,'evidenceRef')?evidenceRef(r.evidenceRef):null;
  return {ref:documentRef,date,kind:r.kind,effect:r.effect,signedSupplyWon,rateBps,deduction,expectedTaxWon,recordedTaxWon,
   taxDifferenceWon,taxState:recordedTaxWon===null?'amount-not-supplied':taxDifferenceWon===0?'amount-matched':'amount-mismatch',
   ledger:link,evidenceRef:source,evidenceScope:scope('vat:document:'+documentRef,date,date,source?[source]:[])};
 }).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:a.ref<b.ref?-1:a.ref>b.ref?1:0);
 const monthly=[];
 for(let m=Number(start.slice(5,7));m<=Number(end.slice(5,7));m++){
  const month=year+'-'+String(m).padStart(2,'0'),rows=documents.filter(r=>r.date.startsWith(month+'-'));
  monthly.push({month,recordState:rows.length?'documents-supplied':'no-documents-supplied',...metrics(rows)});
 }
 return {schemaVersion:1,period:{start,end},rounding:config.rounding,coverageScope,summary:metrics(documents),documents,monthly,
  sourceCoverageVerified:false,taxClassificationVerified:false,deductibilityVerified:false,taxReturnAmountDetermined:false,filingPerformed:false,
  limitation:'Arithmetic from supplied document lines, explicit rates, directions and purchase classifications only. Empty periods do not establish zero activity. No verified deduction, tax liability, refund, source authenticity or filing.'};
}
export function finalizeVatDocumentReview(review,evidence){
 const states=new Map(evidence.map(e=>[e.scope,e.state])),state=k=>states.get(k)??'missing-evidence';
 review.coverageState=state(review.coverageScope);
 for(const r of review.documents){
  r.evidenceState=state(r.evidenceScope);
  if(r.ledger)r.ledger.evidenceState=r.ledger.evidenceScope?state(r.ledger.evidenceScope):null;
  const flags=[];
  if(r.taxState!=='amount-matched')flags.push(r.taxState);
  if(r.deduction==='unreviewed')flags.push('purchase-classification-review');
  if(r.ledger?.state!=='matched'&&r.ledger)flags.push('ledger-'+r.ledger.state);
  if(r.evidenceState!=='user-evidence-recorded')flags.push('document-evidence-review');
  if(r.ledger?.evidenceScope&&r.ledger.evidenceState!=='user-evidence-recorded')flags.push('ledger-evidence-review');
  r.reviewFlags=flags;
 }
 review.documentsNeedingReview=review.documents.filter(r=>r.reviewFlags.length).length;
}
export function vatDocumentTables(v){
 const s=v.summary;
 return [
  {title:'부가세 자료 산술 및 대사 요약',rows:[['항목','입력 기준 값'],
   ['검토 기간',v.period.start+' ~ '+v.period.end],['제공 자료 수',s.documentCount],['매출 공급가액(원)',s.saleSupplyWon],
   ['매입 공급가액(원)',s.purchaseSupplyWon],['매출 산술 세액(원)',s.outputTaxWon],['사용자 포함 분류 매입세액(원)',s.includedInputTaxWon],
   ['사용자 제외 분류 매입세액(원)',s.excludedInputTaxWon],['공제 분류 미확인 세액(원)',s.unreviewedInputTaxWon],['명시 분류 기준 차액(원)',s.netScenarioWon],
   ['세액 불일치',s.taxAmountMismatches],['세액 미입력',s.taxAmountsMissing],['장부 대사 불일치',s.ledgerMismatches],
   ['검토 필요 자료',v.documentsNeedingReview],['기간 증빙',v.coverageState],['한계','제공 자료 기준 · 실제 납부/환급 세액 아님']]},
  {title:'월별 매입·매출 자료',file:'vat-monthly.csv',rows:[['월','자료 상태','건수','매출 공급가액(원)','매입 공급가액(원)','매출 산술 세액(원)','포함 분류 매입세액(원)','제외 분류 매입세액(원)','미확인 분류 매입세액(원)','산술 차액(원)','세액 불일치','장부 불일치'],
   ...v.monthly.map(m=>[m.month,m.recordState,m.documentCount,m.saleSupplyWon,m.purchaseSupplyWon,m.outputTaxWon,m.includedInputTaxWon,m.excludedInputTaxWon,m.unreviewedInputTaxWon,m.netScenarioWon,m.taxAmountMismatches,m.ledgerMismatches])]},
  {title:'자료별 세액 및 장부 대사',file:'vat-documents.csv',rows:[['자료 참조','일자','구분','효과','공급가액(원)','세율(bps)','매입 분류','산술 세액(원)','기록 세액(원)','차이(원)','세액 상태','장부 참조','대사 기준','기록 장부 금액(원)','장부 기대 금액(원)','장부 차이(원)','장부 상태','자료 증빙','장부 증빙','검토 신호'],
   ...v.documents.map(r=>[r.ref,r.date,r.kind,r.effect,r.signedSupplyWon,r.rateBps,r.deduction,r.expectedTaxWon,r.recordedTaxWon,r.taxDifferenceWon,r.taxState,
    r.ledger?.recordRef??null,r.ledger?.basis??null,r.ledger?.recordedLedgerWon??null,r.ledger?.expectedLedgerWon??null,r.ledger?.differenceWon??null,r.ledger?.state??'link-not-supplied',r.evidenceState,r.ledger?.evidenceState??null,r.reviewFlags.join('; ')])]}
 ];
}
