// SPDX-License-Identifier: Apache-2.0
// Browser projection of the same local tax report and CSV validation sources.
// Only the fixed tax-prep-review entry is exposed. No other report types,
// filesystem, credentials, live connectors or execution APIs are included.
function strip(source,imports=[]){
 for(const line of imports){
  if(!source.includes(line+'\n')||source.indexOf(line)!==source.lastIndexOf(line))throw Error('CSV browser import shape changed');
  source=source.replace(line+'\n','');
 }
 const code=source.replace(/^export (const|function|async function) /gm,'$1 ');
 if(/^\s*(?:import|export)\b/m.test(code)||/\b(?:process|Buffer|require|readFileSync|readSync|realpathSync|eval|Function|fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB)\b/.test(code))
  throw Error('Unexpected CSV browser dependency');
 return code;
}
function before(source,marker){
 const at=source.indexOf(marker);if(at<0)throw Error('Missing CSV browser source boundary');
 return source.slice(0,at);
}
function replace(source,old,next){
 if(!source.includes(old)||source.indexOf(old)!==source.lastIndexOf(old))throw Error('CSV browser source shape changed');
 return source.replace(old,()=>next);
}
const helperImports=["import {readSync,realpathSync} from 'node:fs';","import {resolve} from 'node:path';","import {pathToFileURL} from 'node:url';"];
function helper(read,name,alias){
 const source=read('skills/'+name+'/scripts/run.mjs');
 const mark=/^export const run=([A-Za-z_$][\w$]*);[ \t]*$/m.exec(source);
 if(!mark||!source.slice(mark.index+mark[0].length).trimStart().startsWith('if(process.argv[1]'))throw Error('Unexpected CSV helper boundary');
 return 'const '+alias+'=(()=>{\n'+strip(source.slice(0,mark.index),helperImports)+'\nreturn '+mark[1]+';\n})();';
}
export function buildTaxCsvWeb(read,version){
 const boundary=read('scripts/json-boundary.mjs'),start=boundary.indexOf('export function safeJsonTree(');
 if(start<0)throw Error('Missing JSON tree boundary');
 const schema=strip(read('scripts/mcp-schemas.mjs'));
 const vat=strip(before(read('scripts/vat-document-review.mjs'),'export function vatDocumentTables('),[
  "import {run as vat} from '../skills/kr-vat-estimate/scripts/run.mjs';"]);
 const cash=strip(before(read('scripts/cash-ledger-review.mjs'),'export function cashLedgerTables('));
 // Drop unreachable HR and other report branches at the build boundary.
 let hr=before(read('scripts/hr-tax-reports.mjs'),'function section(');
 const hrStart=hr.indexOf(" if(type==='hr-review'){"),taxStart=hr.indexOf(" if(type==='tax-prep-review'){");
 const finalizeStart=hr.indexOf(" if(result.workflow==='hr-review'){"),finalizeEnd=hr.indexOf(" for(const r of result.records){");
 if(hrStart<0||taxStart<=hrStart||finalizeStart<taxStart||finalizeEnd<=finalizeStart)throw Error('Tax-only projection shape changed');
 hr=hr.slice(0,finalizeStart)+hr.slice(finalizeEnd);
 hr=hr.slice(0,hrStart)+hr.slice(taxStart);
 hr=strip(hr,[
  "import {run as leave} from '../skills/kr-annual-leave/scripts/run.mjs';",
  "import {run as severance} from '../skills/kr-severance-estimate/scripts/run.mjs';",
  "import {run as tax} from '../skills/kr-income-tax-prep/scripts/run.mjs';",
  "import {skillSchemas,matches} from './mcp-schemas.mjs';",
  "import {preparePayrollReview,finalizePayrollReview,payrollTables} from './payroll-review.mjs';",
  "import {prepareAttendanceReview,finalizeAttendanceReview,attendanceTables} from './attendance-review.mjs';",
  "import {prepareVatDocumentReview,finalizeVatDocumentReview,vatDocumentTables} from './vat-document-review.mjs';",
  "import {prepareCashLedgerReview,finalizeCashLedgerReview,cashLedgerTables} from './cash-ledger-review.mjs';"]);
 let report=before(read('scripts/reports.mjs'),'const md=');
 report=replace(report,"export const reportTypes=['seller-review','launch-review','calendar-review','hr-review','tax-prep-review','pii-access-review'];","export const reportTypes=['tax-prep-review'];");
 // Keep common source and evidence validation and the actual report builder;
 // remove functions/branches that are unrelated to the sole allowed type.
 const otherStart=report.indexOf('// Korean civil date'),buildStart=report.indexOf('export function buildReport(');
 if(otherStart<0||buildStart<=otherStart)throw Error('Report projection shape changed');
 report=report.slice(0,otherStart)+report.slice(buildStart);
 const branchStart=report.indexOf(" if(type==='hr-review'||type==='tax-prep-review'){"),
 branchEnd=report.indexOf(' bindings=bindingsOf(');
 if(branchStart<0||branchEnd<=branchStart)throw Error('Report dispatch shape changed');
 const firstBranchEnd=report.indexOf(" }else if(type==='calendar-review'){",branchStart);
 if(firstBranchEnd<0||firstBranchEnd>=branchEnd)throw Error('Report tax branch changed');
 report=report.slice(0,branchStart)+report.slice(branchStart,firstBranchEnd)+' }\n'+report.slice(branchEnd);
 const calStart=report.indexOf(" if(type==='calendar-review'){"),finalize=report.indexOf(" if(type==='hr-review'||type==='tax-prep-review')finalizeHrTaxReport(");
 if(calStart<0||finalize<=calStart)throw Error('Report finalization shape changed');
 report=report.slice(0,calStart)+report.slice(finalize);
 const piiStart=report.indexOf(" if(type==='pii-access-review'){"),countStart=report.indexOf(' const reviewCount=');
 if(piiStart<0||countStart<=piiStart)throw Error('Report review summary shape changed');
 report=report.slice(0,piiStart)+report.slice(countStart);
 report=strip(report,[
  "import {runWorkflow,workflowMarkdown} from './workflows.mjs';",
  "import {run as businessDays} from '../skills/kr-business-days/scripts/run.mjs';",
  "import {run as taxCalendar} from '../skills/kr-tax-calendar/scripts/run.mjs';",
  "import {workflowSchemas,skillSchemas,matches} from './mcp-schemas.mjs';",
  "import {createHash} from 'node:crypto';",
  "import {prepareHrTaxReport,finalizeHrTaxReport,hrTaxTables} from './hr-tax-reports.mjs';"]);
 let csv=before(read('scripts/tax-csv-import.mjs'),'export function importTaxCsv(');
 // Web Crypto is asynchronous. Adapt only digest/byte operations, not
 // parsing, validation, report calculations or the reviewed digest payload.
 csv=replace(csv,"const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');",
  "async function sha(s){if(!globalThis.crypto?.subtle)throw Error('SHA-256 unavailable');const data=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(data),b=>b.toString(16).padStart(2,'0')).join('');}");
 csv=replace(csv,"Buffer.byteLength(text,'utf8')","utf8Bytes(text)");
 csv=replace(csv,"Buffer.byteLength(JSON.stringify(input)??'','utf8')","utf8Bytes(JSON.stringify(input)??'')");
 csv=replace(csv,"Buffer.byteLength(JSON.stringify(envelope),'utf8')","utf8Bytes(JSON.stringify(envelope))");
 csv=replace(csv,"function readTable(name,text,metadata){","async function readTable(name,text,metadata){");
 csv=replace(csv,"sourceSha256:sha(text)","sourceSha256:await sha(text)");
 csv=replace(csv,"export function prepareTaxCsv(input,version){","export async function prepareTaxCsv(input,version){");
 for(const name of ['ledger','vat','accounts','transactions','allocations'])csv=replace(csv,"readTable('"+name+"',","await readTable('"+name+"',");
 csv=replace(csv,"const inputSha256=sha(","const inputSha256=await sha(");
 csv=replace(csv,"const reviewSha256=sha(","const reviewSha256=await sha(");
 csv=strip(csv,["import {createHash} from 'node:crypto';","import {run as parseCsv} from '../skills/kr-korean-csv/scripts/run.mjs';","import {buildReport} from './reports.mjs';","import {safeJsonTree} from './json-boundary.mjs';"]);
 const example=JSON.parse(read('examples/import/tax-csv.json'));
 return [
  "// Generated from the fixed tax review and CSV sources. Do not edit.\n(function(){'use strict';",
  'const version='+JSON.stringify(version)+',example='+JSON.stringify(example)+';',
  "const copy=v=>JSON.parse(JSON.stringify(v));function utf8Bytes(s){return s.length>1000000?1000001:new TextEncoder().encode(s).length;}",
  strip(boundary.slice(start)),
  'const {skillSchemas,matches}=(()=>{',schema,'return {skillSchemas,matches};})();',
  helper(read,'kr-korean-csv','parseCsv'),helper(read,'kr-income-tax-prep','tax'),helper(read,'kr-vat-estimate','vat'),
  'const {prepareVatDocumentReview,finalizeVatDocumentReview}=(()=>{',vat,'return {prepareVatDocumentReview,finalizeVatDocumentReview};})();',
  'const {prepareCashLedgerReview,finalizeCashLedgerReview}=(()=>{',cash,'return {prepareCashLedgerReview,finalizeCashLedgerReview};})();',
  'const {prepareHrTaxReport,finalizeHrTaxReport}=(()=>{',hr,'return {prepareHrTaxReport,finalizeHrTaxReport};})();',
  'const buildReport=(()=>{',report,'return buildReport;})();',
  csv,
  'globalThis.KoreanSkillsTaxCsv=Object.freeze({version,example:()=>copy(example),templates:taxCsvTemplates,prepare:value=>prepareTaxCsv(value,version)});',
  '})();\n'
 ].join('\n');
}
