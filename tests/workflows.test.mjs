import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {runWorkflow,workflowMarkdown,workflows} from '../scripts/workflows.mjs';
const root=new URL('../',import.meta.url),cli=fileURLToPath(new URL('scripts/ks.mjs',root));
const example=name=>JSON.parse(readFileSync(new URL('examples/workflows/'+name+'.json',root),'utf8'));
const catalog=JSON.parse(readFileSync(new URL('catalog.json',root),'utf8'));
const packs=JSON.parse(readFileSync(new URL('packs.json',root),'utf8')).packs;
function command(args,input){return spawnSync(process.execPath,[cli,...args],{input,encoding:'utf8',maxBuffer:4*1024*1024});}
test('seller review independently reports planned margin, inventory and settlement',()=>{
 const r=runWorkflow('seller-review',example('seller-review'));
 assert.equal(r.products[0].unitEconomics.contribution,7500);
 assert.equal(r.products[0].scenario.salesWon,400000);
 assert.equal(r.products[0].scenario.profitBeforeTaxWon,75000);
 assert.equal(r.products[0].inventory.suggestedOrderUnits,12);
 assert.equal(r.settlement.deltaWon,-100);
 assert.equal(r.settlement.unmatchedCount,1);
 assert.ok(r.warnings.some(w=>w.code==='settlement-mismatch'));
 assert.ok(r.warnings.some(w=>w.code==='reorder-review'));
 assert.equal(r.ordersPlaced,false);assert.equal(r.networkCalled,false);
 assert.ok(workflowMarkdown(r).includes('75,000원'));
});
test('seller review flags losses and rejects duplicate or malformed data',()=>{
 const x=example('seller-review');x.products[0].economics.costs=[30000];x.products[0].plannedUnits=1;
 assert.ok(runWorkflow('seller-review',x).warnings.some(w=>w.code==='negative-unit-contribution'));
 x.products.push(x.products[0]);assert.throws(()=>runWorkflow('seller-review',x));
 const y=example('seller-review');y.period.start='2026-02-30';assert.throws(()=>runWorkflow('seller-review',y));
 const z=example('seller-review');z.products[0].plannedUnits=Number.MAX_SAFE_INTEGER;assert.throws(()=>runWorkflow('seller-review',z));
});
test('missing optional evidence remains missing, never becomes zero',()=>{
 const x=example('seller-review');delete x.products[0].inventory;delete x.products[0].plannedUnits;delete x.settlement;
 const r=runWorkflow('seller-review',x);assert.equal(r.products[0].scenario,null);assert.equal(r.products[0].inventory,null);assert.equal(r.settlement,null);
 assert.ok(r.warnings.some(w=>w.code==='missing-settlement'));
});
test('launch review combines supplied checklist and lexical hints without approvals or source echo',()=>{
 const x=example('launch-review');x.files[0].content='const email="SYNTHETIC_SECRET";\nconsole.log(email);';
 const r=runWorkflow('launch-review',x);
 assert.equal(r.state,'review-required');assert.equal(r.legalApproval,false);assert.equal(r.storeApproval,false);
 assert.ok(r.checklist.unresolved.includes('account-deletion'));assert.ok(r.privacy.matchedHints>0);
 assert.ok(!JSON.stringify(r).includes('SYNTHETIC_SECRET'));assert.ok(!workflowMarkdown(r).includes('SYNTHETIC_SECRET'));
});
test('completed checklist still requires independent review',()=>{
 const base=runWorkflow('launch-review',{asOf:'2026-12-04'});
 const rows=base.checklist.items.map(i=>({key:i.key,status:'reviewed',evidenceRef:'DOC-01'}));
 const r=runWorkflow('launch-review',{asOf:'2026-12-04',items:rows,files:[{path:'app.ts',content:'export const value=1;'}]});
 assert.equal(r.checklist.state,'evidence-recorded');assert.equal(r.state,'review-required');assert.equal(r.storeApproval,false);
});
test('all workflow examples work through CLI, invalid names and data fail',()=>{
 for(const w of workflows){
  const ex=command(['workflow-example',w.id]);assert.equal(ex.status,0,ex.stderr);
  const run=command(['workflow',w.id],ex.stdout);assert.equal(run.status,0,run.stderr);assert.equal(JSON.parse(run.stdout).workflow,w.id);
  const md=command(['workflow',w.id,'--markdown'],ex.stdout);assert.equal(md.status,0,md.stderr);assert.ok(md.stdout.startsWith('# '));
 }
 assert.notEqual(command(['workflow','../../package.json'],'{}').status,0);
 assert.notEqual(command(['workflow','seller-review'],'{').status,0);
});
test('pack catalog and CLI return known skills only',()=>{
 const r=command(['packs','--json']);assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout),packs);
 const known=new Set(catalog.skills.map(x=>x.name));
 for(const p of packs){assert.ok(p.skills.every(n=>known.has(n)));const one=command(['pack',p.id]);assert.equal(one.status,0,one.stderr);assert.deepEqual(JSON.parse(one.stdout).skills.map(s=>s.name),p.skills);}
 assert.notEqual(command(['pack','unknown']).status,0);
});
test('ranked search supports Korean initial consonants and multiple terms',()=>{
 for(const q of ['ㄱㅇㅈㅂ','개인정보 점검']){const r=command(['search',q,'--json']);assert.equal(r.status,0,r.stderr);assert.ok(JSON.parse(r.stdout).some(s=>s.name==='kr-privacy-audit'));}
 const exact=command(['search','kr-seller-profit','--json']);assert.equal(JSON.parse(exact.stdout)[0].name,'kr-seller-profit');
 const multi=command(['search','정산 쇼핑몰','--helpers','--json']);assert.equal(multi.status,0,multi.stderr);assert.ok(JSON.parse(multi.stdout).every(s=>s.status==='helper-preview'));
 assert.notEqual(command(['search','***']).status,0);
});
