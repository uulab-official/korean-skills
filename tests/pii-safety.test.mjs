// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {run as mask} from '../skills/kr-pii-masking/scripts/run.mjs';
import {run as policy} from '../skills/kr-pii-security/scripts/run.mjs';
import {invoke} from '../scripts/mcp-tools.mjs';

const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const seed=read('skills/kr-pii-security/assets/example.json'),fresh=()=>structuredClone(seed);
function cli(name,input){
 return spawnSync(process.execPath,[fileURLToPath(new URL('skills/'+name+'/scripts/run.mjs',root))],{input:JSON.stringify(input),encoding:'utf8',timeout:10000});
}
function parity(name,run,input){
 const expected=run(input),p=cli(name,input);
 assert.equal(p.status,0,p.stderr);assert.deepEqual(JSON.parse(p.stdout),expected);
 assert.deepEqual(invoke(name.replaceAll('-','_'),input),expected);
 return expected;
}
function invalid(name,run,input){
 assert.throws(()=>run(input));assert.throws(()=>invoke(name.replaceAll('-','_'),input));
 const p=cli(name,input);assert.notEqual(p.status,0);assert.equal(p.stdout,'');assert.ok(!p.stderr.includes('PRIVATE_SENTINEL'));
}

test('masking keeps at least four digits hidden and falls back to full masking',()=>{
 const cases=[['123',4,'***'],['12345',4,'*****'],['123-4567',4,'********'],['1234-5678',4,'****5678'],['12345',1,'****5'],['12-34',1,'*****'],['010-0000-1234',4,'*******1234'],['123456789',0,'*********']];
 for(const [value,visibleSuffix,expected] of cases)assert.equal(parity('kr-pii-masking',mask,{type:'account',value,visibleSuffix}).masked,expected);
 for(const value of ['가나다','😀가','가','ＡＢ１２'])assert.equal(mask({type:'other',value}).masked,'*'.repeat(Array.from(value).length));
 assert.equal(parity('kr-pii-masking',mask,{type:'other',value:'😀'.repeat(1000)}).masked.length,1000);
});
test('masking rejects malformed input and unsupported partial visibility across all entry points',()=>{
 for(const input of [
  {type:'phone',value:'PRIVATE_SENTINEL',visibleSuffix:4},
  {type:'account',value:'12345678',visibleSuffix:null},
  {type:'phone',value:'１２３４５６７８',visibleSuffix:4},
  {type:'phone',value:'12345678\n',visibleSuffix:4},
  {type:'phone',value:'---',visibleSuffix:4},
  {type:'other',value:'x\u0000'},
  {type:'other',value:'\uD800'},
  {type:'other',value:'😀'.repeat(1001)},
  {type:'name',value:'가',maskEverything:false},
  {type:'name'},
  {value:'abc'}
 ])invalid('kr-pii-masking',mask,input);
 for(const type of ['name','email','resident-id','other'])for(const visibleSuffix of [1,2,3,4])assert.throws(()=>mask({type,value:'123456789',visibleSuffix}));
});
test('permission simulation isolates user, screen, field, record, reason and time',()=>{
 assert.equal(parity('kr-pii-security',policy,fresh()).decision,'allow-simulation');
 for(const key of ['actorId','screenId','fieldId','recordRef']){
  const x=fresh();x.permissions[0][key]='DIFFERENT';
  assert.equal(parity('kr-pii-security',policy,x).reason,'no-active-permission',key);
 }
 for(const [asOf,reason] of [
  [seed.permissions[0].validFrom,'policy-match'],
  ['2026-12-03T14:59:59.999Z','no-active-permission'],
  ['2026-12-04T14:59:59.999Z','policy-match'],
  [seed.permissions[0].validUntil,'no-active-permission'],
  ['2026-12-04T15:00:00Z','no-active-permission']
 ])assert.equal(policy({...fresh(),asOf}).reason,reason,asOf);
 for(const reasonCode of [null,'OTHER'])assert.equal(policy({...fresh(),reasonCode}).reason,'reason-not-allowed');
 const noReason=fresh();delete noReason.reasonCode;assert.equal(policy(noReason).reason,'reason-not-allowed');
});
test('deny precedence is order independent but does not cross record or validity boundaries',()=>{
 const x=fresh();x.permissions.push({...x.permissions[0],effect:'deny'});
 assert.equal(policy(x).reason,'explicit-deny');x.permissions.reverse();assert.equal(policy(x).reason,'explicit-deny');
 const other=fresh();other.permissions.push({...other.permissions[0],recordRef:'DIFFERENT',effect:'deny'});assert.equal(policy(other).reason,'policy-match');
 const expired=fresh();expired.permissions.push({...expired.permissions[0],effect:'deny',validFrom:'2026-12-03T00:00:00Z',validUntil:'2026-12-04T00:00:00Z'});assert.equal(policy(expired).reason,'policy-match');
 const result=policy(seed);assert.deepEqual(Object.keys(result.audit).sort(),['actorId','at','decision','fieldId','reasonCode','recordRef','requestId','screenId']);
 assert.equal(result.authorizationEnforced,false);
});
test('permission policies fail closed on ignored attributes, missing fields and invalid timestamps',()=>{
 for(const x of [
  {...fresh(),override:true},
  {...fresh(),actorId:'PRIVATE_SENTINEL\n'},
  {...fresh(),asOf:'0000-12-04T09:00:00+09:00'},
  {...fresh(),asOf:'0001-01-01T00:00:00+14:00'},
  {...fresh(),asOf:'9999-12-31T23:59:59-14:00'},
  {...fresh(),asOf:'2026-02-29T00:00:00Z'},
  {...fresh(),asOf:'2026-12-04T09:00:00'},
  {...fresh(),asOf:'2026-12-04T09:00:00+14:01'}
 ])invalid('kr-pii-security',policy,x);
 for(const key of Object.keys(seed).filter(k=>k!=='reasonCode')){const x=fresh();delete x[key];assert.throws(()=>policy(x));}
 for(const patch of [{role:'ADMIN'},{recordRef:'*'},{effect:'ALLOW'},{validUntil:seed.permissions[0].validFrom}]){
  const x=fresh();Object.assign(x.permissions[0],patch);invalid('kr-pii-security',policy,x);
 }
});
