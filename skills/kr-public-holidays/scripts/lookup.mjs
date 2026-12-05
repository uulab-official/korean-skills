// SPDX-License-Identifier: Apache-2.0
import {readSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fail,object,exact,count,string,digits,date,array,requestJson,keyValue,noKeyEcho} from './transport.mjs';

const ENDPOINT='https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo';
const SOURCE='https://www.data.go.kr/data/15012690/openapi.do';
export function prepare(input){
 exact(input,['year','month']);const {year,month}=input;
 if(!Number.isSafeInteger(year)||year<1900||year>2100||!Number.isSafeInteger(month)||month<1||month>12)fail('Specify year 1900–2100 and month 1–12');
 return {year,month,yearMonth:String(year)+'-'+String(month).padStart(2,'0')};
}
export function normalize(payload,params){
 const response=object(object(payload).response),header=object(response.header);
 if(!['00','0',0].includes(header.resultCode))fail('Official holiday API reported an error');
 const body=object(response.body),total=count(body.totalCount,'totalCount',100);
 if(count(body.pageNo,'pageNo',100)!==1)fail('Unexpected holiday result page');
 let raw=body.items;
 if(raw!=null&&raw!==''&&typeof raw==='object'&&!Array.isArray(raw))raw=raw.item;
 const entries=array(raw,'holiday rows');if(entries.length!==total)fail('Incomplete holiday month');
 const seen=new Set(),records=entries.map(row=>{
  object(row);const day=date(row.locdate,'holiday date');
  if(!day.startsWith(params.yearMonth+'-'))fail('Holiday date outside requested month');
  const name=string(row.dateName,'holiday name',200),sequence=digits(row.seq,'sequence',8,true),kind=digits(row.dateKind,'date kind',4,true);
  if(!['Y','N'].includes(row.isHoliday))fail('Invalid holiday flag');
  const identity=JSON.stringify([day,sequence,name,kind]);if(seen.has(identity))fail('Duplicate holiday record');seen.add(identity);
  return {date:day,name,sequence,kind,isPublicHoliday:row.isHoliday==='Y'};
 }).sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name));
 const publicHolidayDates=[...new Set(records.filter(r=>r.isPublicHoliday).map(r=>r.date))];
 return {year:params.year,month:params.month,totalCount:total,records,publicHolidayDates,responseComplete:true,calendarCoverageVerified:false};
}
export async function lookup(input,{live=false,key,fetcher=globalThis.fetch,clock=()=>new Date()}={}){
 const params=prepare(input);
 if(!live)return {mode:'dry-run',host:'apis.data.go.kr',operation:'public-holidays',year:params.year,month:params.month,networkCalled:false,source:SOURCE};
 const credential=keyValue(key,'KASI_SERVICE_KEY'),url=new URL(ENDPOINT);
 for(const [k,v] of Object.entries({serviceKey:credential,solYear:String(params.year),solMonth:String(params.month).padStart(2,'0'),pageNo:'1',numOfRows:'100',_type:'json'}))url.searchParams.set(k,v);
 const result=normalize(await requestJson(url,{fetcher}),params);
 return noKeyEcho({mode:'live',source:SOURCE,checkedAt:clock().toISOString(),...result,legalDeadlineDetermined:false},credential);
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
  const result=await lookup(input,{live:args[0]==='--live',key:process.env.KASI_SERVICE_KEY});
  const output=JSON.stringify(result,null,2)+'\n';
  if(Buffer.byteLength(output,'utf8')>8388608)stop('KS_OUTPUT_LIMIT','JSON result exceeds 8 MiB.');
  process.stdout.write(output);
 }catch(e){console.error(errors.has(e)?e.message:'KS_INVALID_INPUT: Operation failed. Review the input, documented limits and required configuration.');process.exitCode=1;}
}
