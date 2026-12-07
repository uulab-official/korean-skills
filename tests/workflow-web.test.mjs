import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createSite} from '../scripts/build-site.mjs';
import {planWorkflow} from '../scripts/workflow-planner.mjs';
import {skillContract} from '../scripts/skill-contracts.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const catalog=read('catalog.json'),packs=read('packs.json').packs;
const {files}=createSite(),plain=v=>JSON.parse(JSON.stringify(v));
function browser(){
 const context=vm.createContext({TextEncoder});
 vm.runInContext(files.get('workflow-engine.js'),context,{timeout:3000});
 return context.KoreanSkillsWorkflow;
}
test('generated planner exactly matches shared CLI and MCP contracts, recipes and plans',()=>{
 const web=browser();
 assert.equal(web.targets().length,77);
 for(const s of catalog.skills)assert.deepEqual(plain(web.contract(s.name)),skillContract(s.name));
 for(const p of packs){
  assert.deepEqual(plain(web.plan({},p.id)),planWorkflow({},{packId:p.id}));
  assert.deepEqual(plain(web.plan({recipe:p.id},p.id)),planWorkflow({recipe:p.id},{packId:p.id}));
  assert.equal(web.targets(p.id).length,p.skills.length);
  const outside=catalog.skills.find(s=>!p.skills.includes(s.name));
  assert.throws(()=>web.contract(outside.name,p.id));
  assert.throws(()=>web.example(outside.name,p.id));
 }
 for(const q of [{},read('examples/plans/explicit.json'),read('examples/plans/seller-review.json'),read('examples/plans/bound-quotation.json'),
  {steps:[{id:'bad',target:'kr-quotation',input:{rounding:'SECRET',lines:[],'SECRET-KEY':true}}]},
  {steps:[{id:'manual',target:'kr-hwpx-document'}]}]){
  const result=plain(web.plan(q));assert.deepEqual(result,planWorkflow(q));
  assert.equal(result.executionPerformed,false);assert.ok(!JSON.stringify(result).includes('SECRET'));
 }
 assert.deepEqual(plain(web.boundExample()),read('examples/plans/bound-quotation.json'));
 assert.deepEqual(plain(web.example('kr-quotation')),read('skills/kr-quotation/assets/example.json'));
});
test('browser planning rejects invalid graphs and unsafe input without exposing an executor',()=>{
 const web=browser();
 assert.equal(web.execute,undefined);assert.equal(web.runWorkflow,undefined);
 for(const text of ['null','[]','{"__proto__":{}}','{"x":1e999}','{"x":"'+ '한'.repeat(333334)+'"}'])assert.throws(()=>web.parse(text));
 assert.throws(()=>web.plan({steps:[{id:'a',target:'kr-korean-currency',dependsOn:['b']},{id:'b',target:'kr-korean-currency',dependsOn:['a']}]}));
 const q=read('examples/plans/bound-quotation.json');q.steps[1].input={won:1};
 assert.throws(()=>web.plan(q));
 const html=files.get('workflow.html'),script=files.get('workflow-ui.js');
 assert.ok(html.includes('workflow-engine.js'));assert.ok(html.includes("connect-src 'none'"));
 assert.ok(files.get('index.html').includes('href="workflow.html"'));
 assert.doesNotMatch(script,/\b(?:innerHTML|outerHTML|insertAdjacentHTML|fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|eval)\b/);
 assert.doesNotMatch(files.get('workflow-engine.js'),/\b(?:runReviewedWorkflow|spawnSync|readFileSync|localStorage|sessionStorage|indexedDB)\b/);
});
