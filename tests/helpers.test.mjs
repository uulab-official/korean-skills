import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cases=JSON.parse(readFileSync(new URL('./fixtures/helpers.json',import.meta.url),'utf8'));
for(const fixture of cases){
 const url=new URL('../skills/'+fixture.skill+'/scripts/run.mjs',import.meta.url);
 test(fixture.skill+' accepts valid input',async()=>{const {run}=await import(url.href);assert.deepEqual(run(fixture.input),fixture.expected);});
 test(fixture.skill+' rejects invalid input',async()=>{const {run}=await import(url.href);assert.throws(()=>run(fixture.invalid));});
 test(fixture.skill+' CLI emits JSON',()=>{const r=spawnSync(process.execPath,[fileURLToPath(url)],{input:JSON.stringify(fixture.input),encoding:'utf8'});assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout),fixture.expected);});
 test(fixture.skill+' CLI rejects malformed JSON',()=>{const r=spawnSync(process.execPath,[fileURLToPath(url)],{input:'{',encoding:'utf8'});assert.notEqual(r.status,0);assert.equal(r.stdout,'');});
}
test('nonpositive contribution does not invent a break-even',async()=>{const {run}=await import('../skills/kr-business-profit/scripts/run.mjs');assert.equal(run({price:1,variableCost:2,fixedCost:10,units:3}).breakEvenUnits,null);});
test('rounding and overflow',async()=>{const {run}=await import('../skills/kr-quotation/scripts/run.mjs');assert.equal(run({rounding:'half-up',lines:[{kind:'sale',quantity:1,unitPrice:5,taxRateBps:1000}]}).tax,1);assert.throws(()=>run({rounding:'floor',lines:[{kind:'sale',quantity:2,unitPrice:Number.MAX_SAFE_INTEGER,taxRateBps:0}]}));});
test('masking defaults to full redaction',async()=>{const {run}=await import('../skills/kr-pii-masking/scripts/run.mjs');assert.equal(run({type:'name',value:'가나다'}).masked,'***');assert.equal(run({type:'account',value:'123',visibleSuffix:4}).masked,'***');});
test('zero demand inventory has unknown stock days',async()=>{const {run}=await import('../skills/kr-inventory-analysis/scripts/run.mjs');assert.equal(run({observedDays:1,soldUnits:0,stock:2,leadDays:2,safetyUnits:0}).stockDaysFloor,null);});
