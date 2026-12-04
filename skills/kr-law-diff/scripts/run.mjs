// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from 'node:fs';
import {realpathSync} from 'node:fs';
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
function lawDiff(x){
 obj(x);const base=date(x.beforeDate,"beforeDate"),next=date(x.afterDate,"afterDate");if(next<base)fail("Date order reversed");
 function map(items){const m=new Map();for(const row of arr(items,"clauses",300)){obj(row);const key=id(row.id,"id");if(m.has(key))fail("Duplicate clause identifier");m.set(key,textValue(row.text,"clause text",5000));}return m;}
 const a=map(x.before),b=map(x.after);if(a.size===0&&b.size===0)fail("No supplied clauses");const order=[...new Set([...a.keys(),...b.keys()])];const rows=order.map(id=>({id,status:!a.has(id)?"added":!b.has(id)?"removed":a.get(id)===b.get(id)?"unchanged":"changed",before:a.get(id)??null,after:b.get(id)??null}));return {beforeDate:base,afterDate:next,rows,sourceVerified:false,legalEffectDetermined:false};
}
export const run=lawDiff;
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){try{const raw=readFileSync(0,'utf8');if(raw.length>1000000)fail('Input too large');process.stdout.write(JSON.stringify(run(JSON.parse(raw)),null,2)+'\n');}catch(e){console.error(e instanceof SyntaxError?'Invalid JSON':e instanceof Error?e.message:'Invalid input');process.exitCode=1;}}
