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

test('visual graph layout uses actual dependency order and typed edges without exposing input values',()=>{
 const context=vm.createContext({});
 vm.runInContext(files.get('workflow-graph.js'),context,{timeout:3000});
 const graph=context.KoreanSkillsWorkflowGraph,request=read('examples/plans/bound-quotation.json');
 const plan=planWorkflow(request),bindings=Object.fromEntries(request.steps.map(s=>[s.id,s.bindings??[]]));
 const layout=plain(graph.layout(plan.steps,bindings));
 assert.deepEqual(layout.nodes.map(n=>[n.id,n.wave]),[['quote',1],['display',2]]);
 assert.deepEqual(layout.edges.map(e=>[e.from,e.to,e.bindingCount]),[['quote','display',1]]);
 assert.ok(layout.nodes[0].x+layout.nodes[0].width<layout.nodes[1].x);
 assert.ok(layout.nodes.every(n=>n.x+n.width<=layout.width&&n.y+n.height<=layout.height));
 assert.equal(graph.canAddDependency(request.steps,'quote','display'),false);
 assert.equal(graph.canAddDependency(request.steps,'display','quote'),true);
 assert.equal(graph.canAddDependency(request.steps,'quote','quote'),false);
 assert.equal(graph.canAddDependency(request.steps,'quote','unknown'),false);
 const chain=Array.from({length:20},(_,i)=>({id:'s'+i,target:'kr-korean-currency',dependsOn:i?['s'+(i-1)]:[],input:{won:i}}));
 const long=plain(graph.layout(planWorkflow({steps:chain}).steps));
 assert.equal(long.nodes.length,20);assert.equal(long.edges.length,19);assert.equal(long.waves.length,20);
 assert.equal(graph.canAddDependency(chain,'s0','s19'),false);
 assert.ok(long.width<5000);
 const independent=chain.map(s=>({...s,dependsOn:[]}));
 const wide=plain(graph.layout(planWorkflow({steps:independent}).steps));
 assert.equal(wide.waves.length,1);assert.equal(wide.edges.length,0);assert.ok(wide.height<2000);
 assert.ok(wide.nodes.every(n=>n.y+n.height<=wide.height));
 assert.deepEqual(plain(graph.layout(plan.steps,bindings)),layout);
 assert.throws(()=>graph.layout([{id:'a',wave:1,dependsOn:['missing']}]));
 assert.ok(files.get('workflow.html').includes('workflow-graph.js'));
});
