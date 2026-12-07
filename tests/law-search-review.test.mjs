import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {lawSearchReview} from '../scripts/law-search-review.mjs';
import {lookup} from '../skills/kr-law-search/scripts/lookup.mjs';
const root=new URL('../',import.meta.url),sample=()=>JSON.parse(readFileSync(new URL('examples/law/search-review.json',root),'utf8'));
const digest=v=>createHash('sha256').update(JSON.stringify(v),'utf8').digest('hex');
test('date review groups versions without automatically selecting a current or applicable law',()=>{
 const q=sample(),before=structuredClone(q),r=lawSearchReview(q);
 assert.deepEqual(r.summary,{recordCount:4,datesMissing:1,promulgationAfterAsOf:1,effectiveAfterAsOf:1,effectiveOnOrBeforeAsOf:1});
 assert.deepEqual(r.records.map(x=>x.dateState),['effective-on-or-before-as-of','effective-after-as-of','promulgation-after-as-of','dates-missing']);
 assert.deepEqual(r.lawGroups[0],{lawId:'000001',versionIds:['1001','1002'],selectionRequired:true});
 assert.equal(r.sourceResponseSha256,digest(q.lawResponse));assert.equal(r.sourcePageRange.allResultsReturned,true);
 assert.equal(r.networkCalled,false);assert.equal(r.sourceAuthenticityVerified,false);
 assert.equal(r.stableSnapshotVerified,false);assert.equal(r.legalApplicabilityVerified,false);
 assert.deepEqual(q,before);
 assert.equal(lawSearchReview(q,{expectedSha256:digest(q.lawResponse)}).expectedResponseSha256Matched,true);
 assert.throws(()=>lawSearchReview(q,{expectedSha256:'0'.repeat(64)}),/digest mismatch/);
 const filtered=lawSearchReview({...q,lawIds:['000001','999999']});
 assert.equal(filtered.summary.recordCount,2);assert.deepEqual(filtered.missingLawIds,['999999']);
 assert.throws(()=>lawSearchReview({...q,lawIds:['000001','000001']}));
});
test('single-page and explicitly incomplete search results retain their limitations',()=>{
 const q=sample(),source=q.lawResponse,p=source.pages[0];
 q.lawResponse={mode:source.mode,source:source.source,checkedAt:p.checkedAt,page:p.page,display:source.display,
  totalCount:p.totalCount,records:p.records,hasMore:p.hasMore,allResultsReturned:false,selectionBasis:source.selectionBasis,legalApplicabilityVerified:false};
 const r=lawSearchReview(q);assert.equal(r.summary.recordCount,2);
 assert.equal(r.sourcePageRange.hasMore,true);assert.equal(r.sourcePageRange.allResultsReturned,false);
 q.lawResponse.records=[];q.lawResponse.totalCount=0;q.lawResponse.hasMore=false;q.lawResponse.allResultsReturned=true;
 assert.equal(lawSearchReview(q).summary.recordCount,0);
});
test('metadata review rejects malformed, inconsistent and untrusted shape claims',()=>{
 for(const mutate of [
  q=>q.asOf='2026-02-30',q=>q.lawResponse.mode='dry-run',
  q=>q.lawResponse.source='https://elsewhere.example/',
  q=>q.lawResponse.pages.reverse(),q=>q.lawResponse.pages.pop(),
  q=>q.lawResponse.pages[1].totalCount++,q=>q.lawResponse.pages[1].records.pop(),
  q=>q.lawResponse.pages[1].records[0].versionId='1001',
  q=>q.lawResponse.pages[0].records[0].effectiveOn='2026-02-30',
  q=>q.lawResponse.pages[0].records[0].lawId='not-an-id',
  q=>q.lawResponse.pages[0].hasMore=false,q=>q.lawResponse.recordCount++,
  q=>q.lawResponse.allResultsReturned=false,q=>q.lawResponse.legalApplicabilityVerified=true,
  q=>q.lawResponse.stableSnapshotVerified=true,q=>q.lawResponse.checkedAt='2026-02-30T00:00:00.000Z'
 ]){const q=sample();mutate(q);assert.throws(()=>lawSearchReview(q));}
 assert.throws(()=>lawSearchReview(JSON.parse('{"asOf":"2026-01-01","lawResponse":{},"__proto__":{}}')));
});
test('mock official adapter output is accepted directly by the offline review',async()=>{
 const q={query:'합성 예제법',endPage:4,display:1};
 const lawResponse=await lookup(q,{live:true,key:'SYNTHETIC-KEY',clock:()=>new Date('2026-12-04T00:00:00Z'),pause:async()=>{},
  fetcher:async url=>{
   const page=Number(url.searchParams.get('page'));
   return new Response(JSON.stringify({LawSearch:{target:'law',totalCnt:'2',page:String(page),
    law:[{법령일련번호:String(page),법령ID:'000001',법령명한글:'합성 예제법',공포일자:'20260101',시행일자:page===1?'20260201':'20270101'}]}}));
  }});
 const r=lawSearchReview({asOf:'2026-12-04',lawResponse});
 assert.equal(r.summary.effectiveOnOrBeforeAsOf,1);assert.equal(r.summary.effectiveAfterAsOf,1);
 assert.deepEqual(r.sourcePageRange.returnedPages,[1,2]);assert.equal(r.sourcePageRange.endPage,4);
 assert.throws(()=>lawSearchReview({asOf:'2026-12-04',lawResponse:{mode:'dry-run'}}));
});
test('CLI reviews supplied metadata without credentials and rejects digest or structure errors',()=>{
 const cli=fileURLToPath(new URL('scripts/ks.mjs',root)),q=sample();
 const run=(input,args=[])=>spawnSync(process.execPath,[cli,'review-law-search',...args],{input:JSON.stringify(input),encoding:'utf8',timeout:20000});
 const good=run(q,['--sha256',digest(q.lawResponse)]);assert.equal(good.status,0,good.stderr);
 assert.deepEqual(JSON.parse(good.stdout),lawSearchReview(q,{expectedSha256:digest(q.lawResponse)}));
 const bad=run(q,['--sha256','0'.repeat(64)]);assert.equal(bad.status,1);assert.equal(bad.stdout,'');
 q.lawResponse['PRIVATE-KEY']='PRIVATE-VALUE';
 const rejected=run(q);assert.equal(rejected.status,1);assert.equal(rejected.stdout,'');assert.ok(!rejected.stderr.includes('PRIVATE'));
});
