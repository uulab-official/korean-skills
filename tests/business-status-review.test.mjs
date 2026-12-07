import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {reviewBusinessStatus} from '../scripts/business-status-review.mjs';
import {lookup} from '../skills/kr-business-status/scripts/status.mjs';

const root=new URL('../',import.meta.url),sample=()=>JSON.parse(readFileSync(new URL('examples/business/status-review.json',root),'utf8'));
const sha=v=>createHash('sha256').update(JSON.stringify(v),'utf8').digest('hex');
test('snapshot review matches labels not array positions and separates missing records from changed metadata',()=>{
 const q=sample(),before=structuredClone(q),r=reviewBusinessStatus(q);
 assert.equal(r.state,'snapshots-compared');
 assert.deepEqual(r.comparisonSummary,{comparedReferences:3,metadataChanged:1,noRecordedChange:1,reviewRequired:1,newReference:1,notInCurrent:1});
 assert.deepEqual(r.records.map(x=>[x.reference,x.comparison]),[
  ['DEMO-B','no-recorded-change'],['DEMO-A','metadata-changed'],['DEMO-C','review-required'],['DEMO-E','new-reference'],['DEMO-D','not-in-current']
 ]);
 assert.deepEqual(r.records[1].changedFields,['statusCode']);
 assert.deepEqual(r.records[2].changedFields,['lookup','taxTypeCode']);
 assert.equal(r.records.at(-1).current,null);assert.equal(r.records[3].previous,null);
 assert.equal(r.current.statusReturned,3);assert.equal(r.current.statusUnavailable,1);assert.equal(r.previous.missingResponse,1);
 assert.equal(r.current.responseSha256,sha(q.current));assert.equal(r.previous.responseSha256,sha(q.previous));
 assert.equal(r.networkCalled,false);assert.equal(r.identityVerified,false);assert.equal(r.referenceIdentityVerified,false);
 assert.equal(r.registrationStatusDetermined,false);assert.equal(r.transactionSuitabilityVerified,false);
 assert.deepEqual(q,before);
});
test('single-snapshot review and independently supplied hashes are supported',()=>{
 const q=sample(),r=reviewBusinessStatus({current:q.current});
 assert.equal(r.state,'snapshot-reviewed');assert.equal(r.records.length,4);
 assert.ok(!Object.hasOwn(r,'comparisonSummary'));
 const verified=reviewBusinessStatus(q,{expectedSha256:sha(q.current),expectedPreviousSha256:sha(q.previous)});
 assert.equal(verified.expectedCurrentSha256Matched,true);assert.equal(verified.expectedPreviousSha256Matched,true);
 assert.throws(()=>reviewBusinessStatus(q,{expectedSha256:'0'.repeat(64)}),/digest mismatch/);
 assert.throws(()=>reviewBusinessStatus(q,{expectedPreviousSha256:'0'.repeat(64)}),/digest mismatch/);
 assert.throws(()=>reviewBusinessStatus({current:q.current},{expectedPreviousSha256:sha(q.previous)}),/digest mismatch/);
});
test('unsafe references, invented trust flags, invalid metadata and inconsistent chronology are rejected',()=>{
 for(const change of [
  q=>q.current.mode='dry-run',q=>q.current.source='https://untrusted.example/',
  q=>delete q.current.referenceBinding,q=>q.current.referenceIdentityVerified=true,
  q=>q.current.identityVerified=true,q=>q.current.records[0].index=2,
  q=>q.current.records[1].reference='demo-b',q=>q.current.records[1].reference='REF-000-00-00000',
  q=>q.current.records[1].reference='with space',
  q=>q.current.records[1].lookup='unknown',q=>q.current.records[1].statusCode='active',
  q=>q.current.records[1].statusCode=null,q=>q.current.records[2].statusCode='01',
  q=>q.previous.records[2].taxTypeCode='01',q=>q.current.records[1].closedOn='2026-02-30',
  q=>q.current.checkedAt='2026-02-30T00:00:00.000Z',
  q=>q.previous.checkedAt=q.current.checkedAt,q=>q.previous.checkedAt='2027-01-01T00:00:00.000Z',
  q=>q.current.records.push({...q.current.records[0],index:4})
 ]){const q=sample();change(q);assert.throws(()=>reviewBusinessStatus(q));}
 assert.throws(()=>reviewBusinessStatus(JSON.parse('{"current":{},"__proto__":{}}')));
});
test('mock official lookup results feed snapshot review with caller-provided references and no numbers',async()=>{
 const q={businessNumbers:['0000000000','1111111111'],references:['DEMO-A','DEMO-B']};
 const fetcher=async()=>new Response(JSON.stringify({status_code:'OK',data:[{b_no:'1111111111',b_stt_cd:'01',tax_type_cd:'01'}]}));
 const previous=await lookup(q,{live:true,key:'SYNTHETIC-KEY',clock:()=>new Date('2026-11-01T00:00:00Z'),fetcher});
 const current=await lookup({businessNumbers:[...q.businessNumbers].reverse(),references:[...q.references].reverse()},
  {live:true,key:'SYNTHETIC-KEY',clock:()=>new Date('2026-12-01T00:00:00Z'),fetcher});
 const r=reviewBusinessStatus({previous,current});
 assert.equal(r.comparisonSummary.noRecordedChange,1);assert.equal(r.comparisonSummary.reviewRequired,1);
 assert.ok(!JSON.stringify(r).includes('1111111111'));assert.ok(!JSON.stringify(r).includes('0000000000'));
 const unlabeled=await lookup({businessNumbers:q.businessNumbers},{live:true,key:'SYNTHETIC-KEY',fetcher});
 assert.throws(()=>reviewBusinessStatus({current:unlabeled}));
});
test('CLI checks supplied snapshots without credentials and does not echo rejected values',()=>{
 const cli=fileURLToPath(new URL('scripts/ks.mjs',root)),q=sample();
 const call=(input,args=[])=>spawnSync(process.execPath,[cli,'review-business-status',...args],{input:JSON.stringify(input),encoding:'utf8',timeout:20000});
 const good=call(q,['--sha256',sha(q.current),'--previous-sha256',sha(q.previous)]);
 assert.equal(good.status,0,good.stderr);assert.deepEqual(JSON.parse(good.stdout),reviewBusinessStatus(q,{expectedSha256:sha(q.current),expectedPreviousSha256:sha(q.previous)}));
 const bad=call(q,['--sha256','0'.repeat(64)]);assert.equal(bad.status,1);assert.equal(bad.stdout,'');
 q.current.records[0]['PRIVATE-KEY']='PRIVATE-VALUE';
 const rejected=call(q);assert.equal(rejected.status,1);assert.equal(rejected.stdout,'');assert.ok(!rejected.stderr.includes('PRIVATE'));
});
