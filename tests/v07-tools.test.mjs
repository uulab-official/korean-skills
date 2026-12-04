import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {run as days} from '../skills/kr-business-days/scripts/run.mjs';
import {run as calendar} from '../skills/kr-tax-calendar/scripts/run.mjs';
const fixtures=JSON.parse(readFileSync(new URL('./fixtures/v07.json',import.meta.url),'utf8'));
for(const f of fixtures){
 const run=f.skill==='kr-business-days'?days:calendar;
 test(f.skill+' golden and invalid fixture',()=>{assert.deepEqual(run(f.input),f.expected);assert.throws(()=>run(f.invalid));});
 test(f.skill+' process contract',()=>{const r=spawnSync(process.execPath,[fileURLToPath(new URL('../skills/'+f.skill+'/scripts/run.mjs',import.meta.url))],{input:JSON.stringify(f.input),encoding:'utf8'});assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout),f.expected);});
}
test('business days handles leap day, overlap and custom weekends',()=>{
 assert.equal(days({start:'2024-02-28',end:'2024-03-01',weekendIsoDays:[],excludedDates:['2024-02-29']}).workingDays,2);
 assert.equal(days({start:'2026-01-04',end:'2026-01-04',weekendIsoDays:[7],excludedDates:['2026-01-04']}).excludedOnWeekend,1);
 assert.throws(()=>days({start:'2026-01-01',end:'2026-01-02',weekendIsoDays:[6],excludedDates:['2026-01-03']}));
 assert.throws(()=>days({start:'2026-01-01',end:'2026-01-02',weekendIsoDays:[6,6],excludedDates:[]}));
});
test('ICS exports confirmed rows only and neutralizes newline, comma and semicolon injection',()=>{
 const x=calendar({asOf:'2026-01-01',events:[{ref:'A',dueDate:'2026-01-02',title:'한글'.repeat(60)+',;\nBEGIN:VEVENT',sourceRef:'S1',verification:'confirmed'},{ref:'B',dueDate:'2026-01-03',title:'미확인',sourceRef:'S2',verification:'unconfirmed'}]});
 assert.equal(x.exportedCount,1);assert.equal(x.excludedUnconfirmed,1);assert.equal(x.officialDeadlinesVerified,false);
 assert.equal(x.ics.split('\r\n').filter(v=>v==='BEGIN:VEVENT').length,1);
 assert.ok(x.ics.replace(/\r\n /g,'').includes('\\,\\;\\nBEGIN:VEVENT'));
 assert.ok(x.ics.split('\r\n').every(v=>Buffer.byteLength(v,'utf8')<=75));
});
