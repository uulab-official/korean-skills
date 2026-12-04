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
