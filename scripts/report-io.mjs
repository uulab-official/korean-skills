// SPDX-License-Identifier: Apache-2.0
// Explicit local output path only. No filesystem operation is exposed via MCP.
import {mkdirSync,writeFileSync,lstatSync,realpathSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {resolve,dirname,basename,join,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {homedir} from 'node:os';
import {createHash} from 'node:crypto';
import {reportTypes,buildReport,reportFiles} from './reports.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const MAX_FILE=4*1024*1024,MAX_TOTAL=16*1024*1024;
const fail=m=>{throw new Error(m);};
const within=(base,path)=>{const rel=relative(base,path);return rel===''||(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep));};
function regular(path){const st=lstatSync(path);if(!st.isFile()||st.isSymbolicLink()||st.size>MAX_FILE)fail('Invalid report file');const bytes=readFileSync(path);if(bytes.length>MAX_FILE)fail('Report file exceeds limit');return bytes;}
function directory(path){const st=lstatSync(path);if(!st.isDirectory()||st.isSymbolicLink())fail('Expected a regular report directory');return realpathSync(path);}
function expected(type,r){
 const names=['report.json','report.md','report.html','evidence.csv','sources.csv'];
 if(type==='seller-review'){names.push('products.csv');if(r.result?.settlement)names.push('settlement.csv');if(r.result?.portfolio){names.push('portfolio.csv');if(r.result.portfolio.goalPlans)names.push('portfolio-goals.csv');if(r.result.portfolio.scenarios?.some(s=>s.sensitivity))names.push('portfolio-sensitivity.csv','portfolio-overrides.csv');}}
 else if(type==='launch-review'){names.push('checklist.csv');if(r.result?.privacy)names.push('privacy-hints.csv');}
 else if(type==='calendar-review')names.push('schedule.csv','schedule.ics');
 else if(type==='hr-review'){names.push("hr-summary.csv","leave-grants.csv","leave-events.csv","severance-estimates.csv");if(r.result?.payrollReview)names.push("payroll-summary.csv","payroll-lines.csv");if(r.result?.attendanceReview)names.push("attendance-days.csv","attendance-pay.csv");}
 else if(type==='tax-prep-review'){names.push("tax-summary.csv","tax-monthly.csv","tax-records.csv","tax-shared-evidence.csv");if(r.result?.vatReview)names.push("vat-monthly.csv","vat-documents.csv");if(r.result?.cashReview)names.push("cash-accounts.csv","cash-transactions.csv","cash-ledger.csv","cash-transfers.csv");}
 else if(type==='pii-access-review')names.push("access-summary.csv","access-cases.csv","access-mismatches.csv");
 else fail('Unknown report type');
 return names.sort();
}
const allowed=new Set(['report.json','report.md','report.html','evidence.csv','sources.csv','products.csv','settlement.csv','portfolio.csv','portfolio-goals.csv','portfolio-sensitivity.csv','portfolio-overrides.csv','checklist.csv','privacy-hints.csv','schedule.csv','schedule.ics','manifest.json',"hr-summary.csv","leave-grants.csv","leave-events.csv","severance-estimates.csv","payroll-summary.csv","payroll-lines.csv","attendance-days.csv","attendance-pay.csv","tax-summary.csv","tax-monthly.csv","tax-records.csv","tax-shared-evidence.csv","vat-monthly.csv","vat-documents.csv","cash-accounts.csv","cash-transactions.csv","cash-ledger.csv","cash-transfers.csv","access-summary.csv","access-cases.csv","access-mismatches.csv"]);
export function writeReport(destination,files){
 if(typeof destination!=='string'||!destination.trim())fail('Explicit output directory required');
 const full=resolve(destination),parent=directory(dirname(full)),target=join(parent,basename(full)),repository=realpathSync(root);
 if(within(repository,target)||within(target,repository)||target===homedir()||target===dirname(target))fail('Choose a dedicated new report directory outside the source checkout');
 if(!(files instanceof Map)||!files.has('manifest.json')||[...files.keys()].some(name=>!allowed.has(name)))fail('Invalid report file set');
 let size=0;for(const text of files.values()){if(typeof text!=='string')fail('Invalid report text');const n=Buffer.byteLength(text,'utf8');if(n>MAX_FILE||(size+=n)>MAX_TOTAL)fail('Report exceeds size limit');}
 mkdirSync(target,{mode:0o700}); // exclusive; existing directories are never modified
 try{
  for(const [name,text] of files)writeFileSync(join(target,name),text,{encoding:'utf8',flag:'wx',mode:0o600});
  return verifyReport(target);
 }catch(e){rmSync(target,{recursive:true,force:true});throw e;}
}
export function verifyReport(path){
 const base=directory(resolve(path)),manifest=JSON.parse(regular(join(base,'manifest.json')).toString('utf8'));
 if(manifest?.schemaVersion!==1||!reportTypes.includes(manifest.reportType)||typeof manifest.version!=='string'||!/^\d+\.\d+\.\d+$/.test(manifest.version)||!Array.isArray(manifest.files)||manifest.files.length>(manifest.reportType==='tax-prep-review'?15:manifest.reportType==='hr-review'?13:11))fail('Invalid report manifest');
 const names=new Set(),buffers=new Map();let total=0;
 for(const row of manifest.files){
  if(!row||!allowed.has(row.name)||row.name==='manifest.json'||names.has(row.name)||!Number.isSafeInteger(row.bytes)||row.bytes<0||! /^[0-9a-f]{64}$/.test(row.sha256))fail('Invalid manifest entry');
  names.add(row.name);const bytes=regular(join(base,row.name));total+=bytes.length;if(total>MAX_TOTAL||bytes.length!==row.bytes||createHash('sha256').update(bytes).digest('hex')!==row.sha256)fail('Report integrity mismatch');
  buffers.set(row.name,bytes);
 }
 if(!buffers.has('report.json'))fail('Missing report JSON');
 const r=JSON.parse(buffers.get('report.json').toString('utf8'));
 if(r.type!==manifest.reportType||r.version!==manifest.version||r.reportDate!==manifest.reportDate||r.schemaVersion!==1||r.state!=='review-required'||r.approvalGranted!==false||r.externalSourcesChecked!==false||r.authenticityVerified!==false||manifest.authenticityVerified!==false)fail('Report metadata mismatch');
 if(JSON.stringify([...names].sort())!==JSON.stringify(expected(r.type,r)))fail('Unexpected report file set');
 if(JSON.stringify(readdirSync(base).sort())!==JSON.stringify([...names,'manifest.json'].sort()))fail('Unexpected output directory contents');
 return {reportType:r.type,version:r.version,filesVerified:names.size,integrityVerified:true,authenticityVerified:false,externalSourcesChecked:false,approvalGranted:false};
}

/** Rebuild from an explicitly provided input, not from the report's own claims.
 * Trusted, quiescent directories only. This does not authenticate the input.
 */
export function verifyReportInput(path,envelope,version){
 const base=directory(resolve(path)),verification=verifyReport(base);
 if(verification.version!==version)fail('Report version differs from this runtime; use the matching release');
 const rebuilt=reportFiles(buildReport(verification.reportType,envelope,version));
 if(rebuilt.size!==verification.filesVerified+1)fail('Rebuilt report file set differs');
 for(const [name,content] of rebuilt){
  if(!regular(join(base,name)).equals(Buffer.from(content,'utf8')))fail('Report differs from supplied input rebuild: '+name);
 }
 return {...verification,inputRebuildMatched:true,inputAuthenticityVerified:false};
}
