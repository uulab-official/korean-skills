// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from 'node:fs';
import {skillSchemas,workflowSchemas,discoverySchemas,matches} from './mcp-schemas.mjs';
import {searchSkills,routeTask} from './search.mjs';
import {workflows,runWorkflow} from './workflows.mjs';
import {skillContract,validateSkillInput} from './skill-contracts.mjs';
import {planWorkflow} from './workflow-planner.mjs';

const root=new URL('../',import.meta.url);
const json=path=>JSON.parse(readFileSync(new URL(path,root),'utf8'));
const catalog=json('catalog.json');
const packs=json('packs.json').packs;
const byName=new Map(catalog.skills.map(s=>[s.name,s]));
export const version=catalog.version;
const annotations={readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false};
const suffix=' Local input-only preview. Do not provide personal data or secrets. Results do not verify current law, external records, legal compliance or approvals.';
const descriptions={
 'kr-annual-leave':'Replay supplied grant, usage and recorded expiry minutes with evidence references. Never computes statutory entitlement or lawful expiry.',
 'kr-severance-estimate':'Estimate gross severance only for a user-confirmed eligible scenario using supplied wage basis and service days; does not verify eligibility, legal wage composition or tax.',
 'kr-income-tax-prep':'Classify supplied signed ledger rows by year and user scope, flag missing or reused evidence, and calculate recorded amounts; no deduction or tax determination.',
 'kr-pii-security':'Simulate a supplied record-scoped permission policy; does not enforce authorization or access records.',
 'kr-pii-masking':'Mask supplied synthetic field text; no access control or anonymization guarantee.',
 'kr-privacy-audit':'Find lexical hints in supplied sanitized source text; does not read files or certify security.',
 'kr-privacy-policy':'Draft unpublished privacy notice from a supplied processing inventory; missing items remain explicit.',
 'kr-business-number-format':'Validate a supplied business-number format only; not checksum, registration or identity verification.',
 'kr-law-diff':'Compare supplied identified clauses; does not retrieve or interpret law.',
 'kr-source-evidence':'Compare supplied evidence dates; does not verify a source.',
 'kr-consent-history':'Replay supplied events for one pseudonymous subject; does not validate legal consent.',
 'kr-evidence-organizer':'Sort supplied evidence metadata and compare supplied digests; does not hash files or authenticate evidence.',
 'kr-service-launch':'Summarize user-supplied release checklist; no store approval or compliance determination.',
 'kr-ecommerce-compliance':'Summarize supplied seller review checklist; no legal approval.',
 'kr-official-letter':'Draft unapproved Korean official-letter Markdown and printable HTML from supplied content.',
 'kr-korean-csv':'Parse supplied UTF-8 CSV text and flag spreadsheet formula risks; does not execute cells.',
 'kr-settlement-reconcile':'Compare supplied order-level expected and actual transaction amounts; no live PG access.',
 'kr-vat-estimate':'Compute a VAT scenario from explicitly supplied rates and deductible purchases; not a tax return.',
 'kr-withholding-estimate':'Calculate withholding from supplied national and local gross-based rates.',
 'kr-brokerage-fee':'Compute a supplied-rate upper-limit scenario; not the actual legal fee.',
 'kr-inventory-analysis':'Calculate reorder review quantities from supplied stock, sales and lead-time data; never orders goods.'
};
const registry=new Map();
function register(name,title,description,inputSchema,handler){
 if(!/^[a-z0-9_]{1,64}$/.test(name)||registry.has(name))throw new Error('Invalid duplicate MCP tool name');
 registry.set(name,{definition:{name,title,description,inputSchema,annotations},handler});
}
const helpers=catalog.skills.filter(s=>s.status==='helper-preview');
if(helpers.length!==Object.keys(skillSchemas).length)throw new Error('MCP helper schema coverage mismatch');
for(const s of helpers){
 if(!/^kr-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s.name)||s.helper!=='scripts/run.mjs'||!Object.hasOwn(skillSchemas,s.name))throw new Error('Invalid helper metadata');
 // Module paths are selected only from the trusted checkout catalog, never
 // from a user-supplied path, command, URL or module name.
 const mod=await import(new URL('skills/'+s.name+'/scripts/run.mjs',root).href);
 if(typeof mod.run!=='function')throw new Error('Missing helper entry point');
 register(s.name.replaceAll('-','_'),s.title,(descriptions[s.name]??s.description)+suffix,skillSchemas[s.name],args=>mod.run(args));
}
if(workflows.length!==Object.keys(workflowSchemas).length)throw new Error('MCP workflow schema coverage mismatch');
for(const w of workflows){
 if(!Object.hasOwn(workflowSchemas,w.id))throw new Error('Missing workflow schema');
 register('kr_workflow_'+w.id.replaceAll('-','_'),w.title,w.title+'. Combines local helpers with explicitly supplied data.'+suffix,workflowSchemas[w.id],args=>runWorkflow(w.id,args));
}
register('kr_search_skills','한국 특화 스킬 검색','Search the installed Korean Skills catalog, including Korean initial consonants; no web lookup.',discoverySchemas.kr_search_skills,args=>({skills:searchSkills(catalog.skills,args.query,{helpersOnly:args.helpersOnly??false}).slice(0,args.limit??10)}));
register('kr_get_skill','스킬 가이드와 예제','Read a known shipped skill guide, its public source links and a synthetic example when available. Does not read arbitrary files or execute the guide.',discoverySchemas.kr_get_skill,args=>{
 const s=byName.get(args.name);if(!s)throw new Error('Unknown skill');
 const guide=readFileSync(new URL('skills/'+s.name+'/SKILL.md',root),'utf8');
 const example=s.status==='helper-preview'?json('skills/'+s.name+'/assets/example.json'):null;
 return {skill:s,guide,example,toolName:s.status==='helper-preview'?s.name.replaceAll('-','_'):null};
});
register('kr_route_task','한국어 업무 스킬 추천','Suggest candidate skills from curated Korean phrases. Ambiguous and unknown queries are explicit; never execute, install, retrieve records, or determine legal applicability. Do not supply secrets or personal data.',discoverySchemas.kr_route_task,args=>routeTask(catalog.skills,args.query,{helpersOnly:args.helpersOnly??false,limit:args.limit??5}));
register('kr_skill_contract','스킬 실행 계약 조회','Discover a known skill or workflow capability, input schema, safe command and guide path without execution. Use workflow:<id> for composite workflows.',discoverySchemas.kr_skill_contract,args=>skillContract(args.target));
register('kr_validate_input','실행 전 입력 스키마 검사','Check supplied sanitized JSON against a known local helper or workflow schema without running it. Returns bounded field diagnostics, not business-rule or legal validation. Never provide personal data or secrets.',discoverySchemas.kr_validate_input,args=>validateSkillInput(args.target,args.input));
register('kr_plan_workflow','한국형 복합 업무 실행 준비','List seven curated review recipes or prepare an explicit dependency graph of up to 20 known skills/workflows. Optional sanitized inputs are schema-checked only. No execution, data binding or external calls. Dependencies remain unverified.',discoverySchemas.kr_plan_workflow,args=>planWorkflow(args));
register('kr_list_packs','업무별 설치 팩','List curated skill packs; never installs or changes files.',discoverySchemas.kr_list_packs,()=>({packs}));
export const toolDefinitions=[...registry.values()].map(x=>x.definition).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
export function hasTool(name){return registry.has(name);}
export function invoke(name,args){
 const entry=registry.get(name);
 if(!entry)throw new Error('Unknown tool');
 if(!matches(entry.definition.inputSchema,args))throw new Error('Input does not match the tool schema');
 // Runtime validators in each helper also check business-specific constraints.
 return entry.handler(args);
}

