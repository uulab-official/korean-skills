// SPDX-License-Identifier: Apache-2.0
import {readSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
function fail(message){throw new Error(message)}
function obj(v){if(!v||typeof v!=="object"||Array.isArray(v))fail("Expected object");return v}
function arr(v,key,max=1000){if(!Array.isArray(v)||v.length>max)fail("Invalid array: "+key);return v}
function textValue(v,key,max=500){if(typeof v!=="string"||!v.trim()||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))fail("Invalid text: "+key);return v.trim()}
function id(v,key){if(typeof v!=="string"||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))fail("Invalid identifier: "+key);return v}
function time(v,key){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.test(v))fail("Invalid timestamp: "+key);const d=new Date(v.slice(0,10)+"T00:00:00Z");if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v.slice(0,10)||!Number.isFinite(Date.parse(v)))fail("Invalid timestamp: "+key);return Date.parse(v)}
function date(v,key){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith("0000"))fail("Invalid date: "+key);const t=new Date(v+"T00:00:00Z");if(!Number.isFinite(+t)||t.toISOString().slice(0,10)!==v)fail("Invalid date: "+key);return v}
function escapeMd(v){return v.replace(/[\\`*_[\]<>#|~!]/g,"\\$&").replace(/\r\n|\r|\n/g," ")}
function html(v){return v.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function privacy(x){
 obj(x);const service=textValue(x.service,"service",100),controller=textValue(x.controller,"controller",100),asOf=date(x.asOf,"asOf");
 const seen=new Set(),rows=arr(x.processing,"processing",100).map((r,i)=>{obj(r);const key=id(r.ref,"ref");if(seen.has(key))fail("Duplicate processing reference");seen.add(key);return {ref:key,purpose:textValue(r.purpose,"purpose"),items:arr(r.items,"items",30).map(v=>textValue(v,"item",100)),retention:r.retention==null?null:textValue(r.retention,"retention"),basis:r.basis==null?null:textValue(r.basis,"basis"),evidenceRef:r.evidenceRef==null?null:id(r.evidenceRef,"evidenceRef")};});
 const missing=[];if(!rows.length)missing.push("processing-inventory");for(const r of rows){if(!r.items.length)missing.push(r.ref+":items");if(r.retention===null)missing.push(r.ref+":retention");if(r.basis===null)missing.push(r.ref+":basis");if(!r.evidenceRef)missing.push(r.ref+":evidence");}
 const sections=[["transfer","제3자 제공 및 국외 이전"],["processors","처리 위탁"],["rights","정보주체 권리 및 행사 방법"],["deletion","파기 및 보존 절차"],["security","안전성 확보조치"],["children","아동 및 연령 관련 처리"],["contact","개인정보 문의 및 담당자"],["tracking","행태정보·자동 수집 및 자동화 결정"]];
 const lines=["# "+escapeMd(service)+" 개인정보처리방침 검토용 초안","","운영 주체: "+escapeMd(controller),"작성 기준일: "+asOf,"","**게시 금지: 실제 처리 현황과 적용 법령 검토 전 초안입니다.**","","## 처리 목적·항목·보유기간·근거","","| 목적 | 항목 | 보유기간 | 처리 근거 | 증빙 |","|---|---|---|---|---|"];
 for(const r of rows)lines.push("| "+[r.purpose,r.items.join(", ")||"확인 필요",r.retention??"확인 필요",r.basis??"확인 필요",r.evidenceRef??"확인 필요"].map(escapeMd).join(" | ")+" |");
 if(!rows.length)lines.push("| 확인 필요 | 확인 필요 | 확인 필요 | 확인 필요 | 확인 필요 |");
 for(const [key,label] of sections){const v=x[key];if(v==null){missing.push(key);lines.push("","## "+label,"","확인 필요 — 실제 현황 및 적용 기준 검토.");}else lines.push("","## "+label,"",escapeMd(textValue(v,key,3000)));}
 return {markdown:lines.join("\n")+"\n",missing,publicationReady:false,legalReviewRequired:true};
}
export const run=privacy;
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
 // Generated CLI boundary; do not hand-edit. See scripts/sync-standalone.mjs in the source checkout.
 const errors=new WeakSet();
 function stop(code,message){const e=new Error(code+': '+message);errors.add(e);throw e;}
 function readInput(){
  const chunks=[],buf=Buffer.alloc(8192);let size=0;
  for(;;){let n;try{n=readSync(0,buf,0,Math.min(buf.length,1000001-size),null);}catch{stop('KS_INPUT_IO','Could not read stdin.');}if(!n)break;size+=n;if(size>1000000)stop('KS_INPUT_LIMIT','JSON exceeds 1000000 UTF-8 bytes.');chunks.push(Buffer.from(buf.subarray(0,n)));}
  let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));}catch{stop('KS_INVALID_UTF8','Input must be valid UTF-8.');}
  let value;try{value=JSON.parse(raw);}catch{stop('KS_INVALID_JSON','Input must be valid JSON.');}
  if(!value||typeof value!=='object'||Array.isArray(value))stop('KS_INPUT_STRUCTURE','Expected a JSON object.');
  const stack=[[value,0]];let count=0;
  while(stack.length){const [v,depth]=stack.pop();if(++count>100000||depth>28)stop('KS_INPUT_STRUCTURE','JSON tree exceeds limits.');if(typeof v==='number'&&!Number.isFinite(v))stop('KS_INPUT_STRUCTURE','Non-finite number.');if(v&&typeof v==='object'){for(const k of Object.keys(v)){if(k==='__proto__'||k==='prototype'||k==='constructor')stop('KS_INPUT_STRUCTURE','Reserved property name.');stack.push([v[k],depth+1]);if(stack.length>100000)stop('KS_INPUT_STRUCTURE','JSON tree exceeds limits.');}}}
  return value;
 }
 try{
  if(process.argv.length!==2)stop('KS_USAGE','Provide a JSON object on stdin; see the skill guide.');
  const result=run(readInput());
  const output=JSON.stringify(result,null,2)+'\n';
  if(Buffer.byteLength(output,'utf8')>8388608)stop('KS_OUTPUT_LIMIT','JSON result exceeds 8 MiB.');
  process.stdout.write(output);
 }catch(e){console.error(errors.has(e)?e.message:'KS_INVALID_INPUT: Operation failed. Review the input, documented limits and required configuration.');process.exitCode=1;}
}
