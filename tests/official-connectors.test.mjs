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

test('all three standalone adapters share the same transport source',async()=>{
 const {readFileSync}=await import('node:fs');
 const root=new URL('../',import.meta.url);
 const canonical=readFileSync(new URL('scripts/official-transport.mjs',root),'utf8').replace(/\r\n/g,'\n');
 for(const name of ['kr-business-status','kr-law-search','kr-public-holidays']){
  assert.equal(readFileSync(new URL('skills/'+name+'/scripts/transport.mjs',root),'utf8').replace(/\r\n/g,'\n'),canonical);
 }
});
test('official transport reports safe rate-limit, access, temporary failure and redirect diagnostics without retry',async()=>{
 const {lookup:nts}=await import('../skills/kr-business-status/scripts/status.mjs');
 for(const [fn,input] of [[law,{query:'예제법'}],[holiday,{year:2026,month:12}],[nts,{businessNumbers:['0000000000']}]]){
  for(const [status,code] of [[429,'KS_API_RATE_LIMIT'],[403,'KS_API_AUTH'],[503,'KS_API_UNAVAILABLE'],[302,'KS_API_REDIRECT']]){
   let calls=0;
   await assert.rejects(fn(input,{live:true,key:'PRIVATE-KEY',fetcher:async(url,options)=>{
    calls++;assert.equal(options.credentials,'omit');assert.equal(options.cache,'no-store');
    return new Response('PRIVATE-KEY',{status,headers:{'retry-after':'45','location':'https://private.example/'}});
   }}),e=>e.code===code&&!e.message.includes('PRIVATE-KEY')&&!e.message.includes('private.example')&&
    ([429,503].includes(status)?e.retryAfterSeconds===45:e.retryAfterSeconds===undefined));
   assert.equal(calls,1);
  }
  await assert.rejects(fn(input,{live:true,key:'PRIVATE-KEY',fetcher:async()=>new Response('',{status:429,headers:{'retry-after':'PRIVATE-KEY'}})}),
   e=>e.code==='KS_API_RATE_LIMIT'&&e.retryAfterSeconds===undefined&&!e.message.includes('PRIVATE-KEY'));
 }
});
test('transport bounds headers, streaming JSON, tree depth, UTF-8 and the entire request lifecycle',async()=>{
 const {requestJson}=await import('../scripts/official-transport.mjs');
 const url=new URL('https://www.law.go.kr/DRF/lawSearch.do?OC=PRIVATE-KEY');
 const run=(fetcher,options={})=>requestJson(url,{fetcher,...options});
 for(const [body,code] of [
  ['{"x":1e999}','KS_API_JSON'],['{"constructor":{}}','KS_API_JSON'],
  ['{"x":'+'['.repeat(31)+'0'+']'.repeat(31)+'}','KS_API_JSON'],
  [new Uint8Array([0xc3,0x28]),'KS_API_JSON']
 ])await assert.rejects(run(async()=>new Response(body)),e=>e.code===code);
 let cancelled=false;
 const oversized=new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(51));},cancel(){cancelled=true;}}));
 await assert.rejects(run(async()=>oversized,{maxBytes:50}),e=>e.code==='KS_API_SIZE');
 assert.equal(cancelled,true);
 let headerCancelled=false;
 const bigHeader=new Response(new ReadableStream({cancel(){headerCancelled=true;}}),{headers:{'content-length':'51'}});
 await assert.rejects(run(async()=>bigHeader,{maxBytes:50}),e=>e.code==='KS_API_SIZE');
 assert.equal(headerCancelled,true);
 let signal;
 await assert.rejects(run((_,opts)=>{signal=opts.signal;return new Promise(()=>{});},{timeoutMs:15}),e=>e.code==='KS_API_TIMEOUT');
 assert.equal(signal.aborted,true);
 let stalledCancelled=false;
 await assert.rejects(run(async()=>new Response(new ReadableStream({cancel(){stalledCancelled=true;}})),{timeoutMs:15}),e=>e.code==='KS_API_TIMEOUT');
 assert.equal(stalledCancelled,true);
 await assert.rejects(requestJson(new URL('https://example.com/'),{fetcher:()=>assert.fail('must not call')}));
});
test('NTS exact input and credential handling reject unexpected fields, controls and reflected secrets',async()=>{
 const {lookup:nts,prepare}=await import('../skills/kr-business-status/scripts/status.mjs');
 assert.throws(()=>prepare({businessNumbers:['0000000000'],extra:true}));
 await assert.rejects(nts({businessNumbers:['0000000000']},{live:true,key:'bad key',fetcher:()=>assert.fail('must not call')}),/NTS_SERVICE_KEY/);
 // The key is never returned even if an upstream result repeats it as a code.
 await assert.rejects(nts({businessNumbers:['0000000000']},{live:true,key:'123456',clock,fetcher:async()=>new Response(JSON.stringify({status_code:'OK',data:[{b_no:'0000000000',b_stt_cd:'123456'}]}))}),e=>!e.message.includes('123456'));
 await assert.rejects(law({query:'예제법'},{live:true,key:'private"key',clock,fetcher:async()=>new Response(JSON.stringify(lawResponse([{...lawRow,법령명한글:'private"key'}])))}),e=>!e.message.includes('private'));
});
test('holiday range dry-run describes every month, caps requests and never calls network',async()=>{
 const q={startMonth:'2026-11',endMonth:'2027-02'};
 const result=await holiday(q,{fetcher:()=>assert.fail('must not call')});
 assert.equal(result.requestCount,4);assert.equal(result.networkCalled,false);
 assert.deepEqual(result.months,['2026-11','2026-12','2027-01','2027-02']);
 assert.equal(prepareHoliday({startMonth:'2026-01',endMonth:'2026-12'}).months.length,12);
 for(const invalid of [
  {startMonth:'2026-01',endMonth:'2027-01'},{startMonth:'2026-12',endMonth:'2026-01'},
  {startMonth:'2026-1',endMonth:'2026-02'},{startMonth:'1899-12',endMonth:'1900-01'},
  {startMonth:'2026-01'},{year:2026,month:1,startMonth:'2026-01',endMonth:'2026-02'}
 ])assert.throws(()=>prepareHoliday(invalid));
});
test('holiday range requests are sequential, complete and bounded; first failure stops the range',async()=>{
 const q={startMonth:'2026-12',endMonth:'2027-02'},calls=[],pauses=[];
 const fetcher=async(url)=>{
  const month=url.searchParams.get('solYear')+url.searchParams.get('solMonth');calls.push(month);
  const rows=month==='202701'?[]:[{...restRow,locdate:Number(month+'25')}];
  return new Response(JSON.stringify(restResponse({item:rows},rows.length)));
 };
 const result=await holiday(q,{live:true,key:'PRIVATE-KEY',fetcher,clock,pause:async ms=>pauses.push(ms)});
 assert.deepEqual(calls,['202612','202701','202702']);assert.deepEqual(pauses,[250,250]);
 assert.deepEqual(result.publicHolidayDates,['2026-12-25','2027-02-25']);
 assert.equal(result.months.length,3);assert.equal(result.months[1].totalCount,0);
 assert.equal(result.responseComplete,true);assert.equal(result.calendarCoverageVerified,false);
 assert.equal(result.legalDeadlineDetermined,false);assert.ok(!JSON.stringify(result).includes('PRIVATE-KEY'));
 calls.length=0;pauses.length=0;
 await assert.rejects(holiday(q,{live:true,key:'PRIVATE-KEY',clock,pause:async ms=>pauses.push(ms),
  fetcher:async(url)=>{if(calls.length===1){calls.push('failure');return new Response('',{status:429});}return fetcher(url);}
 }),e=>e.code==='KS_API_RATE_LIMIT');
 assert.deepEqual(calls,['202612','failure']);assert.deepEqual(pauses,[250]);
});

