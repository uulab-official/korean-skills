import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {lookup,prepare,normalize} from '../skills/kr-business-status/scripts/status.mjs';
const fixtures=JSON.parse(readFileSync(new URL('./fixtures/v03.json',import.meta.url),'utf8'));
for(const f of fixtures){
 const url=new URL('../skills/'+f.skill+'/scripts/run.mjs',import.meta.url);
 test(f.skill+' valid and invalid inputs',async()=>{const {run}=await import(url.href);assert.deepEqual(run(f.input),f.expected);assert.throws(()=>run(f.invalid));});
 test(f.skill+' CLI contract',()=>{const r=spawnSync(process.execPath,[fileURLToPath(url)],{input:JSON.stringify(f.input),encoding:'utf8'});assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout),f.expected);});
}
test('PII deny overrides allow and expiry fails closed',async()=>{const {run}=await import('../skills/kr-pii-security/scripts/run.mjs');const x=structuredClone(fixtures.find(f=>f.skill==='kr-pii-security').input);x.permissions.push({...x.permissions[0],effect:'deny'});assert.equal(run(x).decision,'deny');x.permissions.pop();x.asOf=x.permissions[0].validUntil;assert.equal(run(x).reason,'no-active-permission');});
test('PII reason must be approved',async()=>{const {run}=await import('../skills/kr-pii-security/scripts/run.mjs');const x=structuredClone(fixtures.find(f=>f.skill==='kr-pii-security').input);x.reasonCode='OTHER';assert.equal(run(x).reason,'reason-not-allowed');});
test('privacy draft keeps unknown fields explicit',async()=>{const {run}=await import('../skills/kr-privacy-policy/scripts/run.mjs');const r=run(fixtures.find(f=>f.skill==='kr-privacy-policy').input);assert.ok(r.missing.includes('P-01:retention'));assert.equal(r.publicationReady,false);});
test('letter escapes HTML markup',async()=>{const {run}=await import('../skills/kr-official-letter/scripts/run.mjs');const x=structuredClone(fixtures.find(f=>f.skill==='kr-official-letter').input);x.body=['<script>alert(1)</script>'];const r=run(x);assert.ok(!r.html.includes('<script>'));assert.ok(r.html.includes('&lt;script&gt;'));assert.equal(r.approved,false);});
test('law diff rejects repeated identifiers',async()=>{const {run}=await import('../skills/kr-law-diff/scripts/run.mjs');const x=structuredClone(fixtures.find(f=>f.skill==='kr-law-diff').input);x.before.push(x.before[0]);assert.throws(()=>run(x));});
test('NTS dry run never sends network requests',async()=>{const r=await lookup({businessNumbers:['000-00-00000']},{fetcher:()=>{throw new Error('unexpected network');}});assert.equal(r.networkCalled,false);assert.equal(r.count,1);});
test('NTS explicit live requires key',async()=>{await assert.rejects(lookup({businessNumbers:['0000000000']},{live:true}),/NTS_SERVICE_KEY/);});
test('NTS fixed host, POST, encoding, response normalization, no secret output',async()=>{const r=await lookup({businessNumbers:['000-00-00000','1111111111']},{live:true,key:'test+key=',clock:()=>new Date('2026-12-04T00:00:00Z'),fetcher:async(url,options)=>{assert.equal(url.origin,'https://api.odcloud.kr');assert.equal(url.pathname,'/api/nts-businessman/v1/status');assert.equal(url.searchParams.get('serviceKey'),'test+key=');assert.equal(options.method,'POST');assert.equal(options.redirect,'error');assert.deepEqual(JSON.parse(options.body),{b_no:['0000000000','1111111111']});return new Response(JSON.stringify({status_code:'OK',data:[{b_no:'0000000000',b_stt_cd:'01',tax_type_cd:'01'}]}));}});assert.equal(r.records[0].statusCode,'01');assert.equal(r.records[1].lookup,'missing-response');assert.ok(!JSON.stringify(r).includes('0000000000'));assert.ok(!JSON.stringify(r).includes('test+key'));});
test('NTS duplicate and malformed response fail closed',()=>{assert.throws(()=>prepare({businessNumbers:['000-00-00000','0000000000']}));assert.throws(()=>normalize({status_code:'OK',data:[{b_no:'9999999999'}]},['0000000000']));});
test('NTS network errors do not propagate credentials',async()=>{await assert.rejects(lookup({businessNumbers:['0000000000']},{live:true,key:'secret-key',fetcher:()=>{throw new Error('secret-key');}}),e=>!e.message.includes('secret-key'));});

test('NTS optional pseudonymous references stay local and preserve input order even if response order differs',async()=>{
 const q={businessNumbers:['000-00-00000','1111111111','2222222222'],references:['DEMO-A','DEMO-B','DEMO-C']};
 const dry=await lookup(q,{fetcher:()=>assert.fail('must not call')});
 assert.equal(dry.count,3);assert.equal(dry.referencesProvided,true);assert.ok(!JSON.stringify(dry).includes('DEMO-A'));
 const r=await lookup(q,{live:true,key:'SYNTHETIC-KEY',clock:()=>new Date('2026-12-04T00:00:00Z'),fetcher:async(url,options)=>{
  assert.deepEqual(JSON.parse(options.body),{b_no:['0000000000','1111111111','2222222222']});
  assert.ok(!url.href.includes('DEMO-A'));assert.ok(!options.body.includes('DEMO-A'));
  return new Response(JSON.stringify({status_code:'OK',data:[
   {b_no:'1111111111',b_stt_cd:'02',tax_type_cd:'01',end_dt:'00000101'},
   {b_no:'0000000000',b_stt_cd:'01',tax_type_cd:'01'}
  ]}));
 }});
 assert.equal(r.referenceBinding,'caller-supplied');assert.equal(r.referenceIdentityVerified,false);
 assert.deepEqual(r.records.map(x=>[x.reference,x.lookup,x.statusCode]),[
  ['DEMO-A','status-returned','01'],['DEMO-B','status-returned','02'],['DEMO-C','missing-response',null]
 ]);
 assert.equal(r.records[1].closedOn,null);
 assert.ok(!JSON.stringify(r).includes('1111111111'));
 for(const references of [['DEMO-A'],['DEMO-A','demo-a','DEMO-C'],['R-000-00-00000','DEMO-B','DEMO-C'],
  ['PRIVATE NAME','DEMO-B','DEMO-C'],['123','DEMO-B','DEMO-C'],null])
  assert.throws(()=>prepare({...q,references}));
});
