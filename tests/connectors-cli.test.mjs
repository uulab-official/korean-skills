import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cli=fileURLToPath(new URL('../scripts/ks.mjs',import.meta.url));
const call=(args,input)=>spawnSync(process.execPath,[cli,...args],{input,encoding:'utf8'});
test('three explicitly identified official adapters are discoverable',()=>{
 const r=call(['connectors','--json']);assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout).map(s=>s.name).sort(),['kr-business-status','kr-law-search','kr-public-holidays']);
});
test('dry-run works for every official adapter and no mode or arbitrary path fails',()=>{
 for(const [name,input] of [['kr-business-status',{businessNumbers:['0000000000']}],['kr-law-search',{query:'예제법'}],['kr-public-holidays',{year:2026,month:12}]]){
  const r=call(['lookup',name,'--dry-run'],JSON.stringify(input));assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).networkCalled,false);
  assert.notEqual(call(['lookup',name],JSON.stringify(input)).status,0);
 }
 assert.notEqual(call(['lookup','../../secret','--dry-run'],'{}').status,0);
 assert.notEqual(call(['lookup','kr-korean-currency','--live'],'{}').status,0);
});

test('public holiday range dry-run works through the root CLI',()=>{
 const p=call(['lookup','kr-public-holidays','--dry-run'],JSON.stringify({startMonth:'2026-12',endMonth:'2027-02'}));
 assert.equal(p.status,0,p.stderr);const r=JSON.parse(p.stdout);
 assert.equal(r.networkCalled,false);assert.equal(r.requestCount,3);assert.deepEqual(r.months,['2026-12','2027-01','2027-02']);
});

test('law range dry-run works through the root CLI without credentials',()=>{
 const p=call(['lookup','kr-law-search','--dry-run'],JSON.stringify({query:'합성 예제법',page:2,endPage:4,display:20}));
 assert.equal(p.status,0,p.stderr);const r=JSON.parse(p.stdout);
 assert.deepEqual(r.pages,[2,3,4]);assert.equal(r.maxRequestCount,3);assert.equal(r.networkCalled,false);
});

test('business status optional references remain local in CLI dry-run',()=>{
 const p=call(['lookup','kr-business-status','--dry-run'],JSON.stringify({businessNumbers:['0000000000'],references:['DEMO-A']}));
 assert.equal(p.status,0,p.stderr);const r=JSON.parse(p.stdout);
 assert.equal(r.referencesProvided,true);assert.equal(r.networkCalled,false);
 assert.ok(!p.stdout.includes('DEMO-A'));assert.ok(!p.stdout.includes('0000000000'));
});
