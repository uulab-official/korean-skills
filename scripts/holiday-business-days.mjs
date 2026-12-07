// SPDX-License-Identifier: Apache-2.0
// Offline bridge from explicitly obtained holiday response snapshots to the
// existing business-day helper. No fetch, credential access, or file writes.
import {createHash} from 'node:crypto';
import {prepare as prepareMonths} from '../skills/kr-public-holidays/scripts/lookup.mjs';
import {run as businessDays} from '../skills/kr-business-days/scripts/run.mjs';
import {safeJsonTree} from './json-boundary.mjs';

const SOURCE='https://www.data.go.kr/data/15012690/openapi.do';
const HASH=/^[0-9a-f]{64}$/;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const uniqueSorted=values=>[...new Set(values)].sort();
function check(condition,message='Invalid holiday response structure.'){
 if(!condition)throw new Error(message);
}
function keys(value,required,optional=[]){
 check(!!value&&typeof value==='object'&&!Array.isArray(value)&&
  required.every(k=>Object.hasOwn(value,k))&&Object.keys(value).every(k=>required.includes(k)||optional.includes(k)));
}
function validDay(value){
 if(typeof value!=='string'||!DAY.test(value)||value.startsWith('0000'))return false;
 const d=new Date(value+'T00:00:00Z');
 return Number.isFinite(+d)&&d.toISOString().slice(0,10)===value;
}
function validTimestamp(value){
 if(typeof value!=='string'||!TIMESTAMP.test(value)||value.startsWith('0000'))return false;
 const d=new Date(value);
 return Number.isFinite(+d)&&d.toISOString()===value;
}
function code(value,max){
 return value===null||typeof value==='string'&&value.length>=1&&value.length<=max&&/^[0-9]+$/.test(value);
}
function monthLabel(year,month){
 return prepareMonths({year,month}).yearMonth;
}
const monthlyFields=['year','month','checkedAt','totalCount','records','publicHolidayDates','responseComplete'];
function inspectMonth(row,expected,extra=[]){
 keys(row,[...monthlyFields,...extra]);
 check(monthLabel(row.year,row.month)===expected&&validTimestamp(row.checkedAt)&&
  row.responseComplete===true&&Number.isSafeInteger(row.totalCount)&&row.totalCount>=0&&row.totalCount<=100&&
  Array.isArray(row.records)&&row.records.length===row.totalCount&&Array.isArray(row.publicHolidayDates));
 const seen=new Set(),dates=[];
 for(const record of row.records){
  keys(record,['date','name','sequence','kind','isPublicHoliday']);
  check(validDay(record.date)&&record.date.startsWith(expected+'-')&&
   typeof record.name==='string'&&record.name.length>=1&&record.name.length<=200&&
   record.name.trim()===record.name&&!/[\u0000-\u001f\u007f]/u.test(record.name)&&
   code(record.sequence,8)&&code(record.kind,4)&&typeof record.isPublicHoliday==='boolean');
  const id=JSON.stringify([record.date,record.sequence,record.name,record.kind]);
  check(!seen.has(id),'Duplicate holiday record.');
  seen.add(id);
  if(record.isPublicHoliday)dates.push(record.date);
 }
 const expectedDates=uniqueSorted(dates);
 check(same(row.publicHolidayDates,expectedDates),'Holiday date list differs from the supplied records.');
 return {month:expected,checkedAt:row.checkedAt,recordCount:row.totalCount,publicHolidayDates:expectedDates};
}
function inspectResponse(response){
 const common=['mode','source','checkedAt','responseComplete','calendarCoverageVerified','legalDeadlineDetermined'];
 check(response?.mode==='live'&&response.source===SOURCE&&validTimestamp(response.checkedAt)&&
  response.responseComplete===true&&response.calendarCoverageVerified===false&&response.legalDeadlineDetermined===false,
  'Supply a completed normalized holiday lookup response, not a dry-run plan.');
 if(Object.hasOwn(response,'months')){
  keys(response,[...common,'operation','startMonth','endMonth','requestCount','months','publicHolidayDates']);
  check(response.operation==='public-holidays-range');
  const expected=prepareMonths({startMonth:response.startMonth,endMonth:response.endMonth}).months;
  check(Array.isArray(response.months)&&response.months.length===expected.length&&response.requestCount===expected.length,
   'Holiday response month count differs from the declared range.');
  const months=response.months.map((m,i)=>inspectMonth(m,expected[i].yearMonth));
  check(same(response.publicHolidayDates,uniqueSorted(months.flatMap(m=>m.publicHolidayDates))),
   'Holiday range date list differs from the monthly records.');
  return months;
 }
 return [inspectMonth(response,monthLabel(response.year,response.month),
  ['mode','source','calendarCoverageVerified','legalDeadlineDetermined'])];
}
function monthEnd(month){
 const [y,m]=month.split('-').map(Number);
 return new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);
}
export function holidayBusinessDays(input,{expectedSha256=null}={}){
 check(expectedSha256===null||typeof expectedSha256==='string'&&HASH.test(expectedSha256),'Invalid expected SHA-256.');
 check(safeJsonTree(input)&&Buffer.byteLength(JSON.stringify(input)??'','utf8')<=1000000,'Invalid bounded calendar input.');
 keys(input,['start','end','weekendIsoDays'],['additionalExcludedDates','holidayResponse']);
 const {start,end,weekendIsoDays}=input;
 const additional=Object.hasOwn(input,'additionalExcludedDates')?input.additionalExcludedDates:[];
 // Reuse the existing helper for interval, weekday and custom date checks.
 businessDays({start,end,weekendIsoDays,excludedDates:additional});
 const lookupRequest={startMonth:start.slice(0,7),endMonth:end.slice(0,7)};
 const required=prepareMonths(lookupRequest).months.map(m=>m.yearMonth);
 const base={schemaVersion:1,lookupRequest,requiredMonths:required,networkCalled:false,
  calendarCoverageVerified:false,legalDeadlineDetermined:false,sourceAuthenticityVerified:false};
 if(!Object.hasOwn(input,'holidayResponse')){
  check(expectedSha256===null,'A holiday response is required for digest comparison.');
  return {...base,state:'lookup-required',requestCount:required.length,calculationPerformed:false};
 }
 const response=input.holidayResponse;
 const months=inspectResponse(response),byMonth=new Map(months.map(m=>[m.month,m]));
 check(required.every(m=>byMonth.has(m)),'Holiday response does not cover every requested month.');
 const responseSha256=createHash('sha256').update(JSON.stringify(response),'utf8').digest('hex');
 check(expectedSha256===null||responseSha256===expectedSha256,'Holiday response digest mismatch.');
 const allDates=uniqueSorted(months.flatMap(m=>m.publicHolidayDates));
 const holidayDates=allDates.filter(d=>d>=start&&d<=end);
 const excludedDates=uniqueSorted([...holidayDates,...additional]);
 const businessDaysInput={start,end,weekendIsoDays:[...weekendIsoDays],excludedDates};
 const result=businessDays(businessDaysInput);
 const monthly=required.map(month=>{
  const first=month+'-01',last=monthEnd(month);
  const from=start>first?start:first,to=end<last?end:last;
  const included=excludedDates.filter(d=>d>=from&&d<=to);
  return {month,...businessDays({start:from,end:to,weekendIsoDays,excludedDates:included})};
 });
 return {...base,state:'calculated-from-supplied-response',calculationPerformed:true,
  source:SOURCE,reportedCheckedAt:response.checkedAt,sourceMonthCoverageComplete:true,
  sourceResponseSha256:responseSha256,expectedResponseSha256Matched:expectedSha256!==null,
  sourceMonths:months.map(m=>({month:m.month,reportedCheckedAt:m.checkedAt,recordCount:m.recordCount})),
  sourceMonthsOutsideRange:months.filter(m=>!required.includes(m.month)).length,
  sourceHolidayDatesInRange:holidayDates,sourceHolidayDatesOutsideRange:allDates.length-holidayDates.length,
  additionalExcludedDates:uniqueSorted(additional),
  sharedExclusionDates:uniqueSorted(additional.filter(d=>holidayDates.includes(d))),
  businessDaysInput,result,monthly,
  limitation:'Calculation from the supplied normalized snapshot and chosen calendar rules only. Reported dates and retrieval times are not independently authenticated, current public holidays or legal deadlines.'};
}
