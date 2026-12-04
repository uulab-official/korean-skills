import test from 'node:test';
import assert from 'node:assert/strict';
import {lookup as law,normalize as normalizeLaw,prepare as prepareLaw} from '../skills/kr-law-search/scripts/lookup.mjs';
import {lookup as holiday,normalize as normalizeHoliday,prepare as prepareHoliday} from '../skills/kr-public-holidays/scripts/lookup.mjs';

const lawRow={법령일련번호:'123456',법령ID:'000001',법령명한글:'합성 예제법',법령약칭명:'예제법',공포일자:'20260101',시행일자:'20270101',소관부처명:'예제기관',법령구분명:'법률',제개정구분명:'일부개정'};
const lawResponse=(rows,total=rows.length,page=1)=>({LawSearch:{target:'law',totalCnt:String(total),page:String(page),law:rows}});
const restRow={locdate:20261225,dateName:'합성 휴일',seq:1,dateKind:'01',isHoliday:'Y'};
const restResponse=(items,total)=>({response:{header:{resultCode:'00'},body:{pageNo:1,totalCount:total,items}}});
const clock=()=>new Date('2026-12-04T00:00:00Z');
test('official adapters default to dry-run and do not call network',async()=>{
 for(const [fn,input,host] of [[law,{query:'예제법'},'www.law.go.kr'],[holiday,{year:2026,month:12},'apis.data.go.kr']]){
  const result=await fn(input,{fetcher:()=>{throw Error('unexpected call');}});
  assert.equal(result.networkCalled,false);assert.equal(result.host,host);
  await assert.rejects(fn(input,{live:true}),/Set /);
 }
});
test('law request is fixed HTTPS and paginated, future effective dates retained',async()=>{
 const result=await law({query:'합성 예제법',page:2,display:1},{live:true,key:'test+key=',clock,fetcher:async(url,options)=>{
  assert.equal(url.origin,'https://www.law.go.kr');assert.equal(url.pathname,'/DRF/lawSearch.do');
  assert.equal(url.searchParams.get('OC'),'test+key=');assert.equal(url.searchParams.get('query'),'합성 예제법');assert.equal(url.searchParams.get('page'),'2');assert.equal(url.searchParams.get('target'),'law');assert.equal(options.redirect,'error');
  return new Response(JSON.stringify(lawResponse(lawRow,3,2)));
 }});
 assert.equal(result.records[0].effectiveOn,'2027-01-01');assert.equal(result.hasMore,true);assert.equal(result.allResultsReturned,false);assert.equal(result.legalApplicabilityVerified,false);assert.ok(!JSON.stringify(result).includes('test+key'));
});
test('law rejects incomplete pages, duplicates and unexpected targets',()=>{
 const p=prepareLaw({query:'예제법',display:2});
 assert.throws(()=>normalizeLaw(lawResponse([lawRow],2),p));assert.throws(()=>normalizeLaw(lawResponse([lawRow,lawRow],2),p));
 assert.throws(()=>prepareLaw({query:'예제',page:0}));assert.throws(()=>normalizeLaw({LawSearch:{target:'wrong',totalCnt:0,page:1}},p));
 assert.deepEqual(normalizeLaw(lawResponse([],0),p).records,[]);
});
test('holiday request uses fixed endpoint, explicit month and key encoding',async()=>{
 const second={...restRow,seq:2,dateName:'같은 날 두 번째 이벤트'};
 const result=await holiday({year:2026,month:12},{live:true,key:'test+key=',clock,fetcher:async(url,options)=>{
  assert.equal(url.origin,'https://apis.data.go.kr');assert.ok(url.pathname.endsWith('/getRestDeInfo'));
  assert.equal(url.searchParams.get('solYear'),'2026');assert.equal(url.searchParams.get('solMonth'),'12');
  assert.equal(url.searchParams.get('serviceKey'),'test+key=');assert.equal(url.searchParams.get('_type'),'json');assert.equal(options.redirect,'error');
  return new Response(JSON.stringify(restResponse({item:[restRow,second]},2)));
 }});
 assert.equal(result.records.length,2);assert.deepEqual(result.publicHolidayDates,['2026-12-25']);assert.equal(result.calendarCoverageVerified,false);assert.equal(result.legalDeadlineDetermined,false);
 assert.ok(!JSON.stringify(result).includes('test+key'));
});
test('holiday single item, empty month, incomplete response and invalid dates',()=>{
 const p=prepareHoliday({year:2026,month:12});
 assert.equal(normalizeHoliday(restResponse({item:restRow},1),p).records.length,1);
 assert.deepEqual(normalizeHoliday(restResponse('',0),p).publicHolidayDates,[]);
 assert.throws(()=>normalizeHoliday(restResponse({item:restRow},2),p));
 assert.throws(()=>normalizeHoliday(restResponse({item:{...restRow,locdate:20261125}},1),p));
 assert.throws(()=>normalizeHoliday(restResponse({item:{...restRow,locdate:20261232}},1),p));
 assert.throws(()=>normalizeHoliday(restResponse({item:{...restRow,isHoliday:'?'}},1),p));
});
test('transport rejects non-JSON, oversized data, redirects and hides credential-bearing errors',async()=>{
 for(const fetcher of [()=>{throw Error('private-token-123');},async()=>new Response('<xml/>'),async()=>new Response('x'.repeat(1500001)),async()=>new Response('',{status:302})]){
  await assert.rejects(law({query:'예제법'},{live:true,key:'private-token-123',fetcher}),e=>!e.message.includes('private-token-123'));
 }
});