test('law search range dry-run exposes the approved page limit without network or query echo',async()=>{
 const result=await law({query:'PRIVATE-QUERY',page:2,endPage:6,display:100},{fetcher:()=>assert.fail('must not call')});
 assert.deepEqual(result.pages,[2,3,4,5,6]);assert.equal(result.maxRequestCount,5);
 assert.equal(result.networkCalled,false);assert.ok(!JSON.stringify(result).includes('PRIVATE-QUERY'));
 for(const input of [{query:'예제',endPage:6},{query:'예제',page:3,endPage:2},{query:'예제',page:999,endPage:1001},{query:'예제',endPage:null}])
  assert.throws(()=>prepareLaw(input));
});
test('law range is bounded, sequential and stops at the final available page',async()=>{
 const calls=[],pauses=[];
 const r=await law({query:'예제',endPage:5,display:1},{live:true,key:'PRIVATE-KEY',clock,
  pause:async ms=>pauses.push(ms),fetcher:async url=>{
   const page=Number(url.searchParams.get('page'));calls.push(page);
   return new Response(JSON.stringify(lawResponse([{...lawRow,법령일련번호:String(page)}],3,page)));
  }});
 assert.deepEqual(calls,[1,2,3]);assert.deepEqual(pauses,[250,250]);
 assert.equal(r.requestCount,3);assert.equal(r.recordCount,3);assert.equal(r.allResultsReturned,true);
 assert.equal(r.stableSnapshotVerified,false);assert.equal(r.legalApplicabilityVerified,false);
 assert.ok(!JSON.stringify(r).includes('PRIVATE-KEY'));
});
test('law range rejects changing counts, duplicate versions, and transport failure without partial success or retry',async()=>{
 for(const kind of ['count','duplicate','rate-limit']){
  const calls=[];
  await assert.rejects(law({query:'예제',endPage:3,display:1},{live:true,key:'PRIVATE-KEY',clock,pause:async()=>{},
   fetcher:async url=>{
    const page=Number(url.searchParams.get('page'));calls.push(page);
    if(page===2&&kind==='rate-limit')return new Response('',{status:429});
    const total=page===2&&kind==='count'?4:3;
    const id=page===2&&kind==='duplicate'?'1':String(page);
    return new Response(JSON.stringify(lawResponse([{...lawRow,법령일련번호:id}],total,page)));
   }}));
  assert.deepEqual(calls,[1,2]);
 }
});
