import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {runWorkflow,workflowMarkdown} from '../scripts/workflows.mjs';
import {invoke} from '../scripts/mcp-tools.mjs';
import {reviewWorkflow,runReviewedWorkflow} from '../scripts/reviewed-workflow.mjs';
import {buildReport,reportFiles} from '../scripts/reports.mjs';
import {writeReport,verifyReportInput} from '../scripts/report-io.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const sample=()=>read('examples/workflows/seller-portfolio.json'),run=x=>runWorkflow('seller-review',x);
const version=read('catalog.json').version;
test('portfolio sums explicit product costs and deducts shared period costs once',()=>{
 const q=sample(),before=structuredClone(q),r=run(q),p=r.portfolio;
 assert.equal(p.productCount,2);assert.equal(p.productFixedCostWon,95000);assert.equal(p.sharedFixedCostWon,30000);assert.equal(p.totalFixedCostWon,125000);
 assert.equal(p.state,'calculated');assert.deepEqual(p.missingFixedCostSkus,[]);
 assert.deepEqual(p.base,{scenarioId:'base',state:'calculated',missingQuantitySkus:[],plannedUnits:30,salesWon:500000,
  variableCostWon:300000,contributionWon:200000,contributionMarginBps:4000,profitBeforeTaxWon:75000,targetVarianceWon:-25000,profitChangeFromBaseWon:0});
 assert.equal(p.scenarios[0].profitBeforeTaxWon,200000);
 assert.equal(p.scenarios[0].profitChangeFromBaseWon,125000);
 assert.equal(p.scenarios[0].targetVarianceWon,100000);
 assert.equal(p.scenarios[1].profitBeforeTaxWon,-40000);
 assert.equal(p.scenarios[1].profitChangeFromBaseWon,-115000);
 assert.equal(r.settlement.deltaWon,-100);
 assert.ok(r.warnings.some(w=>w.code==='portfolio-target-shortfall'));
 assert.equal(p.actualProfitVerified,false);assert.equal(r.ordersPlaced,false);
 assert.deepEqual(q,before);
 assert.deepEqual(invoke('kr_workflow_seller_review',q),r);
 assert.ok(workflowMarkdown(r).includes('공통 고정비'));
 assert.ok(!Object.hasOwn(run(read('examples/workflows/seller-review.json')),'portfolio'));
});
test('missing costs or baseline quantities remain unknown, never assumed zero',()=>{
 const q=sample();delete q.products[1].economics.fixedCost;
 const p=run(q).portfolio;
 assert.deepEqual(p.missingFixedCostSkus,['DEMO-002']);assert.equal(p.totalFixedCostWon,null);
 assert.equal(p.base.profitBeforeTaxWon,null);assert.ok(p.scenarios.every(s=>s.state==='inputs-incomplete'&&s.profitBeforeTaxWon===null));
 const r=sample();delete r.products[0].plannedUnits;
 const missing=run(r).portfolio;
 assert.deepEqual(missing.base.missingQuantitySkus,['DEMO-001']);assert.equal(missing.base.salesWon,null);
 assert.equal(missing.scenarios[0].profitBeforeTaxWon,200000);assert.equal(missing.scenarios[0].profitChangeFromBaseWon,null);
 for(const p of r.products){p.plannedUnits=0;p.economics.fixedCost=0;}
 r.portfolio.sharedFixedCostWon=0;delete r.portfolio.targetProfitWon;
 const zero=run(r).portfolio.base;
 assert.equal(zero.plannedUnits,0);assert.equal(zero.salesWon,0);assert.equal(zero.profitBeforeTaxWon,0);
 assert.equal(zero.contributionMarginBps,null);assert.equal(zero.targetVarianceWon,null);
});
test('rejects incomplete or repeated alternate SKU quantities, reserved IDs and unsafe arithmetic',()=>{
 for(const mutate of [
  q=>q.portfolio.scenarios[0].quantities.pop(),
  q=>q.portfolio.scenarios[0].quantities[1].sku='DEMO-001',
  q=>q.portfolio.scenarios[0].quantities[1].sku='UNKNOWN',
  q=>q.portfolio.scenarios[0].quantities[1].units=-1,
  q=>q.portfolio.scenarios[0].id='BASE',
  q=>q.portfolio.scenarios[1].id='GROWTH',
  q=>q.portfolio.scenarios[0].quantities[0].units=Number.MAX_SAFE_INTEGER,
  q=>q.portfolio.sharedFixedCostWon=Number.MAX_SAFE_INTEGER,
  q=>delete q.portfolio.sharedFixedCostWon,
  q=>q.portfolio.unknown=true,
  q=>q.portfolio.scenarios=Array.from({length:11},(_,i)=>({...q.portfolio.scenarios[0],id:'s'+i}))
 ]){const q=sample();mutate(q);assert.throws(()=>run(q));assert.throws(()=>invoke('kr_workflow_seller_review',q));}
});
test('reports export portfolio scenarios, evidence scopes and verified manifest without altering old outputs',t=>{
 const envelope=read('examples/reports/seller-portfolio.json'),result=buildReport('seller-review',envelope,version);
 const files=reportFiles(result);
 assert.ok(files.has('products.csv'));assert.ok(files.has('settlement.csv'));assert.ok(files.has('portfolio.csv'));
 assert.ok(files.get('portfolio.csv').includes('"growth"'));assert.ok(files.get('portfolio.csv').includes('"-40000"'));
 assert.ok(files.get('report.html').includes('전체 상품 판매량 시나리오'));
 assert.ok(result.report.evidence.some(e=>e.scope==='portfolio:costs'));
 assert.ok(result.report.evidence.some(e=>e.scope==='portfolio:scenario:growth'));
 const old=reportFiles(buildReport('seller-review',read('examples/reports/seller-review.json'),version));
 assert.equal(old.has('portfolio.csv'),false);
 const temp=mkdtempSync(join(tmpdir(),'ks-portfolio-'));t.after(()=>rmSync(temp,{recursive:true,force:true}));
 const dest=join(temp,'report');assert.equal(writeReport(dest,files).integrityVerified,true);
 assert.equal(verifyReportInput(dest,envelope,version).inputRebuildMatched,true);
});
test('CLI, MCP and reviewed local workflow use identical portfolio results',()=>{
 const q=sample(),expected=run(q),cli=fileURLToPath(new URL('scripts/ks.mjs',root));
 const result=spawnSync(process.execPath,[cli,'workflow','seller-review'],{input:JSON.stringify(q),encoding:'utf8',timeout:20000});
 assert.equal(result.status,0,result.stderr);assert.deepEqual(JSON.parse(result.stdout),expected);
 const plan={steps:[{id:'seller',target:'workflow:seller-review',input:q}]};
 const review=reviewWorkflow(plan);assert.equal(review.state,'review-ready');
 assert.deepEqual(runReviewedWorkflow(plan,review.reviewSha256).steps[0].result,expected);
});
