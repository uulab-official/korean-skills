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
const sample=()=>read('examples/workflows/seller-sensitivity.json'),run=q=>runWorkflow('seller-review',q);
const version=read('catalog.json').version;
test('unit economics overrides and exact attribution reconcile to scenario profit change',()=>{
 const q=sample(),before=structuredClone(q),r=run(q),p=r.portfolio,s=p.scenarios[0];
 assert.equal(p.base.profitBeforeTaxWon,75000);assert.equal(p.totalFixedCostWon,125000);
 assert.equal(s.salesWon,820000);assert.equal(s.variableCostWon,493000);assert.equal(s.contributionWon,327000);
 assert.equal(s.profitBeforeTaxWon,202000);assert.equal(s.profitChangeFromBaseWon,127000);
 assert.equal(s.targetVarianceWon,102000);
 assert.deepEqual(s.sensitivity.bridge,{volumeEffectWon:125000,priceEffectWon:20000,feeEffectWon:-3000,otherVariableCostEffectWon:-15000,totalEffectWon:127000});
 assert.equal(s.sensitivity.changedProducts.length,2);
 for(const c of s.sensitivity.changedProducts){
  const original=q.products.find(p=>p.sku===c.sku).economics;
  const {sku,...changes}=q.portfolio.scenarios[0].economicsOverrides.find(x=>x.sku===c.sku);
  assert.equal(c.after.contributionWon,seller({...original,...changes}).contribution);
 }
 assert.equal(p.scenarios[1].profitBeforeTaxWon,200000);assert.ok(!Object.hasOwn(p.scenarios[1],'sensitivity'));
 assert.equal(r.settlement.deltaWon,-100);assert.deepEqual(q,before);
 assert.deepEqual(invoke('kr_workflow_seller_review',q),r);
 assert.ok(workflowMarkdown(r).includes('손익 변화 원인 분석'));
});
test('zero units, explicit empty costs and fee rounding overrides are handled without implicit defaults',()=>{
 const q=sample(),s=q.portfolio.scenarios[0];
 s.quantities=[{sku:'DEMO-001',units:1},{sku:'DEMO-002',units:0}];
 s.economicsOverrides=[{sku:'DEMO-001',price:101,costs:[],feeRateBps:50,rounding:'ceil'}];
 const p=run(q).portfolio,r=p.scenarios[0],c=r.sensitivity.changedProducts[0];
 assert.equal(c.after.feeWon,1);assert.equal(c.after.nonFeeVariableCostWon,0);
 assert.equal(r.profitBeforeTaxWon,-124900);
 assert.equal(r.sensitivity.bridge.totalEffectWon,r.profitBeforeTaxWon-p.base.profitBeforeTaxWon);
 s.economicsOverrides[0].rounding='floor';
 assert.equal(run(q).portfolio.scenarios[0].sensitivity.changedProducts[0].after.feeWon,0);
});
test('missing baseline quantity or fixed cost prevents unsupported bridge claims',()=>{
 const q=sample();delete q.products[0].plannedUnits;
 const p=run(q).portfolio;assert.equal(p.base.profitBeforeTaxWon,null);
 assert.equal(p.scenarios[0].profitBeforeTaxWon,202000);assert.equal(p.scenarios[0].sensitivity.bridge,null);
 delete q.products[0].economics.fixedCost;
 const s=run(q).portfolio.scenarios[0];assert.equal(s.profitBeforeTaxWon,null);
 assert.equal(s.sensitivity.bridge,null);assert.equal(s.sensitivity.changedProducts.length,2);
});
test('unknown, repeated, empty, unsafe and fixed-cost overrides fail closed',()=>{
 for(const change of [
  s=>s.economicsOverrides=[],s=>s.economicsOverrides=[{sku:'DEMO-001'}],
  s=>s.economicsOverrides.push({...s.economicsOverrides[0]}),
  s=>s.economicsOverrides[0].sku='UNKNOWN',s=>s.economicsOverrides[0].fixedCost=0,
  s=>s.economicsOverrides[0].price=0,s=>s.economicsOverrides[0].feeRateBps=10001,
  s=>s.economicsOverrides[0].costs=[-1],s=>s.economicsOverrides[0].rounding='unknown',
  s=>s.economicsOverrides[0].price=Number.MAX_SAFE_INTEGER
 ]){
  const q=sample();change(q.portfolio.scenarios[0]);assert.throws(()=>run(q));assert.throws(()=>invoke('kr_workflow_seller_review',q));
 }
});
test('sensitivity exports signed effects, override assumptions and input-rebuild evidence',t=>{
 const q=read('examples/reports/seller-sensitivity.json'),files=reportFiles(buildReport('seller-review',q,version));
 assert.ok(files.get('portfolio-sensitivity.csv').includes('"-15000"'));
 assert.ok(files.get('portfolio-overrides.csv').includes('"DEMO-001"'));
 assert.ok(files.get('report.html').includes('상품별 단위 경제성 변경'));
 const dir=mkdtempSync(join(tmpdir(),'ks-sensitivity-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const out=join(dir,'report');assert.equal(writeReport(out,files).integrityVerified,true);
 assert.equal(verifyReportInput(out,q,version).inputRebuildMatched,true);
 const old=reportFiles(buildReport('seller-review',read('examples/reports/seller-portfolio.json'),version));
 assert.equal(old.has('portfolio-sensitivity.csv'),false);assert.equal(old.has('portfolio-overrides.csv'),false);
 const plan={steps:[{id:'seller',target:'workflow:seller-review',input:q.input}]};
 const review=reviewWorkflow(plan);assert.equal(review.state,'review-ready');
 assert.deepEqual(runReviewedWorkflow(plan,review.reviewSha256).steps[0].result,run(q.input));
});
test('attribution invariant holds for a bounded matrix of positive and negative margins',()=>{
 const q=sample(),s=q.portfolio.scenarios[0];
 for(const units of [0,1,19])for(const price of [100,10001,30000])for(const rate of [0,501,10000]){
  s.quantities[0].units=units;s.economicsOverrides=[{sku:'DEMO-001',price,feeRateBps:rate,costs:[1000],rounding:'half-up'}];
  const p=run(q).portfolio,alt=p.scenarios[0],b=alt.sensitivity.bridge;
  assert.equal(b.volumeEffectWon+b.priceEffectWon+b.feeEffectWon+b.otherVariableCostEffectWon,b.totalEffectWon);
  assert.equal(b.totalEffectWon,alt.profitBeforeTaxWon-p.base.profitBeforeTaxWon);
 }
});
