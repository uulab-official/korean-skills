// SPDX-License-Identifier: Apache-2.0
// Offline review of supplied payroll records; no rate inference or payment.
import {run as payroll} from '../skills/kr-payroll-statement/scripts/run.mjs';
const fail=m=>{throw new Error(m);};
function keys(v,required,optional=[]){
 if(!v||typeof v!=='object'||Array.isArray(v)||!required.every(k=>Object.hasOwn(v,k))||
  Object.keys(v).some(k=>!required.includes(k)&&!optional.includes(k)))fail('Invalid payroll input fields');
}
function day(v){
 if(typeof v!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000'))fail('Invalid payroll date');
 const t=new Date(v+'T00:00:00Z');
 if(!Number.isFinite(+t)||t.toISOString().slice(0,10)!==v)fail('Invalid payroll date');
 return v;
}
function ref(v){
 if(typeof v!=='string'||! /^[A-Za-z][A-Za-z0-9._-]{0,39}$/.test(v)||/\d{10}/.test(v.replace(/[._-]/g,'')))
  fail('Use a pseudonymous payroll reference');
 return v;
}
function evidenceRef(v){
 if(typeof v!=='string'||! /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))fail('Invalid payroll evidence reference');
 return v;
}
function amount(v){
 if(!Number.isSafeInteger(v)||v<0)fail('Invalid payroll amount');
 return v;
}
function safe(v){
 if(v>BigInt(Number.MAX_SAFE_INTEGER)||v<BigInt(Number.MIN_SAFE_INTEGER))fail('Payroll total exceeds safe integer range');
 return Number(v);
}
export function preparePayrollReview(input,reportDate,scope){
 if(!Object.hasOwn(input,'payrollPeriod')){
  if(input.employees.some(e=>Object.hasOwn(e,'payroll')))fail('Specify payrollPeriod for payroll records');
  return null;
 }
 keys(input.payrollPeriod,['start','end']);
 const start=day(input.payrollPeriod.start),end=day(input.payrollPeriod.end);
 const days=(Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000+1;
 if(days<1||days>366||end>reportDate)fail('Invalid payroll period');
 const coverageScope=scope('payroll-period',start,end);
 let lineCount=0;
 const employees=[...input.employees].sort((a,b)=>a.employeeRef<b.employeeRef?-1:a.employeeRef>b.employeeRef?1:0);
 const rows=employees.map(e=>{
  const prefix='employee:'+e.employeeRef+':payroll';
  const recordScope=scope(prefix,start,end);
  if(!Object.hasOwn(e,'payroll')||e.payroll===null)return {employeeRef:e.employeeRef,recordScope,payroll:null};
  const record=e.payroll;keys(record,['earnings','deductions'],['payment']);
  const seen=new Set();
  function lines(list,kind,min){
   if(!Array.isArray(list)||list.length<min||list.length>100)fail('Invalid payroll lines');
   lineCount+=list.length;if(lineCount>1000)fail('Maximum 1000 payroll lines across report');
   return list.map(row=>{
    keys(row,['ref','amountWon'],['evidenceRef']);
    const itemRef=ref(row.ref);
    if(seen.has(itemRef.toLowerCase()))fail('Duplicate payroll line reference');seen.add(itemRef.toLowerCase());
    const amountWon=amount(row.amountWon),source=Object.hasOwn(row,'evidenceRef')?evidenceRef(row.evidenceRef):null;
    return {ref:itemRef,kind,amountWon,evidenceRef:source,evidenceScope:scope(prefix+':line:'+itemRef,start,end,source?[source]:[])};
   });
  }
  const earnings=lines(record.earnings,'earning',1),deductions=lines(record.deductions,'deduction',0);
  const calculated=payroll({earnings:earnings.map(x=>x.amountWon),deductions:deductions.map(x=>x.amountWon)});
  let payment=null;
  if(Object.hasOwn(record,'payment')&&record.payment!==null){
   keys(record.payment,['paidOn','amountWon'],['evidenceRef']);
   const paidOn=day(record.payment.paidOn);
   if(paidOn<start||paidOn>reportDate)fail('Payment date outside review window');
   const amountWon=amount(record.payment.amountWon),source=Object.hasOwn(record.payment,'evidenceRef')?evidenceRef(record.payment.evidenceRef):null;
   payment={paidOn,amountWon,evidenceRef:source,evidenceScope:scope(prefix+':payment',paidOn,paidOn,source?[source]:[])};
  }
  const differenceWon=payment===null?null:safe(BigInt(payment.amountWon)-BigInt(calculated.net));
  return {employeeRef:e.employeeRef,recordScope,payroll:{
   grossWon:calculated.gross,deductionsWon:calculated.deductions,netWon:calculated.net,
   earnings,deductions,payment,differenceWon,
   paymentState:payment===null?'payment-not-supplied':differenceWon===0?'amount-matched':'amount-mismatch'
  }};
 });
 const supplied=rows.filter(r=>r.payroll!==null),paid=supplied.filter(r=>r.payroll.payment!==null);
 const sum=(list,get)=>safe(list.reduce((n,row)=>n+BigInt(get(row)),0n));
 const summary={employees:rows.length,payrollRecordsSupplied:supplied.length,missingPayrollRecords:rows.length-supplied.length,
  paymentRecordsSupplied:paid.length,paymentRecordsMissing:supplied.length-paid.length,
  amountMatched:paid.filter(r=>r.payroll.differenceWon===0).length,amountMismatch:paid.filter(r=>r.payroll.differenceWon!==0).length,
  grossWon:supplied.length?sum(supplied,r=>r.payroll.grossWon):null,
  deductionsWon:supplied.length?sum(supplied,r=>r.payroll.deductionsWon):null,
  netWon:supplied.length?sum(supplied,r=>r.payroll.netWon):null,
  comparedNetWon:paid.length?sum(paid,r=>r.payroll.netWon):null,
  reportedPaidWon:paid.length?sum(paid,r=>r.payroll.payment.amountWon):null,
  differenceWon:paid.length?sum(paid,r=>r.payroll.differenceWon):null,lineCount};
 return {schemaVersion:1,period:{start,end,days},coverageScope,summary,rows,
  workforceCoverageVerified:false,paymentVerified:false,statutoryDeductionsVerified:false,legalPayslipComplianceVerified:false,
  limitation:'Totals describe only supplied payroll records. Reported payment amounts and dates are not authenticated; no tax, insurance, statutory entitlement, wage statement issuance or payment approval.'};
}
export function finalizePayrollReview(review,evidence){
 const states=new Map(evidence.map(e=>[e.scope,e.state])),state=k=>states.get(k)??'missing-evidence';
 review.coverageState=state(review.coverageScope);
 for(const row of review.rows){
  const p=row.payroll,recordEvidenceState=state(row.recordScope);
  if(!p){row.review={recordEvidenceState,status:'missing-input',lineScopesNeedingReview:null,paymentEvidenceState:null};continue;}
  for(const line of [...p.earnings,...p.deductions])line.evidenceState=state(line.evidenceScope);
  if(p.payment)p.payment.evidenceState=state(p.payment.evidenceScope);
  const missing=[...p.earnings,...p.deductions].filter(x=>x.evidenceState!=='user-evidence-recorded').length;
  const status=p.paymentState==='amount-mismatch'?'amount-mismatch':
   p.paymentState==='payment-not-supplied'?'payment-review-needed':
   review.coverageState!=='user-evidence-recorded'||recordEvidenceState!=='user-evidence-recorded'||missing||
   p.payment.evidenceState!=='user-evidence-recorded'?'evidence-review-needed':'user-evidence-recorded';
  row.review={recordEvidenceState,status,lineScopesNeedingReview:missing,paymentEvidenceState:p.payment?.evidenceState??null};
 }
}
export function payrollTables(p){
 const s=p.summary;
 return [
  {title:'급여 기간 및 제공 자료 합계',rows:[['항목','기록 기준 값'],
   ['급여 기간',p.period.start+' ~ '+p.period.end],['입력 직원 수',s.employees],['급여 자료 있음',s.payrollRecordsSupplied],
   ['급여 자료 없음',s.missingPayrollRecords],['입력 총지급액(원)',s.grossWon],['입력 공제 합계(원)',s.deductionsWon],
   ['계산 차인지급액(원)',s.netWon],['대사 가능한 차인지급액(원)',s.comparedNetWon],['기록된 지급액(원)',s.reportedPaidWon],
   ['지급액 차이(원)',s.differenceWon],['금액 불일치 건수',s.amountMismatch],['지급 자료 누락 건수',s.paymentRecordsMissing],
   ['기간 증빙',p.coverageState],['한계','제공 자료 합계 · 전체 인원 및 실제 지급 미검증']]},
  {title:'직원별 급여 및 지급 대사',file:'payroll-summary.csv',rows:[['직원 참조','총지급액(원)','공제액(원)','차인지급액(원)','기록 지급일','기록 지급액(원)','차이(기록-계산)','지급 상태','증빙 검토 상태','지급 증빙 참조','지급 증빙 상태'],
   ...p.rows.map(r=>[r.employeeRef,r.payroll?.grossWon??null,r.payroll?.deductionsWon??null,r.payroll?.netWon??null,
    r.payroll?.payment?.paidOn??null,r.payroll?.payment?.amountWon??null,r.payroll?.differenceWon??null,r.payroll?.paymentState??'missing-input',
    r.review.status,r.payroll?.payment?.evidenceRef??null,r.review.paymentEvidenceState])]},
  {title:'지급 및 공제 항목별 근거',file:'payroll-lines.csv',rows:[['직원 참조','항목 참조','유형','금액(원)','증빙 참조','증빙 상태'],
   ...p.rows.flatMap(r=>r.payroll?[...r.payroll.earnings,...r.payroll.deductions].map(x=>[r.employeeRef,x.ref,x.kind,x.amountWon,x.evidenceRef,x.evidenceState]):[])]}
 ];
}
