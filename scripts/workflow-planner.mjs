// SPDX-License-Identifier: Apache-2.0
// Read-only execution preparation, not a workflow executor or an AI planner.
import {readFileSync} from 'node:fs';
import {discoverySchemas,matches} from './mcp-schemas.mjs';
import {safeJsonTree} from './json-boundary.mjs';
import {skillContract,validateSkillInput,validateBoundSkillInput} from './skill-contracts.mjs';
import {checkedBindingUnit} from './workflow-bindings.mjs';

const root=new URL('../',import.meta.url);
const readJson=path=>JSON.parse(readFileSync(new URL(path,root),'utf8'));
const catalog=readJson('catalog.json'),packs=readJson('packs.json').packs;
const step=(id,target,dependsOn=[])=>({id,target,dependsOn});
const recipes=[
 {id:'seller-operations',title:'온라인 쇼핑몰 운영 검토',steps:[
  step('margin','kr-seller-profit'),step('inventory','kr-inventory-analysis'),
  step('settlement','kr-settlement-reconcile'),step('disclosure','kr-product-disclosure'),
  step('review','kr-ecommerce-compliance',['margin','inventory','settlement','disclosure'])]},
 {id:'app-launch',title:'한국 앱·웹 출시 검토',steps:[
  step('audit','kr-privacy-audit'),step('policy','kr-privacy-policy',['audit']),
  step('consent','kr-consent-history'),step('access','kr-pii-security'),
  step('launch','kr-service-launch',['policy','consent','access'])]},
 {id:'small-business',title:'사업자 수익·세무 준비',steps:[
  step('registration','kr-business-registration'),step('profit','kr-business-profit'),
  step('quote','kr-quotation'),step('vat','kr-vat-estimate'),step('tax','kr-income-tax-prep'),
  step('calendar','kr-tax-calendar',['vat','tax'])]},
 {id:'company-hr',title:'법인 인사·급여 검토',steps:[
  step('employment','kr-employment-contract'),step('payroll','kr-payroll-statement'),
  step('withholding','kr-withholding-estimate'),step('leave','kr-annual-leave'),
  step('severance','kr-severance-estimate'),step('memo','kr-internal-memo',['payroll','withholding','leave','severance'])]},
 {id:'contracts-evidence',title:'계약·분쟁 증빙 준비',steps:[
  step('evidence','kr-evidence-organizer'),step('sources','kr-source-evidence'),
  step('contract','kr-contract-review',['evidence','sources']),
  step('notice','kr-certified-mail',['contract'])]},
 {id:'korean-documents',title:'한국형 문서 작성·일괄 생성 준비',steps:[
  step('draft','kr-official-letter'),step('proofread','kr-korean-proofread',['draft']),
  step('csv','kr-korean-csv'),step('hwpx','kr-hwpx-document',['proofread','csv'])]},
 {id:'housing-life',title:'주거 계약·이사 준비',steps:[
  step('lease','kr-lease-review'),step('risk','kr-jeonse-risk',['lease']),
  step('brokerage','kr-brokerage-fee'),step('move','kr-moving-checklist',['risk','brokerage'])]}
];
const clone=v=>JSON.parse(JSON.stringify(v));
const MAX_PLAN_BYTES=1000000;
function resolvePack(packId){
 if(packId===null)return null;
 const p=packs.find(p=>p.id===packId);
 if(!p)throw new Error('Unknown pack');
 return p;
}
function availableRecipes(pack){
 return recipes.filter(r=>!pack||r.steps.every(s=>pack.skills.includes(s.target)));
}
function base(packId){
 return {schemaVersion:1,libraryVersion:catalog.version,profile:packId??'all',
  executionPerformed:false,externalCallsPerformed:false,businessRulesChecked:false,
  dependencyExecutionVerified:false,automaticDataBinding:false,selectionRequiresReview:true};
}
function validateRequest(request){
 if(!safeJsonTree(request)||!matches(discoverySchemas.kr_plan_workflow,request)||
  Buffer.byteLength(JSON.stringify(request),'utf8')>MAX_PLAN_BYTES)throw new Error('Invalid bounded workflow plan');
 const hasRecipe=Object.hasOwn(request,'recipe'),hasSteps=Object.hasOwn(request,'steps');
 if(hasRecipe&&hasSteps||Object.hasOwn(request,'inputs')&&!hasRecipe)throw new Error('Select a recipe or explicit steps');
}
function expand(request,pack){
 if(Object.hasOwn(request,'recipe')){
  const recipe=availableRecipes(pack).find(r=>r.id===request.recipe);
  if(!recipe)throw new Error('Unknown or unavailable recipe');
  const steps=clone(recipe.steps),byId=new Map(steps.map(s=>[s.id,s])),seen=new Set();
  for(const row of request.inputs??[]){
   if(seen.has(row.stepId)||!byId.has(row.stepId))throw new Error('Invalid or duplicate recipe input step');
   seen.add(row.stepId);byId.get(row.stepId).input=row.input;
  }
  return {steps,recipeId:recipe.id,title:recipe.title};
 }
 return {steps:request.steps,recipeId:null,title:null};
}
function sortGraph(steps){
 const byId=new Map();
 for(const s of steps){
  if(byId.has(s.id))throw new Error('Duplicate workflow step');
  byId.set(s.id,s);
 }
 for(const s of steps){
  const deps=s.dependsOn??[];
  if(new Set(deps).size!==deps.length||deps.some(d=>d===s.id||!byId.has(d)))throw new Error('Invalid workflow dependency');
 }
 // Deterministic Kahn ordering: among currently available nodes, use the
 // caller's original order. Waves reflect the longest dependency chain.
 const done=new Map(),ordered=[];
 while(ordered.length<steps.length){
  const s=steps.find(s=>!done.has(s.id)&&(s.dependsOn??[]).every(d=>done.has(d)));
  if(!s)throw new Error('Cyclic workflow dependency');
  const wave=1+Math.max(0,...(s.dependsOn??[]).map(d=>done.get(d)));
  done.set(s.id,wave);ordered.push({step:s,wave});
 }
 return ordered;
}
export function planWorkflow(request,{packId=null}={}){
 validateRequest(request);
 const pack=resolvePack(packId),common=base(packId);
 if(!Object.hasOwn(request,'recipe')&&!Object.hasOwn(request,'steps')){
  return {...common,state:'recipe-list',recipes:availableRecipes(pack).map(r=>({
   id:r.id,title:r.title,stepCount:r.steps.length,steps:clone(r.steps)}))};
 }
 const {steps,recipeId,title}=expand(request,pack);
 const ordered=sortGraph(steps);
 // Resolve all targets first, so a forbidden step cannot produce a partial
 // result or leak any input diagnostics from this plan.
 const resolved=ordered.map(({step:s,wave})=>({step:s,wave,contract:skillContract(s.target,{packId})}));
 const byId=new Map(resolved.map(row=>[row.step.id,row]));
 const bindingMap=new Map();let bindingCount=0;
 for(const {step:s,contract:c} of resolved){
  if(!s.bindings)continue;
  const seen=new Set(),bindings=[];
  for(const b of s.bindings){
   const source=byId.get(b.fromStep);
   if(!source||!(s.dependsOn??[]).includes(b.fromStep)||seen.has(b.toField)||
      Object.hasOwn(s.input??{},b.toField)||!source.contract.mcpTool||!c.mcpTool)
    throw new Error('Invalid workflow binding dependency or input collision');
   seen.add(b.toField);
   const unit=checkedBindingUnit(source.step.target,s.target,b.fromField,b.toField);
   bindings.push({...b,unit});
   if(++bindingCount>64)throw new Error('Too many workflow bindings');
  }
  bindingMap.set(s.id,bindings);
 }
 const summary={stepCount:steps.length,schemaMatched:0,missingInput:0,
  schemaMismatch:0,manualReview:0,dependencyReview:0,...(bindingCount?{bindingPending:0}:{})};
 const results=resolved.map(({step:s,wave,contract:c})=>{
  const provided=Object.hasOwn(s,'input'),dependencies=[...(s.dependsOn??[])];
  let inputState,validation=null,nextAction;
  const bindings=bindingMap.get(s.id);
  if(!c.schemaAvailable){
   inputState='schema-unavailable';nextAction='manual-review';summary.manualReview++;
  }else if(bindings){
   validation=validateBoundSkillInput(s.target,s.input??{},bindings.map(b=>b.toField),{packId});
   inputState=validation.state;
   if(validation.providedFieldsMatch){summary.bindingPending++;nextAction='resolve-bindings-at-runtime';}
   else{summary.schemaMismatch++;nextAction='correct-input';}
  }else if(!provided){
   inputState='missing-input';nextAction='provide-input';summary.missingInput++;
  }else{
   validation=validateSkillInput(s.target,s.input,{packId});
   inputState=validation.state;
   if(validation.schemaMatches){
    summary.schemaMatched++;nextAction=dependencies.length?'review-dependencies':'review-before-execution';
   }else{
    summary.schemaMismatch++;nextAction='correct-input';
   }
  }
  if(dependencies.length)summary.dependencyReview++;
  return {id:s.id,target:s.target,title:c.title,capability:c.capability,
   wave,dependsOn:dependencies,dependencyState:dependencies.length?'unverified':'not-required',
   inputProvided:provided,inputState,nextAction,
   ...(bindings?{bindings}:{}),
   requiredFields:c.inputSchema?.required??[],validation,
   mcpTool:c.mcpTool,guidePath:c.guidePath,examplePath:c.examplePath,
   liveApprovalRequired:c.liveApprovalRequired};
 });
 const state=summary.missingInput||summary.schemaMismatch?'input-review-required':
  summary.manualReview?'manual-review-required':'prepared-for-review';
 return {...common,state,recipeId,title,summary,
  waveCount:Math.max(...results.map(s=>s.wave)),steps:results,
  ...(bindingCount?{bindingCount}:{}),
  limitation:bindingCount?'This is a review-order plan only. Explicit same-unit ports are deferred until local CLI execution; actual values and dependencies are not verified here. No business or legal validity is established.':
   'This is a review-order plan only. Dependencies are not executed or verified; no output is automatically mapped into another input. Schema matches do not prove business or legal validity.'};
}
