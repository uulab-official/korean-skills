// SPDX-License-Identifier: Apache-2.0
// User-classified, mutually exclusive daily minutes and explicit pay rules.
// Never infers work-time law, statutory rates, or actual payment obligations.
const fail=m=>{throw new Error(m);};
function keys(v,required,optional=[]){
 if(!v||typeof v!=='object'||Array.isArray(v)||!required.every(k=>Object.hasOwn(v,k))||
  Object.keys(v).some(k=>!required.includes(k)&&!optional.includes(k)))fail('Invalid attendance fields');
}
function id(v){
 if(typeof v!=='string'||! /^[A-Za-z][A-Za-z0-9._-]{0,39}$/.test(v)||/\d{10}/.test(v.replace(/[._-]/g,'')))
  fail('Use a pseudonymous attendance reference');
 return v;
}
function evidence(v){
 if(typeof v!=='string'||! /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))fail('Invalid attendance evidence reference');
 return v;
}
function integer(v,min,max=Number.MAX_SAFE_INTEGER){
 if(!Number.isSafeInteger(v)||v<min||v>max)fail('Invalid attendance integer');
 return v;
}
function safe(v){
 if(v>BigInt(Number.MAX_SAFE_INTEGER)||v<BigInt(Number.MIN_SAFE_INTEGER))fail('Attendance result exceeds safe integer range');
 return Number(v);
}
function day(v){
 if(typeof v!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000'))fail('Invalid attendance date');
 const d=new Date(v+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)fail('Invalid attendance date');
 return v;
}
function rounded(n,d,mode){
 if(mode==='floor')return n/d;
 if(mode==='ceil')return (n+d-1n)/d;
 if(mode==='half-up')return (2n*n+d)/(2n*d);
 fail('Invalid attendance rounding');
}
function unique(set,v){const k=v.toLowerCase();if(set.has(k))fail('Duplicate attendance reference');set.add(k);}
export function prepareAttendanceReview(input,payrollReview,scope){
 if(!input.employees.some(e=>Object.hasOwn(e,'attendance')))return null;
 if(!payrollReview)fail('Specify payrollPeriod for attendance records');
 const {start,end}=payrollReview.period,byEmployee=new Map(payrollReview.rows.map(r=>[r.employeeRef,r.payroll]));
 const coverageScope=scope('attendance-period',start,end);
 let recordCount=0,allocationCount=0,ruleCount=0;
 const rows=[...input.employees].sort((a,b)=>a.employeeRef<b.employeeRef?-1:a.employeeRef>b.employeeRef?1:0).map(e=>{
  const prefix='employee:'+e.employeeRef+':attendance',recordScope=scope(prefix,start,end);
  if(e.attendance==null)return {employeeRef:e.employeeRef,recordScope,attendance:null};
  const a=e.attendance;keys(a,['rules','records']);
  if(!Array.isArray(a.rules)||a.rules.length<1||a.rules.length>20||
   !Array.isArray(a.records)||a.records.length>366)fail('Invalid attendance rules or records');
  ruleCount+=a.rules.length;if(ruleCount>1000)fail('Maximum 1000 attendance rules across report');
  const ruleIds=new Set(),earningIds=new Set(),recordIds=new Set(),dates=new Set();
  const rules=a.rules.map(r=>{
   keys(r,['ref','earningRef','hourlyRateWon','multiplierBps','rounding'],['evidenceRef']);
   const ruleRef=id(r.ref),earningRef=id(r.earningRef);
   unique(ruleIds,ruleRef);unique(earningIds,earningRef);
   const hourlyRateWon=integer(r.hourlyRateWon,0),multiplierBps=integer(r.multiplierBps,0,100000);
   if(!['floor','ceil','half-up'].includes(r.rounding))fail('Invalid attendance rounding');
   const source=Object.hasOwn(r,'evidenceRef')?evidence(r.evidenceRef):null;
   return {ref:ruleRef,earningRef,hourlyRateWon,multiplierBps,rounding:r.rounding,evidenceRef:source,
    evidenceScope:scope(prefix+':rule:'+ruleRef,start,end,source?[source]:[])};
  });
  const byRule=new Map(rules.map(r=>[r.ref,r])),minutes=new Map(rules.map(r=>[r.ref,0n]));
  const records=a.records.map(r=>{
   keys(r,['ref','date','workedMinutes','allocations'],['evidenceRef']);
   const recordRef=id(r.ref),date=day(r.date),workedMinutes=integer(r.workedMinutes,0,1440);
   unique(recordIds,recordRef);
   if(date<start||date>end||dates.has(date))fail('Attendance date outside period or repeated');
   dates.add(date);
   if(!Array.isArray(r.allocations)||r.allocations.length>20)fail('Invalid attendance allocations');
   const seen=new Set();
   const allocations=r.allocations.map(x=>{
    keys(x,['ruleRef','minutes']);
    if(!byRule.has(x.ruleRef)||seen.has(x.ruleRef))fail('Unknown or duplicate daily allocation rule');
    seen.add(x.ruleRef);
    const n=integer(x.minutes,1,1440);
    minutes.set(x.ruleRef,minutes.get(x.ruleRef)+BigInt(n));
    return {ruleRef:x.ruleRef,minutes:n};
   });
   if(allocations.reduce((sum,x)=>sum+x.minutes,0)!==workedMinutes)fail('Allocated minutes must equal recorded work minutes');
   if(++recordCount>1000||(allocationCount+=allocations.length)>4000)fail('Attendance report record limit exceeded');
   const source=Object.hasOwn(r,'evidenceRef')?evidence(r.evidenceRef):null;
   return {ref:recordRef,date,workedMinutes,allocations,evidenceRef:source,
    evidenceScope:scope(prefix+':day:'+recordRef,date,date,source?[source]:[])};
  }).sort((x,y)=>x.date<y.date?-1:x.date>y.date?1:0);
  const pay=byEmployee.get(e.employeeRef),earningMap=new Map((pay?.earnings??[]).map(x=>[x.ref,x]));
  const calculations=rules.map(r=>{
   const totalMinutes=minutes.get(r.ref);
   // One rounding per rule over supplied period minutes, not per shift.
   const expectedWon=safe(rounded(totalMinutes*BigInt(r.hourlyRateWon)*BigInt(r.multiplierBps),600000n,r.rounding));
   const earning=earningMap.get(r.earningRef)??null;
   const compared=earning!==null&&records.length>0;
   const differenceWon=compared?safe(BigInt(earning.amountWon)-BigInt(expectedWon)):null;
   const state=!records.length?'no-records-supplied':!pay?'payroll-not-supplied':!earning?'earning-line-not-supplied':
    differenceWon===0?'amount-matched':'amount-mismatch';
   return {...r,totalMinutes:safe(totalMinutes),expectedWon:records.length?expectedWon:null,
    recordedEarningWon:earning?.amountWon??null,earningEvidenceScope:earning?.evidenceScope??null,differenceWon,state};
  });
  const totalMinutes=records.reduce((n,r)=>n+r.workedMinutes,0);
  if(calculations.reduce((n,r)=>n+r.totalMinutes,0)!==totalMinutes)fail('Attendance arithmetic invariant failed');
  return {employeeRef:e.employeeRef,recordScope,attendance:{records,calculations,totalMinutes,
   recordState:records.length?'records-supplied':'no-records-supplied'}};
 });
 const supplied=rows.filter(r=>r.attendance!==null);
 const calculations=supplied.flatMap(r=>r.attendance.calculations),compared=calculations.filter(r=>r.differenceWon!==null);
 const sum=(list,get)=>safe(list.reduce((n,r)=>n+BigInt(get(r)),0n));
 const withAmounts=calculations.filter(r=>r.expectedWon!==null);
 return {schemaVersion:1,period:{start,end},coverageScope,rows,
  summary:{employees:rows.length,attendanceRecordsSupplied:supplied.length,attendanceMissing:rows.length-supplied.length,
   dailyRecords:recordCount,allocationCount,ruleCount,totalMinutes:recordCount?sum(supplied,r=>r.attendance.totalMinutes):null,
   expectedWon:withAmounts.length?sum(withAmounts,r=>r.expectedWon):null,
   comparedExpectedWon:compared.length?sum(compared,r=>r.expectedWon):null,
   comparedEarningsWon:compared.length?sum(compared,r=>r.recordedEarningWon):null,
   amountMatched:compared.filter(r=>r.differenceWon===0).length,amountMismatch:compared.filter(r=>r.differenceWon!==0).length,
   notCompared:calculations.length-compared.length,
   differenceWon:compared.length?sum(compared,r=>r.differenceWon):null,
   absoluteDifferenceWon:compared.length?sum(compared,r=>Math.abs(r.differenceWon)):null},
  workTimeCoverageVerified:false,statutoryRateVerified:false,legalEntitlementDetermined:false,paymentPerformed:false,
  limitation:'User-classified mutually exclusive daily minutes and explicit inclusive rate multipliers only. No legal work-time classification, coverage, entitlement, wage or payment certification.'};
}
export function finalizeAttendanceReview(review,evidence){
 const states=new Map(evidence.map(e=>[e.scope,e.state])),state=k=>states.get(k)??'missing-evidence';
 review.coverageState=state(review.coverageScope);
 for(const row of review.rows){
  row.recordEvidenceState=state(row.recordScope);
  if(!row.attendance){row.reviewStatus='missing-input';continue;}
  const a=row.attendance;
  for(const record of a.records)record.evidenceState=state(record.evidenceScope);
  const dailyEvidenceComplete=a.records.length>0&&a.records.every(r=>r.evidenceState==='user-evidence-recorded');
  for(const r of a.calculations){
   r.ruleEvidenceState=state(r.evidenceScope);
   r.earningEvidenceState=r.earningEvidenceScope?state(r.earningEvidenceScope):null;
   r.reviewStatus=r.state!=='amount-matched'?r.state:
    dailyEvidenceComplete&&review.coverageState==='user-evidence-recorded'&&row.recordEvidenceState==='user-evidence-recorded'&&
     r.ruleEvidenceState==='user-evidence-recorded'&&r.earningEvidenceState==='user-evidence-recorded'?'user-evidence-recorded':'evidence-review-needed';
  }
  row.reviewStatus=a.calculations.some(r=>r.state==='amount-mismatch')?'amount-mismatch':
   a.calculations.some(r=>r.state!=='amount-matched')?'comparison-incomplete':
   a.calculations.every(r=>r.reviewStatus==='user-evidence-recorded')?'user-evidence-recorded':'evidence-review-needed';
 }
}
export function attendanceTables(a){
 const s=a.summary;
 return [
  {title:'근태 및 시간 기반 급여 대사 요약',rows:[['항목','입력 기준 값'],
   ['근태 기간',a.period.start+' ~ '+a.period.end],['기록 일수(직원별 합계)',s.dailyRecords],['기록 근로시간(분)',s.totalMinutes],
   ['시간 기반 산술 금액(원)',s.expectedWon],['대사 대상 산술 금액(원)',s.comparedExpectedWon],['대사 대상 급여 기록(원)',s.comparedEarningsWon],
   ['대사 차이 합계(원)',s.differenceWon],['대사 절대 차이 합계(원)',s.absoluteDifferenceWon],['불일치 항목',s.amountMismatch],
   ['대사 불가 항목',s.notCompared],['기간 증빙',a.coverageState],['한계','사용자 분류 및 단가 기준 · 법정 수당 자동 산정 아님']]},
  {title:'일별 근태 및 배분 기록',file:'attendance-days.csv',rows:[['직원 참조','기록 참조','일자','기록 근로시간(분)','규칙별 배분(분)','근거 참조','근거 상태'],
   ...a.rows.flatMap(r=>(r.attendance?.records??[]).map(d=>[r.employeeRef,d.ref,d.date,d.workedMinutes,
    d.allocations.map(x=>x.ruleRef+':'+x.minutes).join('; '),d.evidenceRef,d.evidenceState]))]},
  {title:'시간 기반 급여 항목 대사',file:'attendance-pay.csv',rows:[['직원 참조','규칙 참조','급여 항목','시간(분)','시간당 단가(원)','배율(bps)','반올림','산술 금액(원)','급여 기록(원)','차이(원)','대사 상태','검토 상태','규칙 증빙','급여 항목 증빙'],
   ...a.rows.flatMap(r=>r.attendance?r.attendance.calculations.map(x=>[r.employeeRef,x.ref,x.earningRef,x.totalMinutes,x.hourlyRateWon,x.multiplierBps,x.rounding,
    x.expectedWon,x.recordedEarningWon,x.differenceWon,x.state,x.reviewStatus,x.ruleEvidenceState,x.earningEvidenceState]):
    [[r.employeeRef,null,null,null,null,null,null,null,null,null,'missing-input',r.reviewStatus,null,null]])]}
 ];
}
