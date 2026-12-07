#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
import {readFileSync,existsSync} from 'node:fs';
import {readBoundedObject} from './json-boundary.mjs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {searchSkills,routeTask} from './search.mjs';
import {skillContract,validateSkillInput} from './skill-contracts.mjs';
import {planWorkflow} from './workflow-planner.mjs';
import {workflows,runWorkflow,workflowMarkdown} from './workflows.mjs';
import {buildReport,reportFiles,reportTypes} from './reports.mjs';
import {writeReport,verifyReport,verifyReportInput} from './report-io.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const catalog=JSON.parse(readFileSync(join(root,'catalog.json'),'utf8'));
const packs=JSON.parse(readFileSync(join(root,'packs.json'),'utf8')).packs;
const usage='Korean Skills '+catalog.version+'\n\nUsage:\n  node scripts/ks.mjs list [--helpers] [--json]\n  node scripts/ks.mjs search <query> [--helpers] [--json]\n  node scripts/ks.mjs route <task> [--helpers]\n  node scripts/ks.mjs info <skill>\n  node scripts/ks.mjs contract <skill|workflow:id>\n  node scripts/ks.mjs check-input <skill|workflow:id> < input.json\n  node scripts/ks.mjs plan-workflow [--pack ID] < plan.json\n  node scripts/ks.mjs review-workflow [--pack ID] < plan.json\n  node scripts/ks.mjs run-workflow --expect-sha256 HASH [--pack ID] < plan.json\n  node scripts/ks.mjs verify-workflow-result [--sha256 HASH] [--review-sha256 HASH] < result.json\n  node scripts/ks.mjs example <skill>\n  node scripts/ks.mjs run <skill> < input.json\n  node scripts/ks.mjs install-command <skill>\n  node scripts/ks.mjs audit-project <directory> [--markdown]\n  node scripts/ks.mjs packs [--json]\n  node scripts/ks.mjs pack <pack-id>\n  node scripts/ks.mjs workflows\n  node scripts/ks.mjs workflow-example <workflow>\n  node scripts/ks.mjs workflow <workflow> [--markdown] < input.json\n  node scripts/ks.mjs connectors [--json]\n  node scripts/ks.mjs lookup <skill> --dry-run|--live < input.json\n  node scripts/ks.mjs holiday-business-days [--sha256 HASH] < input.json\n  node scripts/ks.mjs review-law-search [--sha256 HASH] < input.json\n  node scripts/ks.mjs review-business-status [--sha256 HASH] [--previous-sha256 HASH] < input.json\n  node scripts/ks.mjs tax-csv-templates [--lang ko|en]\n  node scripts/ks.mjs review-tax-csv < input.json\n  node scripts/ks.mjs import-tax-csv --expect-sha256 HASH < input.json\n  node scripts/ks.mjs reports\n  node scripts/ks.mjs report-example <report-type>\n  node scripts/ks.mjs report <report-type> [--out <new-directory>] < input.json\n  node scripts/ks.mjs verify-report <directory>\n  node scripts/ks.mjs verify-report-input <directory> < input.json\n  node scripts/ks.mjs setup profiles|plan|check [options]\n  node scripts/ks.mjs doctor\n\nOnly explicitly requested lookup --live accesses official APIs. No automatic installation. Node.js >=22.';
function error(message){console.error(message);process.exitCode=1;}
function skill(name){return catalog.skills.find(s=>s.name===name);}
function output(x){console.log(JSON.stringify(x,null,2));}
function textRows(rows){for(const s of rows)console.log(s.name+'\t'+s.title+'\t'+(s.status==='helper-preview'?'helper':'workflow'));}
function readInput(){return readBoundedObject();}
async function run(){
 const [cmd='help',...args]=process.argv.slice(2);
 if(['help','--help','-h'].includes(cmd)){console.log(usage);return;}
 if(cmd==='--version'){console.log(catalog.version);return;}
 if(cmd==='list'||cmd==='search'){
  const opts=new Set(args.filter(a=>a.startsWith('--')));if([...opts].some(x=>!['--helpers','--json'].includes(x))){error('Unknown option');return;}
  const words=args.filter(a=>!a.startsWith('--'));if((cmd==='list'&&words.length)||(cmd==='search'&&!words.length)){error(usage);return;}
  const rows=cmd==='list'?catalog.skills.filter(s=>!opts.has('--helpers')||s.status==='helper-preview'):searchSkills(catalog.skills,words.join(' '),{helpersOnly:opts.has('--helpers')});
  if(opts.has('--json'))output(rows);else textRows(rows);return;
 }
 if(cmd==='route'){
  const flags=args.filter(a=>a.startsWith('--')),words=args.filter(a=>!a.startsWith('--'));
  if(flags.some(f=>f!=='--helpers')||!words.length){error('Usage: route <task> [--helpers]');return;}
  output(routeTask(catalog.skills,words.join(' '),{helpersOnly:flags.includes('--helpers')}));return;
 }
 if(cmd==='contract'||cmd==='check-input'){
  if(args.length!==1||args[0].startsWith('-')){error('Usage: contract|check-input <skill|workflow:id>');return;}
  if(cmd==='contract'){output(skillContract(args[0]));return;}
  const result=validateSkillInput(args[0],readInput());output(result);
  if(result.schemaMatches!==true)process.exitCode=1;
  return;
 }
 if(cmd==='plan-workflow'){
  if(args.length!==0&&!(args.length===2&&args[0]==='--pack'&&!args[1].startsWith('-'))){error('Usage: plan-workflow [--pack ID] < plan.json');return;}
  const result=planWorkflow(readInput(),{packId:args[1]??null});output(result);
  if(result.state==='input-review-required')process.exitCode=1;
  return;
 }
 if(cmd==='review-workflow'||cmd==='run-workflow'){
  let packId=null,expected=null;
  for(let i=0;i<args.length;i+=2){
   const flag=args[i],value=args[i+1];
   if(!value||value.startsWith('-')){error('Missing workflow option value');return;}
   if(flag==='--pack'&&packId===null)packId=value;
   else if(cmd==='run-workflow'&&flag==='--expect-sha256'&&expected===null)expected=value;
   else {error('Unknown or duplicate workflow option');return;}
  }
  if(cmd==='run-workflow'&&expected===null){error('run-workflow requires --expect-sha256');return;}
  const {reviewWorkflow,runReviewedWorkflow}=await import('./reviewed-workflow.mjs');
  const request=readInput();
  const result=cmd==='review-workflow'?reviewWorkflow(request,{packId}):
   runReviewedWorkflow(request,expected,{packId});
  // Compact execution output retains the bounded result payload without
  // multiplying it with indentation.
  if(cmd==='run-workflow')console.log(JSON.stringify(result));else output(result);
  if(!['review-ready','completed'].includes(result.state))process.exitCode=1;
  return;
 }
 if(cmd==='verify-workflow-result'){
  let expectedReceiptSha256=null,expectedReviewSha256=null;
  for(let i=0;i<args.length;i+=2){
   const flag=args[i],value=args[i+1];
   if(!value||! /^[0-9a-f]{64}$/.test(value)){error('Provide a lowercase SHA-256.');return;}
   if(flag==='--sha256'&&expectedReceiptSha256===null)expectedReceiptSha256=value;
   else if(flag==='--review-sha256'&&expectedReviewSha256===null)expectedReviewSha256=value;
   else {error('Unknown or duplicate receipt option');return;}
  }
  const {verifyWorkflowReceipt}=await import('./workflow-receipt.mjs');
  const {createHash}=await import('node:crypto');
  output(await verifyWorkflowReceipt(readInput(),{expectedReceiptSha256,expectedReviewSha256,
   sha256:text=>createHash('sha256').update(text,'utf8').digest('hex')}));
  return;
 }
 if(['tax-csv-templates','review-tax-csv','import-tax-csv'].includes(cmd)){
  const {taxCsvTemplates,prepareTaxCsv,importTaxCsv}=await import('./tax-csv-import.mjs');
  if(cmd==='tax-csv-templates'){
   if(args.length!==0&&!(args.length===2&&args[0]==='--lang'&&['ko','en'].includes(args[1]))){error('Usage: tax-csv-templates [--lang ko|en]');return;}
   output(taxCsvTemplates(args[1]??'ko'));return;
  }
  if(cmd==='review-tax-csv'&&args.length||cmd==='import-tax-csv'&&!(args.length===2&&args[0]==='--expect-sha256'&&/^[0-9a-f]{64}$/.test(args[1]))){error('Usage: review-tax-csv or import-tax-csv --expect-sha256 HASH');return;}
  const input=readInput();
  if(cmd==='review-tax-csv')output(prepareTaxCsv(input,catalog.version).review);
  else console.log(JSON.stringify(importTaxCsv(input,catalog.version,args[1])));
  return;
 }
 if(cmd==='reports'){
  if(args.length){error('Usage: reports');return;}
  output(reportTypes);return;
 }
 if(cmd==='report-example'||cmd==='report'){
  const type=args[0];
  if(!reportTypes.includes(type)||(cmd==='report-example'?args.length!==1:!(args.length===1||args.length===3&&args[1]==='--out'&&!args[2].startsWith('-')))){error('Usage: report <report-type> [--out <new-directory>]');return;}
  if(cmd==='report-example'){process.stdout.write(readFileSync(join(root,'examples','reports',type+'.json'),'utf8'));return;}
  const bundle=buildReport(type,readInput(),catalog.version);
  if(args.length===3)output(writeReport(args[2],reportFiles(bundle)));else output(bundle.report);
  return;
 }
 if(cmd==='verify-report-input'){
  if(args.length!==1||args[0].startsWith('-')){error('Usage: verify-report-input <directory> < input.json');return;}
  output(verifyReportInput(args[0],readInput(),catalog.version));return;
 }
 if(cmd==='verify-report'){
  if(args.length!==1||args[0].startsWith('-')){error('Usage: verify-report <directory>');return;}
  output(verifyReport(args[0]));return;
 }
 if(cmd==='review-business-status'){
  let expectedSha256=null,expectedPreviousSha256=null;
  for(let i=0;i<args.length;i+=2){
   const flag=args[i],value=args[i+1];
   if(!value||! /^[0-9a-f]{64}$/.test(value)){error('Provide a lowercase SHA-256.');return;}
   if(flag==='--sha256'&&expectedSha256===null)expectedSha256=value;
   else if(flag==='--previous-sha256'&&expectedPreviousSha256===null)expectedPreviousSha256=value;
   else {error('Unknown or duplicate snapshot option');return;}
  }
  const {reviewBusinessStatus}=await import('./business-status-review.mjs');
  try{output(reviewBusinessStatus(readInput(),{expectedSha256,expectedPreviousSha256}));}
  catch(e){error(e instanceof Error&&/^(?:KS_INPUT_|KS_INVALID_)/.test(e.message)?e.message:'Invalid business status snapshot or digest mismatch.');}
  return;
 }
 if(cmd==='review-law-search'){
  if(args.length!==0&&!(args.length===2&&args[0]==='--sha256'&&/^[0-9a-f]{64}$/.test(args[1]))){error('Usage: review-law-search [--sha256 HASH] < input.json');return;}
  const {lawSearchReview}=await import('./law-search-review.mjs');
  try{output(lawSearchReview(readInput(),{expectedSha256:args[1]??null}));}
  catch(e){error(e instanceof Error&&/^(?:KS_INPUT_|KS_INVALID_)/.test(e.message)?e.message:'Invalid law search metadata or digest mismatch.');}
  return;
 }
 if(cmd==='holiday-business-days'){
  if(args.length!==0&&!(args.length===2&&args[0]==='--sha256'&&/^[0-9a-f]{64}$/.test(args[1]))){error('Usage: holiday-business-days [--sha256 HASH] < input.json');return;}
  const {holidayBusinessDays}=await import('./holiday-business-days.mjs');
  try{output(holidayBusinessDays(readInput(),{expectedSha256:args[1]??null}));}
  catch(e){error(e instanceof Error&&/^(?:KS_INPUT_|KS_INVALID_)/.test(e.message)?e.message:'Invalid calendar input, missing response coverage or digest mismatch.');}
  return;
 }
 if(cmd==='connectors'){
  if(args.length>1||(args.length===1&&args[0]!=='--json')){error('Usage: connectors [--json]');return;}
  const rows=catalog.skills.filter(s=>s.adapter).map(s=>({name:s.name,title:s.title,sources:s.sources,credentialEnv:s.adapter.keyEnv}));
  if(args[0]==='--json')output(rows);else for(const s of rows)console.log(s.name+'\t'+s.title+'\t'+s.credentialEnv);
  return;
 }
 if(cmd==='lookup'){
  const s=args.length===2?skill(args[0]):null;
  if(!s?.adapter||!['--dry-run','--live'].includes(args[1])||!/^scripts\/[a-z-]+\.mjs$/.test(s.adapter.script)||s.adapter.mode!=='official-read-only'){error('Usage: lookup <official-adapter-skill> --dry-run|--live');return;}
  const p=spawnSync(process.execPath,[join(root,'skills',s.name,s.adapter.script),args[1]],{stdio:'inherit',shell:false});process.exitCode=p.status??1;return;
 }
 if(cmd==='packs'){
  if(args.length>1||(args.length===1&&args[0]!=='--json')){error('Usage: packs [--json]');return;}
  if(args[0]==='--json')output(packs);else for(const p of packs)console.log(p.id+'\t'+p.title+'\t'+p.skills.length);
  return;
 }
 if(cmd==='pack'){
  const p=args.length===1?packs.find(x=>x.id===args[0]):null;if(!p){error('Unknown pack or invalid arguments');return;}
  output({...p,skills:p.skills.map(n=>skill(n))});return;
 }
 if(cmd==='workflows'){if(args.length){error(usage);return;}output(workflows);return;}
 if(cmd==='workflow-example'||cmd==='workflow'){
  const name=args[0],found=workflows.find(w=>w.id===name);
  if(!found||args.length<1||args.length>(cmd==='workflow'?2:1)||(args.length===2&&args[1]!=='--markdown')){error('Unknown workflow or invalid arguments');return;}
  if(cmd==='workflow-example'){process.stdout.write(readFileSync(join(root,'examples','workflows',name+'.json'),'utf8'));return;}
  const r=runWorkflow(name,readInput());if(args[1]==='--markdown')process.stdout.write(workflowMarkdown(r));else output(r);return;
 }
 if(cmd==='audit-project'){
  if(args.length<1||args.length>2||args[0].startsWith('-')||(args.length===2&&args[1]!=='--markdown')){error('Usage: audit-project <directory> [--markdown]');return;}
  const p=spawnSync(process.execPath,[join(root,'skills','kr-privacy-audit','scripts','inspect-project.mjs'),...args],{stdio:'inherit',shell:false});process.exitCode=p.status??1;return;
 }
 if(cmd==='setup'){
  const p=spawnSync(process.execPath,[join(root,'scripts','client-setup.mjs'),...args],{stdio:'inherit',shell:false});process.exitCode=p.status??1;return;
 }
 if(cmd==='doctor'){
  if(args.length){error(usage);return;}
  if(Number(process.versions.node.split('.')[0])<22){error('Node.js 22 or newer required');return;}
  const p=spawnSync(process.execPath,[join(root,'scripts','validate.mjs')],{stdio:'inherit'});process.exitCode=p.status??1;return;
 }
 if(!['info','example','run','install-command'].includes(cmd)||args.length!==1){error(usage);return;}
 const s=skill(args[0]);if(!s){error('Unknown skill');return;}
 if(cmd==='info'){output(s);return;}
 if(cmd==='install-command'){console.log('npx skills add uulab-official/korean-skills --skill '+s.name);return;}
 if(s.status!=='helper-preview'||s.helper!=='scripts/run.mjs'){error('This skill has no local executable helper');return;}
 const base=join(root,'skills',s.name);
 if(cmd==='example'){const file=join(base,'assets','example.json');if(!existsSync(file)){error('Example not available');return;}process.stdout.write(readFileSync(file,'utf8'));return;}
 const p=spawnSync(process.execPath,[join(base,'scripts','run.mjs')],{stdio:'inherit',shell:false});if(p.error){error('Helper process failed to start');return;}process.exitCode=p.status??1;
}
try{await run();}catch(e){error(e instanceof SyntaxError?'Invalid JSON':e instanceof Error?e.message:'Command failed');}