/** An immutable startup-selected capability subset, not an OS sandbox.
 * Full server behavior remains the default. A scoped profile never invokes
 * a hidden helper or composite workflow, even if its tool name is guessed.
 */
export function profileFor(packId=null){
 if(packId===null)return {id:'all',name:'korean-skills',skills:catalog.skills.map(s=>s.name),toolDefinitions,hasTool,invoke};
 const pack=packs.find(p=>p.id===packId);
 if(!pack)throw new Error('Unknown MCP pack');
 const selected=new Set(pack.skills),scopedSkills=catalog.skills.filter(s=>selected.has(s.name));
 const discovery=new Set(Object.keys(discoverySchemas));
 const allowed=new Set([...discovery,...scopedSkills.filter(s=>s.status==='helper-preview').map(s=>s.name.replaceAll('-','_'))]);
 const definitions=toolDefinitions.filter(t=>allowed.has(t.name));
 return {
  id:pack.id,name:'korean-skills-'+pack.id,skills:scopedSkills.map(s=>s.name),
  toolDefinitions:definitions,hasTool:name=>allowed.has(name),
  invoke(name,args){
   if(!allowed.has(name))throw new Error('Tool unavailable in this profile');
   const entry=registry.get(name);
   if(!entry||!matches(entry.definition.inputSchema,args))throw new Error('Invalid input');
   if(name==='kr_get_skill'){
    if(!selected.has(args.name))throw new Error('Skill unavailable in this profile');
    return invoke(name,args);
   }
   if(name==='kr_search_skills')return {skills:searchSkills(scopedSkills,args.query,{helpersOnly:args.helpersOnly??false}).slice(0,args.limit??10)};
   if(name==='kr_route_task')return routeTask(scopedSkills,args.query,{helpersOnly:args.helpersOnly??false,limit:args.limit??5});
   if(name==='kr_skill_contract')return skillContract(args.target,{packId:pack.id});
   if(name==='kr_validate_input')return validateSkillInput(args.target,args.input,{packId:pack.id});
   if(name==='kr_plan_workflow')return planWorkflow(args,{packId:pack.id});
   if(name==='kr_list_packs')return {packs:[pack]};
   return invoke(name,args);
  }
 };
}
export function profileArguments(args){
 if(args.length===0)return null;
 if(args.length===2&&args[0]==='--pack'&&packs.some(p=>p.id===args[1]))return args[1];
 throw new Error('Usage: node scripts/mcp.mjs [--pack <pack-id>]');
}
export function profileList(){
 return [profileFor(),...packs.map(p=>profileFor(p.id))].map(p=>({id:p.id,name:p.name,skillCount:p.skills.length,toolCount:p.toolDefinitions.length,tools:p.toolDefinitions.map(t=>t.name)}));
}
