// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from 'node:fs';
import {realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
function fail(m){throw new Error(m)}
function object(v,k="input"){if(!v||typeof v!=="object"||Array.isArray(v))fail("Invalid object: "+k);return v}
function list(v,k,max=10000){if(!Array.isArray(v)||v.length>max)fail("Invalid array: "+k);return v}
function textValue(v,k,max=300){if(typeof v!=="string"||!v.trim()||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\uD800-\uDFFF]/u.test(v))fail("Invalid text: "+k);return v.trim()}
function date(v,k){if(typeof v!=="string"||! /^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith("0000"))fail("Invalid date: "+k);const t=new Date(v+"T00:00:00.000Z");if(!Number.isFinite(+t)||t.toISOString().slice(0,10)!==v)fail("Invalid date: "+k);return v}
function identifier(v,k){if(typeof v!=="string"||! /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))fail("Invalid identifier: "+k);return v}
function businessDays(x){
 object(x);const start=date(x.start,"start"),end=date(x.end,"end"),a=Date.parse(start+"T00:00:00Z"),b=Date.parse(end+"T00:00:00Z");const days=(b-a)/86400000+1;if(days<1||days>3660)fail("Range must be 1–3660 inclusive days");
 const weekend=new Set();for(const n of list(x.weekendIsoDays,"weekendIsoDays",7)){if(!Number.isInteger(n)||n<1||n>7||weekend.has(n))fail("Invalid or duplicate weekday");weekend.add(n);}
 const excluded=new Set();for(const v of list(x.excludedDates,"excludedDates",3660)){const d=date(v,"excludedDate");if(d<start||d>end||excluded.has(d))fail("Excluded date outside range or duplicate");excluded.add(d);}
 let weekendDays=0,excludedOnWorkingDays=0,overlap=0;for(let t=a;t<=b;t+=86400000){const d=new Date(t),iso=d.getUTCDay()||7,skip=weekend.has(iso),holiday=excluded.has(d.toISOString().slice(0,10));if(skip){weekendDays++;if(holiday)overlap++;}else if(holiday)excludedOnWorkingDays++;}
 return {start,end,inclusiveDays:days,weekendDays,excludedOnWorkingDays,excludedOnWeekend:overlap,workingDays:days-weekendDays-excludedOnWorkingDays,calendarCoverageVerified:false,legalDeadlineDetermined:false};
}
export const run=businessDays;
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){try{const raw=readFileSync(0,'utf8');if(raw.length>1000000)fail('Input too large');process.stdout.write(JSON.stringify(run(JSON.parse(raw)),null,2)+'\n');}catch(e){console.error(e instanceof SyntaxError?'Invalid JSON':e instanceof Error?e.message:'Invalid input');process.exitCode=1;}}
