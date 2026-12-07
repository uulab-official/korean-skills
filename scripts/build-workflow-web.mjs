// SPDX-License-Identifier: Apache-2.0
// Static browser projection of the same read-only planner and contracts.
// No local helper implementations, CLI execution, credentials or live adapters.
import {workflows} from './workflows.mjs';

function swap(source,oldValue,newValue){
 if(source.indexOf(oldValue)<0||source.indexOf(oldValue)!==source.lastIndexOf(oldValue))throw new Error('Browser planner source shape changed');
 return source.replace(oldValue,()=>newValue);
}
function strip(source){
 const code=source.replace(/^export (const|function|async function) /gm,'$1 ');
 if(/^\s*(?:import|export)\b/m.test(code)||/\b(?:readFileSync|process|Buffer|require|eval|Function|fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB)\b/.test(code))throw new Error('Unexpected browser planner dependency');
 return code;
}
function withoutImports(source,imports){
 for(const line of imports)source=swap(source,line+'\n','');
 return source;
}
export function buildWorkflowWeb(read,catalog,packs){
 const schema=strip(read('scripts/mcp-schemas.mjs'));
 const binding=strip(read('scripts/workflow-bindings.mjs'));
 const boundary=read('scripts/json-boundary.mjs');
 const start=boundary.indexOf('export function safeJsonTree(');
 if(start<0)throw new Error('Missing shared JSON boundary');
 const tree=strip(boundary.slice(start));
 let contracts=withoutImports(read('scripts/skill-contracts.mjs'),[
  "import {readFileSync} from 'node:fs';",
  "import {skillSchemas,workflowSchemas,matches} from './mcp-schemas.mjs';",
  "import {safeJsonTree} from './json-boundary.mjs';",
  "import {workflows} from './workflows.mjs';",
  "import {bindingPorts} from './workflow-bindings.mjs';"
 ]);
 contracts=swap(contracts,"const root=new URL('../',import.meta.url);\nconst readJson=path=>JSON.parse(readFileSync(new URL(path,root),'utf8'));\nconst catalog=readJson('catalog.json');\nconst packs=readJson('packs.json').packs;\n",'');
 contracts=strip(swap(contracts,"Buffer.byteLength(JSON.stringify(input),'utf8')","utf8Bytes(JSON.stringify(input))"));
 let planner=withoutImports(read('scripts/workflow-planner.mjs'),[
  "import {readFileSync} from 'node:fs';",
  "import {discoverySchemas,matches} from './mcp-schemas.mjs';",
  "import {safeJsonTree} from './json-boundary.mjs';",
  "import {skillContract,validateSkillInput,validateBoundSkillInput} from './skill-contracts.mjs';",
  "import {checkedBindingUnit} from './workflow-bindings.mjs';"
 ]);
 planner=swap(planner,"const root=new URL('../',import.meta.url);\nconst readJson=path=>JSON.parse(readFileSync(new URL(path,root),'utf8'));\nconst catalog=readJson('catalog.json'),packs=readJson('packs.json').packs;\n",'');
 planner=strip(swap(planner,"Buffer.byteLength(JSON.stringify(request),'utf8')","utf8Bytes(JSON.stringify(request))"));
 const examples=Object.fromEntries(catalog.skills.filter(s=>s.status==='helper-preview').map(s=>[s.name,JSON.parse(read('skills/'+s.name+'/assets/example.json'))]));
 for(const w of workflows)examples['workflow:'+w.id]=JSON.parse(read('examples/workflows/'+w.id+'.json'));
 const bound=JSON.parse(read('examples/plans/bound-quotation.json'));
 const receipt=strip(withoutImports(read('scripts/workflow-receipt.mjs'),[
  "import {safeJsonTree} from './json-boundary.mjs';",
  "import {skillContract} from './skill-contracts.mjs';",
  "import {checkedBindingUnit,validBindingValue} from './workflow-bindings.mjs';",
  "import {matches} from './mcp-schemas.mjs';"
 ]));
 return [
  "// Generated from the shared read-only planner. Do not edit.\n(function(){'use strict';",
  'const catalog='+JSON.stringify(catalog)+',packs='+JSON.stringify(packs)+',workflows='+JSON.stringify(workflows)+';',
  'const examples='+JSON.stringify(examples)+',boundExample='+JSON.stringify(bound)+';',
  'const copy=value=>JSON.parse(JSON.stringify(value));',
  'function utf8Bytes(text){return text.length>1000000?1000001:new TextEncoder().encode(text).length;}',
  tree,
  'const {skillSchemas,workflowSchemas,discoverySchemas,matches}=(()=>{',schema,'return {skillSchemas,workflowSchemas,discoverySchemas,matches};})();',
  'const {bindingPorts,checkedBindingUnit,validBindingValue}=(()=>{',binding,'return {bindingPorts,checkedBindingUnit,validBindingValue};})();',
  'const {skillContract,validateSkillInput,validateBoundSkillInput}=(()=>{',contracts,'return {skillContract,validateSkillInput,validateBoundSkillInput};})();',
  'const planWorkflow=(()=>{',planner,'return planWorkflow;})();',
  'const verifyWorkflowReceipt=(()=>{',receipt,'return verifyWorkflowReceipt;})();',
  'async function receiptDigest(text){if(!globalThis.crypto?.subtle)throw new Error("SHA-256 unavailable");const data=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));return Array.from(new Uint8Array(data),b=>b.toString(16).padStart(2,"0")).join("");}',
  'function parse(text){if(typeof text!=="string"||utf8Bytes(text)>1000000)throw new Error("Input limit");const v=JSON.parse(text);if(!v||typeof v!=="object"||Array.isArray(v)||!safeJsonTree(v))throw new Error("Invalid object");return v;}',
  'function targets(packId=null){const p=packId===null?null:packs.find(p=>p.id===packId);if(packId!==null&&!p)throw new Error("Unknown pack");return copy([...catalog.skills.filter(s=>!p||p.skills.includes(s.name)).map(s=>({target:s.name,title:s.title,category:s.categoryTitle})),...(!p?workflows.map(w=>({target:"workflow:"+w.id,title:w.title,category:"복합 업무"})):[])]);}',
  'globalThis.KoreanSkillsWorkflow=Object.freeze({version:catalog.version,packs:()=>copy(packs.map(p=>({id:p.id,title:p.title}))),targets,contract:(target,packId=null)=>skillContract(target,{packId}),plan:(request,packId=null)=>planWorkflow(request,{packId}),example:(target,packId=null)=>{skillContract(target,{packId});return Object.hasOwn(examples,target)?copy(examples[target]):null;},boundExample:()=>copy(boundExample),parse,verifyReceipt:(value,options={})=>verifyWorkflowReceipt(value,{expectedReceiptSha256:options.expectedReceiptSha256??null,expectedReviewSha256:options.expectedReviewSha256??null,sha256:receiptDigest})});',
  '})();\n'
 ].join('\n');
}
