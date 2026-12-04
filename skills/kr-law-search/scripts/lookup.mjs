// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from 'node:fs';
import {realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fail,object,exact,count,string,digits,date,array,requestJson,keyValue,noKeyEcho} from './transport.mjs';

const ENDPOINT='https://www.law.go.kr/DRF/lawSearch.do';
const SOURCE='https://open.law.go.kr/LSO/openApi/guideResult.do';
export function prepare(input){
 exact(input,['query','page','display']);
 const query=string(input.query,'law-name query',100);
 const page=input.page??1,display=input.display??20;
 if(!Number.isSafeInteger(page)||page<1||page>1000||!Number.isSafeInteger(display)||display<1||display>100)fail('Invalid page or display');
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
export async function lookup(input,{live=false,key,fetcher=globalThis.fetch,clock=()=>new Date()}={}){
 const params=prepare(input);
 if(!live)return {mode:'dry-run',host:'www.law.go.kr',operation:'law-name-search',page:params.page,display:params.display,networkCalled:false,source:SOURCE};
 const credential=keyValue(key,'LAW_API_OC');
 const url=new URL(ENDPOINT);
 for(const [k,v] of Object.entries({OC:credential,target:'law',type:'JSON',search:'1',query:params.query,page:String(params.page),display:String(params.display)}))url.searchParams.set(k,v);
 const result=normalize(await requestJson(url,{fetcher}),params);
 return noKeyEcho({mode:'live',source:SOURCE,checkedAt:clock().toISOString(),...result,selectionBasis:'promulgation-list',legalApplicabilityVerified:false},credential);
}
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
 try{
  const args=process.argv.slice(2);if(args.length!==1||!['--dry-run','--live'].includes(args[0]))fail('Use --dry-run or explicitly approved --live');
  const raw=readFileSync(0,'utf8');if(raw.length>20000)fail('Input too large');
  console.log(JSON.stringify(await lookup(JSON.parse(raw),{live:args[0]==='--live',key:process.env.LAW_API_OC}),null,2));
 }catch(e){console.error(e instanceof SyntaxError?'Invalid JSON':e instanceof Error?e.message:'Lookup failed');process.exitCode=1;}
}
