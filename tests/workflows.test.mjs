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

test('PII policy scenario review compares explicit expectations without granting access',async()=>{
 const {invoke}=await import('../scripts/mcp-tools.mjs');
 const {run:simulate}=await import('../skills/kr-pii-security/scripts/run.mjs');
 const x=example('pii-access-review'),r=runWorkflow('pii-access-review',x);
 assert.deepEqual(r.summary,{cases:8,matched:5,unexpectedAllow:1,unexpectedDeny:1,reasonMismatch:1});
 assert.equal(r.state,'mismatch-found');assert.equal(r.authorizationEnforced,false);assert.equal(r.auditPersisted,false);assert.equal(r.networkCalled,false);assert.equal(r.reviewRequired,true);
 assert.deepEqual(r.results.map(v=>v.status),['matched','matched','matched','matched','matched','unexpected-allow','unexpected-deny','reason-mismatch']);
 for(const c of x.cases){const {expectedDecision,expectedReason,...request}=c;const expected=simulate({...request,permissions:x.permissions,allowedReasons:x.allowedReasons});const row=r.results.find(v=>v.requestId===request.requestId);assert.deepEqual(row.auditPreview,expected.audit);assert.equal(row.actualDecision,expected.decision);assert.equal(row.actualReason,expected.reason);}
 assert.deepEqual(invoke('kr_workflow_pii_access_review',x),r);
 const cliResult=command(['workflow','pii-access-review'],JSON.stringify(x));assert.equal(cliResult.status,0,cliResult.stderr);assert.deepEqual(JSON.parse(cliResult.stdout),r);
 assert.ok(workflowMarkdown(r).includes('예상 외 허용: 1건'));
 assert.equal(runWorkflow('pii-access-review',{...x,cases:x.cases.slice(0,5)}).state,'expectations-matched');
 assert.deepEqual(runWorkflow('pii-access-review',{...x,permissions:[...x.permissions].reverse()}),r);
});
test('workflow schema validation rejects unknown nested fields and malformed policy expectations consistently',async()=>{
 const {invoke}=await import('../scripts/mcp-tools.mjs');
 for(const mutate of [
  x=>x.cases=[],x=>x.cases.push(x.cases[0]),x=>x.cases[0].expectedReason='explicit-deny',
  x=>x.cases[0].rawValue='PRIVATE_SENTINEL',x=>x.permissions[0].role='ADMIN',
  x=>x.cases[0].asOf='bad',x=>x.permissions[0].validUntil=x.permissions[0].validFrom,
  x=>x.unknown=true,x=>x.policyRef='bad ref',x=>x.cases=Array.from({length:101},(_,i)=>({...x.cases[0],requestId:'C-'+i}))
 ]){const x=example('pii-access-review');mutate(x);assert.throws(()=>runWorkflow('pii-access-review',x));assert.throws(()=>invoke('kr_workflow_pii_access_review',x));const p=command(['workflow','pii-access-review'],JSON.stringify(x));assert.notEqual(p.status,0);assert.equal(p.stdout,'');assert.ok(!p.stderr.includes('PRIVATE_SENTINEL'));}
 for(const id of ['seller-review','launch-review']){const x=example(id);x.override=true;assert.throws(()=>runWorkflow(id,x));assert.notEqual(command(['workflow',id],JSON.stringify(x)).status,0);}
 const x=example('seller-review');x.products[0].economics.override=true;assert.throws(()=>runWorkflow('seller-review',x));
});
