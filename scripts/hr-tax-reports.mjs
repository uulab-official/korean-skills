// SPDX-License-Identifier: Apache-2.0
// Pure report composition for user-supplied, pseudonymous HR and tax records.
import {run as leave} from '../skills/kr-annual-leave/scripts/run.mjs';
import {run as severance} from '../skills/kr-severance-estimate/scripts/run.mjs';
import {run as tax} from '../skills/kr-income-tax-prep/scripts/run.mjs';
import {skillSchemas,matches} from './mcp-schemas.mjs';
import {preparePayrollReview,finalizePayrollReview,payrollTables} from './payroll-review.mjs';
import {prepareAttendanceReview,finalizeAttendanceReview,attendanceTables} from './attendance-review.mjs';
import {prepareVatDocumentReview,finalizeVatDocumentReview,vatDocumentTables} from './vat-document-review.mjs';
import {prepareCashLedgerReview,finalizeCashLedgerReview,cashLedgerTables} from './cash-ledger-review.mjs';

const fail=m=>{throw new Error(m);};
function exact(v,keys,label){
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))fail('Invalid fields: '+label);
 return v;
}
function day(v,label){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000'))fail('Invalid date: '+label);
 const d=new Date(v+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)fail('Invalid date: '+label);
 return v;
}
function period(v,asOf){
 exact(v,['start','end'],'wage basis period');
 const start=day(v.start,'start'),end=day(v.end,'end');
 if(start>end||end>asOf)fail('Invalid wage basis period');
 return {start,end,days:(Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000+1};
}
function safe(v){
 if(v>BigInt(Number.MAX_SAFE_INTEGER)||v<BigInt(Number.MIN_SAFE_INTEGER))fail('Report amount exceeds safe integer range');
 return Number(v);
}
function employeeId(v){
 if(typeof v!=='string'||! /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(v))fail('Use a pseudonymous employee reference of 1–40 ASCII characters');
 return v;
}
export function prepareHrTaxReport(type,input,reportDate){
 const scopes=[];
 const scope=(name,start,end,refs=[])=>{scopes.push({scope:name,start,end,refs});return name;};
 if(type==='hr-review'){
  exact(input,['employees','payrollPeriod'],'HR input');
  if(!Array.isArray(input.employees)||!input.employees.length||input.employees.length>100)fail('Provide 1–100 pseudonymous employees');
  let eventCount=0;const seen=new Set();
  const employees=input.employees.map(row=>{
   exact(row,['employeeRef','leave','severance','wageBasisPeriod','payroll','attendance'],'employee');
   const employeeRef=employeeId(row.employeeRef);
   if(seen.has(employeeRef))fail('Duplicate employee reference');seen.add(employeeRef);
   const prefix='employee:'+employeeRef+':';
   let ledger=null,events=null,estimate=null,wageBasisPeriod=null;
   const coverage={leave:scope(prefix+'leave',reportDate,reportDate),severance:null};
   if(row.leave!=null){
    if(!matches(skillSchemas['kr-annual-leave'],row.leave)||row.leave.asOf!==reportDate)fail('Invalid employee leave input or asOf mismatch');
    eventCount+=row.leave.events.length;if(eventCount>1000)fail('Maximum 1000 leave events across the report');
    ledger=leave(row.leave);
    events=row.leave.events.map(e=>({...e,evidenceScope:scope(prefix+'leave:event:'+e.ref,e.date,e.date,[e.evidenceRef])}));
   }
   if(row.severance!=null){
    if(!matches(skillSchemas['kr-severance-estimate'],row.severance)||row.severance.asOf!==reportDate)fail('Invalid employee severance input or asOf mismatch');
    wageBasisPeriod=period(row.wageBasisPeriod,reportDate);
    if(row.severance.wageBasisDays>wageBasisPeriod.days)fail('Wage basis days exceed supplied period');
    estimate=severance(row.severance);
    coverage.severance=scope(prefix+'severance',wageBasisPeriod.start,wageBasisPeriod.end,[estimate.basisRef]);
   }else{
    if(row.wageBasisPeriod!=null)fail('Unexpected wage basis period without severance input');
    coverage.severance=scope(prefix+'severance',reportDate,reportDate);
   }
   return {employeeRef,leave:ledger,leaveEvents:events,severance:estimate,wageBasisPeriod,coverage};
  }).sort((a,b)=>a.employeeRef<b.employeeRef?-1:a.employeeRef>b.employeeRef?1:0);
  const payrollReview=preparePayrollReview(input,reportDate,scope);
  const attendanceReview=prepareAttendanceReview(input,payrollReview,scope);
  return {scopes,result:{schemaVersion:1,workflow:'hr-review',asOf:reportDate,employees,...(payrollReview?{payrollReview}:{}),...(attendanceReview?{attendanceReview}:{}),summary:{employees:employees.length,leaveRecordsSupplied:employees.filter(e=>e.leave!==null).length,severanceInputsSupplied:employees.filter(e=>e.severance!==null).length,estimateScenarios:employees.filter(e=>e.severance?.estimateBeforeTaxWon!=null).length,leaveEvents:eventCount},reviewRequired:true,statutoryEntitlementDetermined:false,actualPaymentDetermined:false,networkCalled:false}};
 }
 if(type==='tax-prep-review'){
  exact(input,['taxYear','records','vatReview','cashReview'],'tax preparation input');
  const {vatReview:vatInput,cashReview:cashInput,...ledgerInput}=input;
  if(!matches(skillSchemas['kr-income-tax-prep'],ledgerInput))fail('Invalid tax preparation input');
  const ledger=tax(ledgerInput),year=String(ledger.taxYear).padStart(4,'0'),start=year+'-01-01',end=year+'-12-31';
  if(reportDate<start)fail('Tax year starts after report date');
  const reviewThrough=reportDate<end?reportDate:end;
  if(ledger.records.some(r=>r.date>reviewThrough))fail('Tax record after report cutoff');
  scope('tax-year-coverage',start,reviewThrough);
  const monthly=[];
  const monthCount=Number(reviewThrough.slice(5,7));
  for(let month=1;month<=monthCount;month++){
   const key=year+'-'+String(month).padStart(2,'0'),rows=ledger.records.filter(r=>r.date.startsWith(key+'-'));
   const sums={income:{business:0n,'non-business':0n,unclassified:0n},expense:{business:0n,'non-business':0n,unclassified:0n}};
   for(const r of rows)sums[r.kind][r.scope]+=BigInt(r.amountWon);
   const totals=Object.fromEntries(Object.entries(sums).map(([kind,values])=>[kind,Object.fromEntries(Object.entries(values).map(([k,v])=>[k,safe(v)]))]));
   monthly.push({month:key,recordCount:rows.length,totals,businessRecordedNetWon:safe(sums.income.business-sums.expense.business),recordStatus:rows.length?'records-supplied':'no-records-supplied'});
  }
  const shared=new Set(ledger.repeatedEvidence.flatMap(e=>e.recordRefs));
  const records=ledger.records.map(r=>({...r,reviewFlags:[...r.reviewFlags,...(shared.has(r.ref)?['shared-evidence-review']:[])],evidenceScope:scope('record:'+r.ref,r.date,r.date,r.evidenceRef?[r.evidenceRef]:[])}));
  const vatReview=Object.hasOwn(input,'vatReview')?prepareVatDocumentReview(vatInput,ledger,reviewThrough,scope):null;
  const cashReview=Object.hasOwn(input,'cashReview')?prepareCashLedgerReview(cashInput,ledger,reviewThrough,scope):null;
  return {scopes,result:{schemaVersion:1,workflow:'tax-prep-review',reportDate,period:{start,reviewThrough,calendarYearEnd:end,isYearToDate:reviewThrough<end},...ledger,records,monthly,...(vatReview?{vatReview}:{}),...(cashReview?{cashReview}:{}),reviewRequired:true,recordsCompletenessVerified:false,networkCalled:false}};
 }
 fail('Unknown HR/tax report type');
}
function evidenceMap(evidence){return new Map(evidence.map(e=>[e.scope,e.state]));}
export function finalizeHrTaxReport(result,evidence){
 const states=evidenceMap(evidence),state=k=>states.get(k)??'missing-evidence';
 if(result.workflow==='hr-review'){
  for(const e of result.employees){
   const eventStates=(e.leaveEvents??[]).map(row=>({...row,evidenceState:state(row.evidenceScope)}));
   e.leaveEvents=e.leaveEvents===null?null:eventStates;
   const leaveStatus=e.leave===null?'missing-input':state(e.coverage.leave)==='user-evidence-recorded'&&eventStates.every(r=>r.evidenceState==='user-evidence-recorded')?'user-evidence-recorded':'review-needed';
   const severanceStatus=e.severance===null?'missing-input':e.severance.eligibility!=='user-confirmed'?'eligibility-review-needed':state(e.coverage.severance);
   e.review={leaveStatus,severanceStatus,leaveScopeState:state(e.coverage.leave),severanceScopeState:state(e.coverage.severance),leaveEventScopesNeedingReview:eventStates.filter(r=>r.evidenceState!=='user-evidence-recorded').length};
  }
  if(result.payrollReview)finalizePayrollReview(result.payrollReview,evidence);
  if(result.attendanceReview)finalizeAttendanceReview(result.attendanceReview,evidence);
  return;
 }
 for(const r of result.records){
  r.evidenceState=state(r.evidenceScope);
  if(r.evidenceState!=='user-evidence-recorded')r.reviewFlags.push('source-coverage-review');
 }
 result.coverageState=state('tax-year-coverage');
 result.recordsNeedingReview=result.records.filter(r=>r.reviewFlags.length>0).length;
 if(result.vatReview)finalizeVatDocumentReview(result.vatReview,evidence);
 if(result.cashReview)finalizeCashLedgerReview(result.cashReview,evidence);
}
function section(title,file,headers,rows){return {title,file,rows:[headers,...rows]};}
export function hrTaxTables(r){
 const v=r.result;
 if(r.type==='hr-review'){
  const employees=v.employees;
  return [
   section('직원별 인사 검토','hr-summary.csv',['직원 참조','연차 발생(분)','사용(분)','기록 소멸(분)','잔여(분)','연차 검토 상태','퇴직금 산술 예상(원)','퇴직금 검토 상태'],employees.map(e=>[e.employeeRef,e.leave?.grantedMinutes??null,e.leave?.usedMinutes??null,e.leave?.recordedExpiredMinutes??null,e.leave?.balanceMinutes??null,e.review.leaveStatus,e.severance?.estimateBeforeTaxWon??null,e.review.severanceStatus])),
   section('연차 발생 단위별 잔액','leave-grants.csv',['직원 참조','발생 참조','발생일','발생(분)','사용(분)','기록 소멸(분)','잔여(분)','발생 증빙'],employees.flatMap(e=>(e.leave?.grants??[]).map(g=>[e.employeeRef,g.grantRef,g.grantedOn,g.grantedMinutes,g.usedMinutes,g.recordedExpiredMinutes,g.balanceMinutes,g.grantEvidenceRef]))),
   section('연차 이벤트 및 증빙','leave-events.csv',['직원 참조','이벤트 참조','일자','종류','발생 참조','분','증빙 참조','증빙 상태'],employees.flatMap(e=>(e.leaveEvents??[]).map(x=>[e.employeeRef,x.ref,x.date,x.kind,x.grantRef,x.minutes,x.evidenceRef,x.evidenceState]))),
   section('퇴직금 세전 산술 검토','severance-estimates.csv',['직원 참조','사용자 적용 상태','계속근로일수','임금 산정 총액(원)','산정 일수','일 통상임금(원)','선택 기준','산술 예상(원)','증빙 참조','검토 상태'],employees.map(e=>[e.employeeRef,e.severance?.eligibility??null,e.severance?.serviceDays??null,e.severance?.averageDailyWage.numeratorWon??null,e.severance?.averageDailyWage.denominatorDays??null,e.severance?.ordinaryDailyWon??null,e.severance?.selectedBasis??null,e.severance?.estimateBeforeTaxWon??null,e.severance?.basisRef??null,e.review.severanceStatus])),
   ...(v.payrollReview?payrollTables(v.payrollReview):[]),
   ...(v.attendanceReview?attendanceTables(v.attendanceReview):[])
  ];
 }
 const kinds=['business','non-business','unclassified'];
 return [
  section('귀속연도 입력 자료 요약','tax-summary.csv',['귀속연도','검토 시작','검토 종료','거래 기록 수','사업 기록 차액(원)','증빙 누락 건','미분류 건','검토 신호 거래 수','자료 범위 증빙 상태'],[[v.taxYear,v.period.start,v.period.reviewThrough,v.recordCount,v.businessRecordedNetWon,v.missingEvidenceRefs.length,v.unclassifiedRefs.length,v.recordsNeedingReview,v.coverageState]]),
  section('월별 수입·지출 기록','tax-monthly.csv',['월','거래 수','사업 수입(원)','비사업 수입(원)','미분류 수입(원)','사업 지출(원)','비사업 지출(원)','미분류 지출(원)','사업 기록 차액(원)','자료 상태'],v.monthly.map(m=>[m.month,m.recordCount,...kinds.map(k=>m.totals.income[k]),...kinds.map(k=>m.totals.expense[k]),m.businessRecordedNetWon,m.recordStatus])),
  section('거래별 자료 및 검토 신호','tax-records.csv',['거래 참조','일자','종류','사용자 분류','금액(원)','증빙 참조','증빙 상태','검토 신호'],v.records.map(x=>[x.ref,x.date,x.kind,x.scope,x.amountWon,x.evidenceRef,x.evidenceState,x.reviewFlags.join('; ')])),
  section('반복 증빙 참조','tax-shared-evidence.csv',['증빙 참조','연결 거래 참조'],v.repeatedEvidence.map(x=>[x.evidenceRef,x.recordRefs.join('; ')])),
  ...(v.vatReview?vatDocumentTables(v.vatReview):[]),
  ...(v.cashReview?cashLedgerTables(v.cashReview):[])
 ];
}
