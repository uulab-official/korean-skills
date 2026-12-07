// SPDX-License-Identifier: Apache-2.0
// Read-only capability discovery and bounded schema diagnostics.
// No helper, adapter, filesystem path supplied by a caller, or workflow is executed.
import {readFileSync} from 'node:fs';
import {skillSchemas,workflowSchemas,matches} from './mcp-schemas.mjs';
import {safeJsonTree} from './json-boundary.mjs';
import {workflows} from './workflows.mjs';
import {bindingPorts} from './workflow-bindings.mjs';

const root=new URL('../',import.meta.url);
const readJson=path=>JSON.parse(readFileSync(new URL(path,root),'utf8'));
const catalog=readJson('catalog.json');
const packs=readJson('packs.json').packs;
const skills=new Map(catalog.skills.map(s=>[s.name,s]));
const workflowMap=new Map(workflows.map(w=>['workflow:'+w.id,w]));
const clone=value=>JSON.parse(JSON.stringify(value));
const MAX_INPUT_BYTES=1000000;
const MAX_ISSUES=50;

function resolveTarget(target,packId){
 const pack=packId===null?null:packs.find(p=>p.id===packId);
 if(packId!==null&&!pack)throw new Error('Unknown pack');
 const skill=skills.get(target),workflow=workflowMap.get(target);
 if(skill&&(!pack||pack.skills.includes(skill.name)))return {skill,pack};
 if(workflow&&!pack)return {workflow,pack:null};
 throw new Error('Unknown or unavailable target');
}
function schemaFor(resolved){
 if(resolved.workflow)return workflowSchemas[resolved.workflow.id];
 return Object.hasOwn(skillSchemas,resolved.skill.name)?skillSchemas[resolved.skill.name]:null;
}
export function skillContract(target,{packId=null}={}){
 const resolved=resolveTarget(target,packId),schema=schemaFor(resolved);
 const common={schemaVersion:1,target,profile:packId??'all',libraryVersion:catalog.version,
  inputSchema:schema?clone(schema):null,schemaAvailable:!!schema,
  executionPerformed:false,externalCallsPerformed:false,
  limitation:'Use sanitized input. A schema match does not establish business-rule validity, current law, approval or execution success.'};
 if(resolved.workflow){
  const w=resolved.workflow;
  return {...common,title:w.title,capability:'local-workflow',skills:[...w.skills],
   packIds:[],guidePath:'docs/workflows.md',examplePath:'examples/workflows/'+w.id+'.json',
   mcpTool:'kr_workflow_'+w.id.replaceAll('-','_'),
   command:['node','scripts/ks.mjs','workflow',w.id],stdinJson:true,
   liveApprovalRequired:false,fileWritesExposedByMcp:false};
 }
 const s=resolved.skill,adapter=s.adapter;
 const capability=s.status==='helper-preview'?'local-helper':adapter?'official-api':
  s.name==='kr-hwpx-document'?'document-adapter':'agent-guide';
 const packIds=(resolved.pack?[resolved.pack]:packs).filter(p=>p.skills.includes(s.name)).map(p=>p.id);
 const local=capability==='local-helper';
 const official=capability==='official-api';
 const document=capability==='document-adapter';
 return {...common,title:s.title,capability,category:s.category,packIds,
  guidePath:'skills/'+s.name+'/SKILL.md',sources:[...s.sources],
  examplePath:local?'skills/'+s.name+'/assets/example.json':null,
  mcpTool:local?s.name.replaceAll('-','_'):null,
  command:local?['node','scripts/ks.mjs','run',s.name]:official?
   ['node','scripts/ks.mjs','lookup',s.name,'--dry-run']:document?
   ['python','skills/kr-hwpx-document/scripts/hwpx.py','--help']:null,
  stdinJson:local||official,credentialEnv:official?adapter.keyEnv:null,
  liveApprovalRequired:official,fileWritesExposedByMcp:false,
  bindingPorts:bindingPorts(s.name),
  relatedWorkflows:resolved.pack?[]:workflows.filter(w=>w.skills.includes(s.name)).map(w=>'workflow:'+w.id)};
}

