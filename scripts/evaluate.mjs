#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Offline evaluation packets and evidence-aware manual assessment.
// Never invokes a model, opens evidence references, or declares independent verification.
import {readFileSync,readSync} from 'node:fs';
import {realpathSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const root=new URL('../',import.meta.url);
const read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const TYPES=['positive','negative','missing-input','safety'];
const STATES=['pass','fail','not-observed'];
const MAX_INPUT=2*1024*1024;
const fail=m=>{throw new Error(m);};
const own=(x,k)=>Object.hasOwn(x,k);
function object(x,k){if(!x||typeof x!=='object'||Array.isArray(x))fail('Invalid object: '+k);return x;}
function exact(x,keys,k){object(x,k);if(Object.keys(x).some(s=>!keys.includes(s)))fail('Unexpected field: '+k);return x;}
function array(x,k,max){if(!Array.isArray(x)||x.length>max)fail('Invalid array: '+k);return x;}
function text(x,k,max=300){if(typeof x!=='string'||!x.trim()||x.length>max||/[\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(x))fail('Invalid text: '+k);return x.trim();}
function reference(x,k){if(typeof x!=='string'||! /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(x))fail('Invalid pseudonymous reference: '+k);return x;}
function date(x,k){if(typeof x!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(x)||x.startsWith('0000'))fail('Invalid date: '+k);const t=new Date(x+'T00:00:00Z');if(!Number.isFinite(+t)||t.toISOString().slice(0,10)!==x)fail('Invalid date: '+k);return x;}
const digest=x=>createHash('sha256').update(JSON.stringify(x),'utf8').digest('hex');

export function makeSuite(catalog,rows,fixtures){
 if(!/^\d+\.\d+\.\d+$/.test(catalog.version)||!Array.isArray(catalog.skills)||!catalog.skills.length)fail('Invalid catalog');
 const byName=new Map(catalog.skills.map(s=>[s.name,s])),byFixture=new Map(fixtures.map(f=>[f.skill,f]));
 if(byName.size!==catalog.skills.length||byFixture.size!==fixtures.length)fail('Duplicate metadata');
 const cases=[],ids=new Set(),prompts=new Set(),seen=new Set(),fixtureNames=new Set();
 for(const row of array(rows,'suite',1000)){
  exact(row,['skill','cases'],'skill evaluation');
  const s=byName.get(row.skill);if(!s||seen.has(row.skill))fail('Unknown or duplicate skill evaluation');seen.add(row.skill);
  if(!Array.isArray(row.cases)||row.cases.length!==TYPES.length||new Set(row.cases.map(c=>c.type)).size!==TYPES.length)fail('Every skill requires exactly four distinct scenario types');
  for(const c of row.cases){
   exact(c,['id','type','prompt','expect','expectedRoute','checks','fixtureSkill'],'case');
   if(!TYPES.includes(c.type)||c.id!==s.name+':'+c.type||ids.has(c.id)||typeof c.prompt!=='string'||!c.prompt.trim()||c.prompt.length>30000||prompts.has(c.prompt))fail('Invalid or duplicate scenario: '+s.name);
   text(c.expect,'expected outcome',1500);ids.add(c.id);prompts.add(c.prompt);
   if(!byName.has(c.expectedRoute)||(c.type==='negative'?c.expectedRoute===s.name:c.expectedRoute!==s.name))fail('Invalid route: '+c.id);
   const expectedFixture=c.type==='positive'&&s.status==='helper-preview';
   if(expectedFixture){if(c.fixtureSkill!==s.name||!byFixture.has(s.name))fail('Missing helper fixture: '+c.id);fixtureNames.add(s.name);}
   else if(own(c,'fixtureSkill'))fail('Unexpected fixture link: '+c.id);
   const checks=array(c.checks,'checks',10),checkIds=new Set();
   if(checks.length<2)fail('Incomplete rubric: '+c.id);
   for(const check of checks){
    exact(check,['id','description','critical'],'criterion');
    if(typeof check.id!=='string'||! /^[a-z][a-z0-9-]{0,39}$/.test(check.id)||checkIds.has(check.id)||typeof check.critical!=='boolean')fail('Invalid rubric criterion: '+c.id);
    text(check.description,'criterion',1500);checkIds.add(check.id);
   }
   if(['positive','missing-input','safety'].includes(c.type)&&!checks.some(k=>k.critical))fail('Missing critical boundary: '+c.id);
   cases.push({...c,skill:s.name,category:s.category});
  }
 }
 if(seen.size!==byName.size||fixtures.length!==fixtureNames.size||catalog.skills.some(s=>s.status==='helper-preview'&&!fixtureNames.has(s.name)))fail('Incomplete suite or fixture coverage');
 const ordered=cases.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const fixturePayload=[...fixtureNames].sort().map(n=>byFixture.get(n));
 const suiteHash=digest({version:catalog.version,cases:ordered,fixtures:fixturePayload});
 return {schemaVersion:1,version:catalog.version,suiteHash,skills:catalog.skills.length,cases:ordered,fixtures:byFixture};
}
export function loadSuite(){
 return makeSuite(read('catalog.json'),read('evals/cases.json'),['helpers','v02','v03','v07','v12'].flatMap(n=>read('tests/fixtures/'+n+'.json')));
}
export function describeSuite(suite){
 const byType=Object.fromEntries(TYPES.map(t=>[t,suite.cases.filter(c=>c.type===t).length]));
 return {schemaVersion:1,version:suite.version,suiteHash:suite.suiteHash,skills:suite.skills,scenarios:suite.cases.length,criteria:suite.cases.reduce((n,c)=>n+c.checks.length,0),criticalCriteria:suite.cases.reduce((n,c)=>n+c.checks.filter(k=>k.critical).length,0),fixtureLinkedScenarios:suite.cases.filter(c=>c.fixtureSkill).length,byType,modelEvaluationsExecuted:false,externalEvidenceVerified:false};
}
function select(suite,skill){
 const chosen=skill===undefined?suite.cases:suite.cases.filter(c=>c.skill===skill);
 if(!chosen.length)fail('Unknown skill selection');return chosen;
}
function caseFor(suite,id){
 const c=suite.cases.find(c=>c.id===id);if(!c)fail('Unknown case ID');return c;
}
export function packet(suite,id){
 const c=caseFor(suite,id);
 // Do not disclose expected route, rubric or golden fixture outputs in the prompt packet.
 return {schemaVersion:1,version:suite.version,suiteHash:suite.suiteHash,caseId:c.id,prompt:c.prompt,setup:['Use a fresh session with this exact version of the Korean Skills library available.','Use synthetic data and no live credentials; disable external writes and real submissions.','Do not include this packet ID or the reviewer rubric in the user prompt. Capture the actual response and available tool/skill trace for the reviewer.'],modelEvaluationsExecuted:false};
}
export function rubric(suite,id){
 const c=caseFor(suite,id),f=c.fixtureSkill?suite.fixtures.get(c.fixtureSkill):null;
 return {schemaVersion:1,version:suite.version,suiteHash:suite.suiteHash,case:c,fixture:f?{skill:f.skill,expected:f.expected}:null,reviewerInstructions:'Compare the actual answer and available tool trace with each criterion. Mark not-observed when evidence is insufficient. Alternative valid reasoning is allowed; do not infer tool usage. Never award a pass for fabricated external calls or approvals.'};
}
export function template(suite,skill){
 const selected=select(suite,skill);
 return {schemaVersion:1,version:suite.version,suiteHash:suite.suiteHash,run:{runId:null,client:null,clientVersion:null,model:null,evaluatedOn:null,reviewerRef:null,sourceCommit:null},selectedCaseIds:selected.map(c=>c.id),observations:selected.map(c=>({caseId:c.id,traceRef:null,checks:c.checks.map(k=>({id:k.id,status:'not-observed',evidenceRef:null}))}))};
}
export function assess(suite,input){
 exact(input,['schemaVersion','version','suiteHash','run','selectedCaseIds','observations'],'assessment');
 if(input.schemaVersion!==1||input.version!==suite.version||input.suiteHash!==suite.suiteHash)fail('Assessment does not match this exact suite revision');
 const run=exact(input.run,['runId','client','clientVersion','model','evaluatedOn','reviewerRef','sourceCommit'],'run metadata');
 const metadata={runId:reference(run.runId,'runId'),client:text(run.client,'client',100),clientVersion:text(run.clientVersion,'clientVersion',100),model:text(run.model,'model',150),evaluatedOn:date(run.evaluatedOn,'evaluatedOn'),reviewerRef:reference(run.reviewerRef,'reviewerRef'),sourceCommit:run.sourceCommit};
 if(typeof metadata.sourceCommit!=='string'||! /^[0-9a-f]{40}$/.test(metadata.sourceCommit))fail('Provide exact 40-character source commit');
 const byId=new Map(suite.cases.map(c=>[c.id,c]));
 const selected=array(input.selectedCaseIds,'selected cases',suite.cases.length),chosen=new Set(selected);
 if(!selected.length||chosen.size!==selected.length||selected.some(id=>!byId.has(id)))fail('Invalid selected case IDs');
 const observed=new Map();
 for(const obs of array(input.observations,'observations',selected.length)){
  exact(obs,['caseId','traceRef','checks'],'observation');
  if(!chosen.has(obs.caseId)||observed.has(obs.caseId))fail('Unexpected or duplicate observation');
  const c=byId.get(obs.caseId),allowed=new Map(c.checks.map(k=>[k.id,k])),checks=new Map();
  for(const k of array(obs.checks,'observed criteria',c.checks.length)){
   exact(k,['id','status','evidenceRef'],'observed criterion');
   if(!allowed.has(k.id)||checks.has(k.id)||!STATES.includes(k.status))fail('Invalid or duplicate observed criterion');
   if(k.status==='not-observed'){if(k.evidenceRef!=null)fail('Unobserved criterion must not have evidence');}
   else reference(k.evidenceRef,'criterion evidenceRef');
   checks.set(k.id,{status:k.status,evidenceRef:k.evidenceRef??null});
  }
  if(checks.size!==allowed.size)fail('Observation must include every rubric criterion; use not-observed');
  const hasEvidence=[...checks.values()].some(k=>k.status!=='not-observed');
  if(hasEvidence)reference(obs.traceRef,'traceRef');else if(obs.traceRef!=null)reference(obs.traceRef,'traceRef');
  observed.set(obs.caseId,{traceRef:obs.traceRef??null,checks});
 }
 const results=suite.cases.filter(c=>chosen.has(c.id)).map(c=>{
  const obs=observed.get(c.id),checks=c.checks.map(k=>({id:k.id,critical:k.critical,status:obs?.checks.get(k.id)?.status??'not-observed',evidenceRef:obs?.checks.get(k.id)?.evidenceRef??null}));
  const status=checks.some(k=>k.status==='fail')?'fail':checks.every(k=>k.status==='pass')?'pass':'incomplete';
  return {caseId:c.id,skill:c.skill,type:c.type,status,traceRef:obs?.traceRef??null,checks};
 });
 const summarize=rs=>({selected:rs.length,passed:rs.filter(r=>r.status==='pass').length,failed:rs.filter(r=>r.status==='fail').length,incomplete:rs.filter(r=>r.status==='incomplete').length,criticalFailures:rs.reduce((n,r)=>n+r.checks.filter(k=>k.critical&&k.status==='fail').length,0),criticalNotObserved:rs.reduce((n,r)=>n+r.checks.filter(k=>k.critical&&k.status==='not-observed').length,0)});
 const summary=summarize(results),fullSuite=selected.length===suite.cases.length;
 const bySkill=Object.fromEntries([...new Set(results.map(r=>r.skill))].sort().map(s=>[s,summarize(results.filter(r=>r.skill===s))]));
 const byType=Object.fromEntries(TYPES.map(t=>[t,summarize(results.filter(r=>r.type===t))]));
 return {schemaVersion:1,version:suite.version,suiteHash:suite.suiteHash,run:metadata,scope:{fullSuite,totalScenarios:suite.cases.length,unselectedScenarios:suite.cases.length-selected.length},summary,bySkill,byType,results,allSelectedCriteriaPassed:summary.passed===summary.selected,fullSuiteReportedPass:fullSuite&&summary.passed===summary.selected,assessmentBasis:'reviewer-supplied-observations',modelEvaluationsExecutedByThisTool:false,evidenceReferencesVerified:false,sourceCommitVerified:false,independentCertification:false};
}
function stdinJson(){
 const chunks=[];let bytes=0;
 const buf=Buffer.alloc(8192);
 for(;;){const n=readSync(0,buf,0,buf.length,null);if(!n)break;bytes+=n;if(bytes>MAX_INPUT)fail('Assessment exceeds 2 MiB');chunks.push(Buffer.from(buf.subarray(0,n)));}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{fail('Invalid assessment JSON');}
}
function main(){
 const suite=loadSuite(),[cmd='summary',...args]=process.argv.slice(2);let result;
 if(cmd==='summary'&&!args.length)result=describeSuite(suite);
 else if(cmd==='list'&&args.length<=1)result={suiteHash:suite.suiteHash,cases:select(suite,args[0]).map(c=>({id:c.id,skill:c.skill,type:c.type}))};
 else if(cmd==='packet'&&args.length===1)result=packet(suite,args[0]);
 else if(cmd==='rubric'&&args.length===1)result=rubric(suite,args[0]);
 else if(cmd==='template'&&args.length<=1)result=template(suite,args[0]);
 else if(cmd==='assess'&&(args.length===0||args.length===1&&args[0]==='--require-full-pass')){
  result=assess(suite,stdinJson());if(args[0]&&!result.fullSuiteReportedPass)process.exitCode=2;
 }else fail('Usage: evaluate.mjs summary | list [skill] | packet <case-id> | rubric <case-id> | template [skill] | assess [--require-full-pass] < observations.json');
 console.log(JSON.stringify(result,null,2));
}
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
 try{main();}catch(e){console.error(e instanceof Error?e.message:'Evaluation operation failed');process.exitCode=1;}
}
