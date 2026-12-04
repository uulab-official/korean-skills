// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from 'node:fs';
import {realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
function fail(m){throw new Error(m)}
function object(v,k="input"){if(!v||typeof v!=="object"||Array.isArray(v))fail("Invalid object: "+k);return v}
function list(v,k,max=10000){if(!Array.isArray(v)||v.length>max)fail("Invalid array: "+k);return v}
function string(v,k,max=200){if(typeof v!=="string"||!v.trim()||v.length>max)fail("Invalid string: "+k);return v}
function id(v,k){if(typeof v!=="string"||! /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))fail("Invalid identifier: "+k);return v}
function int(v,k,min=Number.MIN_SAFE_INTEGER,max=Number.MAX_SAFE_INTEGER){if(!Number.isSafeInteger(v)||v<min||v>max)fail("Invalid integer: "+k);return BigInt(v)}
function number(v){if(v>BigInt(Number.MAX_SAFE_INTEGER)||v<BigInt(Number.MIN_SAFE_INTEGER))fail("Result outside safe integer range");return Number(v)}
function date(v,k){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith("0000"))fail("Invalid date: "+k);const t=new Date(v+"T00:00:00.000Z");if(!Number.isFinite(+t)||t.toISOString().slice(0,10)!==v)fail("Invalid date: "+k);return v}
function instant(v,k){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.test(v))fail("Expected ISO timestamp with explicit offset: "+k);date(v.slice(0,10),k);const d=new Date(v);if(!Number.isFinite(+d))fail("Invalid timestamp: "+k);return +d}
function unique(set,key,label){if(set.has(key))fail("Duplicate "+label);set.add(key)}
function pathLabel(v){if(typeof v!=="string"||v.length>200||! /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(v)||v.split("/").some(x=>x==="."||x===".."))fail("Expected synthetic relative file label");return v}
function checklist(x,keys){object(x);const rows=list(x.items,"items",keys.length),mapped=new Map();for(const row of rows){object(row);const key=id(row.key,"key");if(!keys.includes(key)||mapped.has(key))fail("Unknown or duplicate checklist key");if(!["unknown","issue","reviewed","not-applicable"].includes(row.status))fail("Invalid status");const evidence=row.evidenceRef==null?null:id(row.evidenceRef,"evidenceRef");if(["reviewed","not-applicable"].includes(row.status)&&evidence===null)fail("Reviewed or not-applicable requires a reference");mapped.set(key,{key,status:row.status,evidenceRef:evidence});}const items=keys.map(key=>mapped.get(key)??{key,status:"unknown",evidenceRef:null});const unresolved=items.filter(v=>v.status==="unknown"||v.status==="issue").map(v=>v.key);return {state:unresolved.length?"review-required":"evidence-recorded",items,unresolved,legalApproval:false};}
function audit(x){
 object(x);const rules=[["contact-field",/\b(?:email|phone(?:Number)?|mobile(?:Number)?|address|postalCode|birthDate|dateOfBirth)\b|휴대폰|이메일|생년월일|상세주소/i],["sensitive-identifier-field",/\b(?:residentRegistrationNumber|residentId|rrn|passportNumber|accountNumber|creditCardNumber|biometric|healthData)\b|주민등록번호|여권번호|계좌번호|생체정보/i],["tracking-sdk",/firebase\/analytics|@react-native-firebase\/analytics|posthog|mixpanel|amplitude|google-mobile-ads|facebook-sdk|appsflyer|adjust-sdk/i],["external-transfer-hint",/\b(?:fetch|axios\.(?:get|post|put|patch)|sendBeacon|XMLHttpRequest)\s*\(/i],["logging-hint",/\bconsole\.(?:log|debug|info|warn|error)\s*\(|\blogger\.(?:debug|info|warn|error)\s*\(/i],["storage-hint",/\b(?:localStorage|sessionStorage|AsyncStorage|SecureStore|indexedDB)\b/i]];
 const files=list(x.files,"files",200);if(!files.length)fail("No supplied files");const seen=new Set(),findings=[];let scannedLines=0,totalChars=0,matched=0;
 for(const f of files){object(f);const path=pathLabel(f.path);unique(seen,path,"file label");if(typeof f.content!=="string"||f.content.length>200000)fail("Invalid file content");totalChars+=f.content.length;if(totalChars>800000)fail("Total source exceeds limit");const lines=f.content.split(/\r\n|\n|\r/);scannedLines+=lines.length;for(let n=0;n<lines.length;n++)for(const [rule,pattern] of rules)if(pattern.test(lines[n])){matched++;if(findings.length<2000)findings.push({path,line:n+1,rule});}}
 return {mode:"lexical-hints-only",filesScanned:files.length,scannedLines,matchedHints:matched,truncated:matched>findings.length,findings,reviewRequired:true};
}
export const run=audit;
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){try{const raw=readFileSync(0,'utf8');if(raw.length>1000000)fail('Input too large');process.stdout.write(JSON.stringify(run(JSON.parse(raw)),null,2)+'\n');}catch(e){console.error(e instanceof SyntaxError?'Invalid JSON':e instanceof Error?e.message:'Invalid input');process.exitCode=1;}}
