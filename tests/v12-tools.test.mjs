import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {run as leave} from '../skills/kr-annual-leave/scripts/run.mjs';
import {run as severance} from '../skills/kr-severance-estimate/scripts/run.mjs';
import {run as tax} from '../skills/kr-income-tax-prep/scripts/run.mjs';
import {invoke} from '../scripts/mcp-tools.mjs';
const fs=JSON.parse(readFileSync(new URL('./fixtures/v12.json',import.meta.url),'utf8'));
const runners={'kr-annual-leave':leave,'kr-severance-estimate':severance,'kr-income-tax-prep':tax};
const example=name=>structuredClone(fs.find(f=>f.skill===name).input);
for(const f of fs){
 test(f.skill+' pure, CLI, MCP and fixture agree',()=>{
  assert.deepEqual(runners[f.skill](f.input),f.expected);
  assert.deepEqual(invoke(f.skill.replaceAll('-','_'),f.input),f.expected);
  assert.throws(()=>runners[f.skill](f.invalid));
  assert.throws(()=>invoke(f.skill.replaceAll('-','_'),f.invalid));
  const path=fileURLToPath(new URL('../skills/'+f.skill+'/scripts/run.mjs',import.meta.url));
  const p=spawnSync(process.execPath,[path],{input:JSON.stringify(f.input),encoding:'utf8'});
  assert.equal(p.status,0,p.stderr);assert.deepEqual(JSON.parse(p.stdout),f.expected);
  const bad=spawnSync(process.execPath,[path],{input:JSON.stringify(f.invalid),encoding:'utf8'});
  assert.notEqual(bad.status,0);assert.equal(bad.stdout,'');
  const big=spawnSync(process.execPath,[path],{input:' '.repeat(1000001),encoding:'utf8'});
  assert.notEqual(big.status,0);assert.equal(big.stdout,'');
 });
}
test('leave ledger tracks separate grants and never infers accrual or expiry',()=>{
 const x=example('kr-annual-leave'),r=leave(x);assert.equal(r.balanceMinutes,6960);assert.equal(r.grants[0].balanceMinutes,6480);assert.equal(r.grants[1].balanceMinutes,480);assert.equal(r.statutoryEntitlementDetermined,false);assert.equal(r.expirationLegalityVerified,false);
 for(const mutate of [a=>a.events.push(a.events[0]),a=>a.events[1].minutes=7201,a=>a.events[1].grantRef='NO-GRANT',a=>a.events[1].date='2026-12-05',a=>a.events[1].date='2025-12-31',a=>delete a.events[1].evidenceRef,a=>a.events[3].grantRef='G1',a=>a.events[1].minutes=1.5]){
  const a=structuredClone(x);mutate(a);assert.throws(()=>leave(a));
 }
});
test('severance compares exact rational basis and rounds once',()=>{
 const x=example('kr-severance-estimate');
 assert.equal(severance(x).selectedBasis,'ordinary');assert.equal(severance(x).estimateBeforeTaxWon,6600000);
 x.ordinaryDailyWon=90000;assert.equal(severance(x).selectedBasis,'average');assert.equal(severance(x).estimateBeforeTaxWon,6000000);
 Object.assign(x,{serviceDays:365,wageBasisDays:7,wageTotalWon:100,ordinaryDailyWon:0,rounding:'floor'});
 assert.equal(severance(x).estimateBeforeTaxWon,428);x.rounding='ceil';assert.equal(severance(x).estimateBeforeTaxWon,429);x.rounding='half-up';assert.equal(severance(x).estimateBeforeTaxWon,429);
 x.eligibility='unconfirmed';assert.equal(severance(x).estimateBeforeTaxWon,null);x.eligibility='not-applicable';assert.equal(severance(x).estimateBeforeTaxWon,null);
 x.eligibility='user-confirmed';x.wageTotalWon=Number.MAX_SAFE_INTEGER;x.serviceDays=50000;assert.throws(()=>severance(x));
});
test('tax prep preserves corrections and flags missing and shared evidence without deduction claims',()=>{
 const x=example('kr-income-tax-prep'),r=tax(x);assert.equal(r.businessRecordedNetWon,650000);assert.deepEqual(r.missingEvidenceRefs,['R3']);assert.deepEqual(r.repeatedEvidence,[{evidenceRef:'DOC1',recordRefs:['R1','R5']}]);assert.equal(r.deductibilityVerified,false);assert.equal(r.taxableIncomeDetermined,false);
 assert.deepEqual(tax({...x,records:[...x.records].reverse()}),r);
 for(const mutate of [a=>a.records.push(a.records[0]),a=>a.records[0].date='2026-02-30',a=>a.records[0].scope='deductible',a=>a.records[0].amountWon=0,a=>a.records[0].amountWon=1.5,a=>a.records[0].privateName='NO']){
  const a=structuredClone(x);mutate(a);assert.throws(()=>tax(a));
 }
});