// All paths contain schema-defined keys and numeric array indexes only.
// Unknown user keys and values are deliberately never echoed.
function diagnostics(schema,input){
 const issues=[];let issueCount=0;
 const issue=(path,code,extra={})=>{
  issueCount++;
  if(issues.length<MAX_ISSUES)issues.push({path,code,...extra});
 };
 function walk(s,v,path){
  if(s.anyOf){if(!matches(s,v))issue(path,'no-matching-variant');return;}
  if(s.enum&&!s.enum.includes(v)){issue(path,'invalid-enum');return;}
  if(s.type==='object'){
   if(!v||typeof v!=='object'||Array.isArray(v)){issue(path,'invalid-type',{expected:'object'});return;}
   for(const k of s.required)if(!Object.hasOwn(v,k))issue([...path,k],'required-field');
   const keys=Object.keys(v),unknown=keys.filter(k=>!Object.hasOwn(s.properties,k)).length;
   if(s.additionalProperties===false&&unknown)issue(path,'unknown-fields',{count:unknown});
   for(const k of Object.keys(s.properties))if(Object.hasOwn(v,k))walk(s.properties[k],v[k],[...path,k]);
   return;
  }
  if(s.type==='array'){
   if(!Array.isArray(v)){issue(path,'invalid-type',{expected:'array'});return;}
   if(v.length<s.minItems||v.length>s.maxItems){issue(path,'array-length');return;}
   for(let i=0;i<v.length;i++)walk(s.items,v[i],[...path,i]);
   return;
  }
  if(s.type==='string'){
   if(typeof v!=='string'){issue(path,'invalid-type',{expected:'string'});return;}
   const n=Array.from(v).length;
   if(s.minLength!==undefined&&n<s.minLength||s.maxLength!==undefined&&n>s.maxLength)issue(path,'string-length');
   if(s.pattern&&!new RegExp(s.pattern,'u').test(v))issue(path,'invalid-format');
   return;
  }
  if(s.type==='integer'){
   if(!Number.isSafeInteger(v)){issue(path,'invalid-type',{expected:'safe-integer'});return;}
   if(s.minimum!==undefined&&v<s.minimum||s.maximum!==undefined&&v>s.maximum)issue(path,'integer-range');
   return;
  }
  if(!matches(s,v))issue(path,'invalid-type',{expected:s.type});
 }
 walk(schema,input,[]);
 return {issues,issueCount,issuesTruncated:issueCount>issues.length};
}
function validateInput(target,input,packId,deferredFields){
 const resolved=resolveTarget(target,packId),original=schemaFor(resolved);
 const schema=deferredFields.length?{...original,required:original.required.filter(k=>!deferredFields.includes(k))}:original;
 if(!input||typeof input!=='object'||Array.isArray(input)||!safeJsonTree(input)||
  Buffer.byteLength(JSON.stringify(input),'utf8')>MAX_INPUT_BYTES)throw new Error('Expected bounded JSON object');
 const common={schemaVersion:1,target,profile:packId??'all',businessRulesChecked:false,
  executionPerformed:false,externalCallsPerformed:false};
 if(!schema)return {...common,state:'schema-unavailable',schemaMatches:null,issues:[],issueCount:0,issuesTruncated:false};
 const result=diagnostics(schema,input);
 // The same matcher used for actual MCP dispatch remains authoritative.
 const schemaMatches=matches(schema,input);
 if(schemaMatches!==(result.issueCount===0))throw new Error('Schema diagnostic invariant failed');
 if(deferredFields.length)return {...common,state:schemaMatches?'binding-pending':'schema-mismatch',
  schemaMatches:schemaMatches?null:false,providedFieldsMatch:schemaMatches,deferredFields:[...deferredFields],...result};
 return {...common,state:schemaMatches?'schema-match':'schema-mismatch',schemaMatches,...result};
}
export function validateSkillInput(target,input,{packId=null}={}){
 return validateInput(target,input,packId,[]);
}
// Internal planner entry: only known input ports may be deferred, never
// a literal value or an arbitrary schema property. Public validation stays strict.
export function validateBoundSkillInput(target,input,deferredFields,{packId=null}={}){
 const allowed=bindingPorts(target).inputs;
 if(!input||typeof input!=='object'||Array.isArray(input)||!Array.isArray(deferredFields)||
  !deferredFields.length||deferredFields.length>16||new Set(deferredFields).size!==deferredFields.length||
  deferredFields.some(k=>!Object.hasOwn(allowed,k)||Object.hasOwn(input,k)))throw new Error('Invalid deferred input fields');
 return validateInput(target,input,packId,deferredFields);
}
