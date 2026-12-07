// SPDX-License-Identifier: Apache-2.0
import {readSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fail,object,exact,count,string,digits,date,array,requestJson,keyValue,noKeyEcho,transportDiagnostic} from './transport.mjs';

const ENDPOINT='https://www.law.go.kr/DRF/lawSearch.do';
const SOURCE='https://open.law.go.kr/LSO/openApi/guideResult.do';
export function prepare(input){
 exact(input,['query','page','display','endPage']);
 const query=string(input.query,'law-name query',100);
 const page=input.page??1,display=input.display??20;
 if(!Number.isSafeInteger(page)||page<1||page>1000||!Number.isSafeInteger(display)||display<1||display>100)fail('Invalid page or display');
 if(Object.hasOwn(input,'endPage')){
  const endPage=input.endPage;
  if(!Number.isSafeInteger(endPage)||endPage<page||endPage>1000||endPage-page>=5)fail('Specify a range of 1–5 pages.');
  return {query,page,display,endPage};
 }
 return {query,page,display};
}
export function normalize(payload,params){
 const body=object(object(payload).LawSearch);
 if(body.target!=='law')fail('Unexpected official search target');
 const total=count(body.totalCnt,'totalCnt'),page=count(body.page,'page',1000);
 if(page!==params.page)fail('Unexpected response page');
 const entries=array(body.law,'law rows'),expected=Math.max(0,Math.min(params.display,total-(page-1)*params.display));
 if(entries.length!==expected)fail('Incomplete or unexpected result page');
 const seen=new Set(),records=entries.map(row=>{
  object(row);const versionId=digits(row['법령일련번호'],'law version ID');
  if(seen.has(versionId))fail('Duplicate law version');seen.add(versionId);
  return {versionId,lawId:digits(row['법령ID'],'law ID'),name:string(row['법령명한글'],'law name',300),abbreviation:string(row['법령약칭명'],'abbreviation',300,true),promulgatedOn:date(row['공포일자'],'promulgation date',true),effectiveOn:date(row['시행일자'],'effective date',true),ministry:string(row['소관부처명'],'ministry',200,true),lawType:string(row['법령구분명'],'law type',100,true),revisionType:string(row['제개정구분명'],'revision type',100,true)};
 });
 return {page,display:params.display,totalCount:total,records,hasMore:page*params.display<total,allResultsReturned:page===1&&entries.length===total};
}
async function lookupPage(params,credential,fetcher,clock){
 const url=new URL(ENDPOINT);
 for(const [k,v] of Object.entries({OC:credential,target:'law',type:'JSON',search:'1',query:params.query,page:String(params.page),display:String(params.display)}))url.searchParams.set(k,v);
 const result=normalize(await requestJson(url,{fetcher}),params);
 return noKeyEcho({mode:'live',source:SOURCE,checkedAt:clock().toISOString(),...result,selectionBasis:'promulgation-list',legalApplicabilityVerified:false},credential);
}
export async function lookup(input,{live=false,key,fetcher=globalThis.fetch,clock=()=>new Date(),
 pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 const params=prepare(input);
 if(!Object.hasOwn(params,'endPage')){
  if(!live)return {mode:'dry-run',host:'www.law.go.kr',operation:'law-name-search',page:params.page,display:params.display,networkCalled:false,source:SOURCE};
  return lookupPage(params,keyValue(key,'LAW_API_OC'),fetcher,clock);
 }
 const scope={startPage:params.page,endPage:params.endPage,display:params.display,
  maxRequestCount:params.endPage-params.page+1};
 if(!live)return {mode:'dry-run',host:'www.law.go.kr',operation:'law-name-search-range',...scope,
  pages:Array.from({length:scope.maxRequestCount},(_,i)=>params.page+i),networkCalled:false,source:SOURCE};
 const credential=keyValue(key,'LAW_API_OC'),pages=[],seen=new Set();
 let totalCount=null,hasMore=false;
 for(let page=params.page;page<=params.endPage;page++){
  if(pages.length)await pause(250);
  const result=await lookupPage({...params,page},credential,fetcher,clock);
  if(totalCount!==null&&result.totalCount!==totalCount)fail('Law search count changed during range lookup.');
  totalCount=result.totalCount;hasMore=result.hasMore;
  for(const row of result.records){
   if(seen.has(row.versionId))fail('Duplicate law version across pages.');
   seen.add(row.versionId);
  }
  pages.push({page,checkedAt:result.checkedAt,totalCount:result.totalCount,records:result.records,hasMore:result.hasMore});
  if(!hasMore)break;
 }
 return noKeyEcho({mode:'live',operation:'law-name-search-range',source:SOURCE,checkedAt:clock().toISOString(),
  ...scope,totalCount,pages,requestCount:pages.length,recordCount:seen.size,hasMore,
  allResultsReturned:scope.startPage===1&&seen.size===totalCount&&!hasMore,
  selectionBasis:'promulgation-list',legalApplicabilityVerified:false,
  stableSnapshotVerified:false},credential);
}
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
 // Generated CLI boundary; do not hand-edit. See scripts/sync-standalone.mjs in the source checkout.
 const errors=new WeakSet();
 function stop(code,message){const e=new Error(code+': '+message);errors.add(e);throw e;}
 function readInput(){
  const chunks=[],buf=Buffer.alloc(8192);let size=0;
  for(;;){let n;try{n=readSync(0,buf,0,Math.min(buf.length,20001-size),null);}catch{stop('KS_INPUT_IO','Could not read stdin.');}if(!n)break;size+=n;if(size>20000)stop('KS_INPUT_LIMIT','JSON exceeds 20000 UTF-8 bytes.');chunks.push(Buffer.from(buf.subarray(0,n)));}
  let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));}catch{stop('KS_INVALID_UTF8','Input must be valid UTF-8.');}
  let value;try{value=JSON.parse(raw);}catch{stop('KS_INVALID_JSON','Input must be valid JSON.');}
  if(!value||typeof value!=='object'||Array.isArray(value))stop('KS_INPUT_STRUCTURE','Expected a JSON object.');
  const stack=[[value,0]];let count=0;
  while(stack.length){const [v,depth]=stack.pop();if(++count>100000||depth>28)stop('KS_INPUT_STRUCTURE','JSON tree exceeds limits.');if(typeof v==='number'&&!Number.isFinite(v))stop('KS_INPUT_STRUCTURE','Non-finite number.');if(v&&typeof v==='object'){for(const k of Object.keys(v)){if(k==='__proto__'||k==='prototype'||k==='constructor')stop('KS_INPUT_STRUCTURE','Reserved property name.');stack.push([v[k],depth+1]);if(stack.length>100000)stop('KS_INPUT_STRUCTURE','JSON tree exceeds limits.');}}}
  return value;
 }
 try{
  const args=process.argv.slice(2);if(args.length!==1||!['--dry-run','--live'].includes(args[0]))stop('KS_USAGE','Use --dry-run or explicitly approved --live.');
  const input=readInput();
  const result=await lookup(input,{live:args[0]==='--live',key:process.env.LAW_API_OC});
  const output=JSON.stringify(result,null,2)+'\n';
  if(Buffer.byteLength(output,'utf8')>8388608)stop('KS_OUTPUT_LIMIT','JSON result exceeds 8 MiB.');
  process.stdout.write(output);
 }catch(e){console.error(errors.has(e)?e.message:transportDiagnostic(e)??'KS_INVALID_INPUT: Operation failed. Review the input, documented limits and required configuration.');process.exitCode=1;}
}
