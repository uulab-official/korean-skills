import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runWorkflow,workflowMarkdown} from '../scripts/workflows.mjs';
import {run as seller} from '../skills/kr-seller-profit/scripts/run.mjs';
import {invoke} from '../scripts/mcp-tools.mjs';
import {reviewWorkflow,runReviewedWorkflow} from '../scripts/reviewed-workflow.mjs';
import {buildReport,reportFiles} from '../scripts/reports.mjs';
import {writeReport,verifyReportInput} from '../scripts/report-io.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const sample=()=>read('examples/workflows/seller-goals.json'),run=q=>runWorkflow('seller-review',q);
const version=read('catalog.json').version;
test('fixed mix and tick-aligned price find the minimum feasible target conditions',()=>{
 const q=sample(),before=structuredClone(q),r=run(q),[be,goal,price,limited]=r.portfolio.goalPlans;
 assert.equal(be.bundleContributionWon,20000);
 assert.deepEqual(be.solution,{bundles:7,plannedUnits:21,salesWon:350000,profitBeforeTaxWon:15000,
  quantities:[{sku:'DEMO-001',units:14},{sku:'DEMO-002',units:7}]});
 assert.equal(goal.solution.bundles,12);assert.equal(goal.solution.plannedUnits,36);
 assert.equal(goal.solution.profitBeforeTaxWon,115000);
 assert.equal(price.solution.priceWon,21400);
 assert.equal(price.solution.profitBeforeTaxWon,101600);
 assert.equal(price.solution.previousPriceWon,21300);
 assert.equal(price.solution.previousProfitBeforeTaxWon,99700);
 assert.equal(limited.state,'no-solution');assert.equal(limited.reason,'bundle-limit');
 assert.equal(limited.minimumBundlesUncapped,12);assert.equal(limited.solution,null);
 assert.equal(r.portfolio.base.profitBeforeTaxWon,75000);assert.deepEqual(q,before);
 assert.deepEqual(invoke('kr_workflow_seller_review',q),r);
 assert.ok(workflowMarkdown(r).includes('목표 손익 역산'));
 assert.ok(!Object.hasOwn(run(read('examples/workflows/seller-portfolio.json')).portfolio,'goalPlans'));
});
test('missing inputs, negative contribution, zero capacity and zero units are not guessed',()=>{
 const q=sample();delete q.products[0].economics.fixedCost;
 assert.ok(run(q).portfolio.goalPlans.every(g=>g.state==='inputs-incomplete'&&g.solution===null));
 const r=sample();delete r.products[0].plannedUnits;
 const result=run(r).portfolio.goalPlans;
 assert.equal(result[1].solution.bundles,12);assert.equal(result[2].state,'inputs-incomplete');
 const z=sample();z.products[0].plannedUnits=0;
 assert.equal(run(z).portfolio.goalPlans[2].state,'not-applicable');
 z.portfolio.goalPlans[0].maxBundles=0;
 assert.equal(run(z).portfolio.goalPlans[0].reason,'bundle-limit');
 for(const p of z.products){p.economics.fixedCost=0;p.economics.costs=[30000];}
 z.portfolio.sharedFixedCostWon=0;
 const neg=run(z).portfolio.goalPlans;
 assert.equal(neg[0].solution.bundles,0);assert.equal(neg[1].reason,'nonpositive-bundle-contribution');
});
test('price search agrees with exhaustive enumeration across rounding modes, rates and ticks',()=>{
 const q=sample(),a=q.products[0],b=q.products[1];
 q.portfolio.scenarios=[];q.portfolio.sharedFixedCostWon=0;
 a.economics.fixedCost=0;b.economics.fixedCost=0;b.plannedUnits=0;a.plannedUnits=3;
 a.economics.price=19;a.economics.costs=[7];
 for(const rounding of ['floor','ceil','half-up'])for(const rate of [0,501,5000,9999,10000])for(const step of [1,4]){
  a.economics.rounding=rounding;a.economics.feeRateBps=rate;
  q.portfolio.goalPlans=[{id:'price',kind:'single-price',targetProfitWon:9,sku:a.sku,minPriceWon:1,maxPriceWon:40,priceStepWon:step}];
  const g=run(q).portfolio.goalPlans[0];
  let expected=null;
  for(let price=1;price<=40;price+=step){
   if(seller({...a.economics,price}).contribution*3>=9){expected=price;break;}
  }
  assert.equal(g.solution?.priceWon??null,expected);
  assert.equal(g.state,expected===null?'no-solution':'solution-found');
  assert.equal(g.lastSearchablePriceWon,1+Math.floor(39/step)*step);
 }
});
test('invalid goal shapes, duplicate references and unsafe outputs fail closed',()=>{
 for(const change of [
  q=>q.portfolio.goalPlans[0].quantities.pop(),
  q=>q.portfolio.goalPlans[0].quantities[1].sku='DEMO-001',
  q=>q.portfolio.goalPlans[0].quantities.forEach(r=>r.units=0),
  q=>q.portfolio.goalPlans[1].id='BREAK-EVEN',
  q=>q.portfolio.goalPlans[0].id='base',
  q=>q.portfolio.goalPlans[2].sku='UNKNOWN',
  q=>q.portfolio.goalPlans[2].minPriceWon=30001,
  q=>q.portfolio.goalPlans[2].priceStepWon=0,
  q=>q.portfolio.goalPlans[2].extra=true,
  q=>q.portfolio.goalPlans[0].targetProfitWon=-1,
  q=>q.portfolio.goalPlans[0].quantities[0].units=Number.MAX_SAFE_INTEGER,
  q=>q.portfolio.goalPlans=[]
 ]){const q=sample();change(q);assert.throws(()=>run(q));assert.throws(()=>invoke('kr_workflow_seller_review',q));}
});
test('goal report exports and verifies the new file with optional evidence scope',t=>{
 const q=read('examples/reports/seller-goals.json'),bundle=buildReport('seller-review',q,version),files=reportFiles(bundle);
 assert.ok(files.get('portfolio-goals.csv').includes('"21400"'));
 assert.ok(files.get('report.html').includes('목표 손익 역산'));
 assert.ok(bundle.report.evidence.some(e=>e.scope==='portfolio:goal:price-goal'));
 const dir=mkdtempSync(join(tmpdir(),'ks-goals-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const out=join(dir,'report');assert.equal(writeReport(out,files).integrityVerified,true);
 assert.equal(verifyReportInput(out,q,version).inputRebuildMatched,true);
 const old=reportFiles(buildReport('seller-review',read('examples/reports/seller-portfolio.json'),version));
 assert.equal(old.has('portfolio-goals.csv'),false);
 const plan={steps:[{id:'seller',target:'workflow:seller-review',input:q.input}]};
 const review=reviewWorkflow(plan);assert.equal(review.state,'review-ready');
 assert.deepEqual(runReviewedWorkflow(plan,review.reviewSha256).steps[0].result,run(q.input));
});
