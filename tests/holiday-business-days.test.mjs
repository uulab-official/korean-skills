import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {holidayBusinessDays} from '../scripts/holiday-business-days.mjs';
import {lookup} from '../skills/kr-public-holidays/scripts/lookup.mjs';
import {run as businessDays} from '../skills/kr-business-days/scripts/run.mjs';

const root=new URL('../',import.meta.url),sample=()=>JSON.parse(readFileSync(new URL('examples/calendar/holiday-business-days.json',root),'utf8'));
const hash=value=>createHash('sha256').update(JSON.stringify(value),'utf8').digest('hex');
const cli=fileURLToPath(new URL('scripts/ks.mjs',root));
test('offline lookup planning gives an exact inclusive month range and never guesses holiday dates',()=>{
 const {holidayResponse,...q}=sample(),plan=holidayBusinessDays(q);
 assert.equal(plan.state,'lookup-required');
 assert.deepEqual(plan.lookupRequest,{startMonth:'2026-12',endMonth:'2027-01'});
 assert.deepEqual(plan.requiredMonths,['2026-12','2027-01']);
 assert.equal(plan.requestCount,2);assert.equal(plan.networkCalled,false);assert.equal(plan.calculationPerformed,false);
 assert.ok(!Object.hasOwn(plan,'result'));
 assert.equal(holidayBusinessDays({start:'2026-01-01',end:'2026-12-31',weekendIsoDays:[]}).requestCount,12);
 for(const input of [
  {...q,end:'2027-12-01'},{...q,start:'2026-02-30'},
  {...q,weekendIsoDays:[6,6]},{...q,additionalExcludedDates:['2026-01-01']},
  {...q,additionalExcludedDates:['2026-12-25','2026-12-25']},{...q,additionalExcludedDates:null},
  {...q,unexpected:true}
 ])assert.throws(()=>holidayBusinessDays(input));
 assert.throws(()=>holidayBusinessDays(q,{expectedSha256:'0'.repeat(64)}));
});
test('cross-year synthetic calendar reconciles records and exclusions, preserving the original helper',()=>{
 const q=sample(),before=structuredClone(q),r=holidayBusinessDays(q);
 assert.equal(r.state,'calculated-from-supplied-response');assert.equal(r.calculationPerformed,true);
 assert.equal(r.sourceResponseSha256,hash(q.holidayResponse));assert.equal(r.expectedResponseSha256Matched,false);
 assert.deepEqual(r.sourceHolidayDatesInRange,['2026-12-25','2026-12-26','2027-01-01']);
 assert.deepEqual(r.sharedExclusionDates,['2026-12-25']);
 assert.deepEqual(r.businessDaysInput.excludedDates,['2026-12-25','2026-12-26','2027-01-01','2027-01-04']);
 assert.deepEqual(r.result,businessDays(r.businessDaysInput));
 assert.equal(r.result.inclusiveDays,12);assert.equal(r.result.weekendDays,4);
 assert.equal(r.result.excludedOnWorkingDays,3);assert.equal(r.result.excludedOnWeekend,1);
 assert.equal(r.result.workingDays,5);
 assert.deepEqual(r.monthly.map(m=>[m.month,m.workingDays]),[['2026-12',5],['2027-01',0]]);
 for(const k of ['inclusiveDays','weekendDays','excludedOnWorkingDays','excludedOnWeekend','workingDays'])
  assert.equal(r.monthly.reduce((sum,m)=>sum+m[k],0),r.result[k],k);
 assert.equal(r.sourceMonthCoverageComplete,true);assert.equal(r.calendarCoverageVerified,false);
 assert.equal(r.legalDeadlineDetermined,false);assert.equal(r.sourceAuthenticityVerified,false);
 assert.ok(!JSON.stringify(r).includes('합성 휴일'));assert.deepEqual(q,before);
 assert.equal(holidayBusinessDays(q,{expectedSha256:r.sourceResponseSha256}).expectedResponseSha256Matched,true);
 assert.throws(()=>holidayBusinessDays(q,{expectedSha256:'0'.repeat(64)}),/digest mismatch/);
});
test('single month, partial date windows and empty months are supported without assuming official freshness',()=>{
 const q=sample(),first=q.holidayResponse.months[0];
 q.holidayResponse={...first,mode:'live',source:q.holidayResponse.source,calendarCoverageVerified:false,legalDeadlineDetermined:false};
 q.start='2026-12-24';q.end='2026-12-25';q.additionalExcludedDates=[];
 const r=holidayBusinessDays(q);
 assert.equal(r.result.workingDays,1);assert.equal(r.sourceHolidayDatesOutsideRange,1);
 assert.deepEqual(r.requiredMonths,['2026-12']);
 q.holidayResponse.records=[];q.holidayResponse.publicHolidayDates=[];q.holidayResponse.totalCount=0;
 assert.equal(holidayBusinessDays(q).result.workingDays,2);
 assert.equal(holidayBusinessDays(q).calendarCoverageVerified,false);
 const larger=sample();larger.end='2026-12-25';larger.additionalExcludedDates=[];
 const narrowed=holidayBusinessDays(larger);
 assert.equal(narrowed.sourceMonthsOutsideRange,1);assert.equal(narrowed.sourceHolidayDatesOutsideRange,2);
});
test('missing months, duplicate records, invalid dates and inconsistent aggregate dates fail closed',()=>{
 for(const change of [
  q=>q.holidayResponse.months.pop(),
  q=>q.holidayResponse.months.reverse(),
  q=>q.holidayResponse.requestCount++,
  q=>q.holidayResponse.months[0].totalCount++,
  q=>q.holidayResponse.months[0].records[0].date='2026-12-32',
  q=>q.holidayResponse.months[0].records[0].date='2027-01-01',
  q=>q.holidayResponse.months[0].records[0].isPublicHoliday='Y',
  q=>q.holidayResponse.months[0].records[0].sequence='x',
  q=>q.holidayResponse.months[0].records[1]={...q.holidayResponse.months[0].records[0]},
  q=>q.holidayResponse.months[0].publicHolidayDates.push('2026-12-31'),
  q=>q.holidayResponse.publicHolidayDates.pop(),
  q=>q.holidayResponse.publicHolidayDates.reverse(),
  q=>q.holidayResponse.checkedAt='2026-02-30T00:00:00.000Z',
  q=>q.holidayResponse.source='https://other.example/',
  q=>q.holidayResponse.responseComplete=false,
  q=>q.holidayResponse.calendarCoverageVerified=true,
  q=>q.holidayResponse.mode='dry-run',
  q=>q.end='2027-02-01'
 ]){
  const q=sample();change(q);assert.throws(()=>holidayBusinessDays(q));
 }
 assert.throws(()=>holidayBusinessDays(JSON.parse('{"start":"2026-01-01","end":"2026-01-02","weekendIsoDays":[],"__proto__":{}}')));
});
test('actual holiday adapter mock output feeds the bridge, including a leap day and an empty month',async()=>{
 const q={start:'2024-02-28',end:'2024-03-01',weekendIsoDays:[6,7]};
 const plan=holidayBusinessDays(q);
 const receipt=await lookup(plan.lookupRequest,{live:true,key:'SYNTHETIC-KEY',
  clock:()=>new Date('2024-01-01T00:00:00Z'),pause:async()=>{},
  fetcher:async url=>{
   const rows=url.searchParams.get('solMonth')==='02'?
    [{locdate:20240229,dateName:'합성 휴일',seq:1,dateKind:'01',isHoliday:'Y'}]:[];
   return new Response(JSON.stringify({response:{header:{resultCode:'00'},body:{pageNo:1,totalCount:rows.length,items:{item:rows}}}}));
  }});
 const result=holidayBusinessDays({...q,holidayResponse:receipt});
 assert.equal(result.result.workingDays,2);
 assert.deepEqual(result.monthly.map(m=>m.workingDays),[1,1]);
 const dry=await lookup(plan.lookupRequest);
 assert.throws(()=>holidayBusinessDays({...q,holidayResponse:dry}));
});
test('CLI plan, calculation and digest checks work without credentials or network',()=>{
 const call=(q,args=[])=>spawnSync(process.execPath,[cli,'holiday-business-days',...args],{input:JSON.stringify(q),encoding:'utf8',timeout:20000});
 const q=sample(),{holidayResponse,...base}=q;
 const planned=call(base);assert.equal(planned.status,0,planned.stderr);
 assert.equal(JSON.parse(planned.stdout).state,'lookup-required');
 const r=call(q,['--sha256',hash(holidayResponse)]);
 assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).result.workingDays,5);
 const bad=call(q,['--sha256','0'.repeat(64)]);assert.equal(bad.status,1);assert.equal(bad.stdout,'');
 q.holidayResponse['PRIVATE-KEY']='PRIVATE-VALUE';const invalid=call(q);
 assert.equal(invalid.status,1);assert.equal(invalid.stdout,'');assert.ok(!invalid.stderr.includes('PRIVATE'));
});
