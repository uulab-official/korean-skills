// SPDX-License-Identifier: Apache-2.0
import {run as seller} from '../skills/kr-seller-profit/scripts/run.mjs';
import {run as inventory} from '../skills/kr-inventory-analysis/scripts/run.mjs';
import {run as reconcile} from '../skills/kr-settlement-reconcile/scripts/run.mjs';
import {run as launch} from '../skills/kr-service-launch/scripts/run.mjs';
import {run as audit} from '../skills/kr-privacy-audit/scripts/run.mjs';
import {run as simulateAccess} from '../skills/kr-pii-security/scripts/run.mjs';
import {workflowSchemas,matches} from './mcp-schemas.mjs';

export const workflows=[
 {id:'seller-review',title:'쇼핑몰 마진·재고·정산 종합 검토',skills:['kr-seller-profit','kr-inventory-analysis','kr-settlement-reconcile']},
 {id:'launch-review',title:'한국 서비스 출시 검토 자료 통합',skills:['kr-service-launch','kr-privacy-audit']},
 {id:'pii-access-review',title:'개인정보 접근권한 시나리오 회귀 검토',skills:['kr-pii-security']}
];
function obj(v,key){if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('Expected object: '+key);return v;}
function list(v,key,max){if(!Array.isArray(v)||v.length>max)throw new Error('Invalid array: '+key);return v;}
function id(v,key){if(typeof v!=='string'||! /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))throw new Error('Invalid identifier: '+key);return v;}
function nonneg(v,key){if(!Number.isSafeInteger(v)||v<0)throw new Error('Invalid nonnegative integer: '+key);return BigInt(v);}
function safe(v){if(v>BigInt(Number.MAX_SAFE_INTEGER)||v<BigInt(Number.MIN_SAFE_INTEGER))throw new Error('Result outside safe integer range');return Number(v);}
function date(v,key){if(typeof v!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000'))throw new Error('Invalid date: '+key);const t=new Date(v+'T00:00:00.000Z');if(!Number.isFinite(+t)||t.toISOString().slice(0,10)!==v)throw new Error('Invalid date: '+key);return v;}
function period(v){obj(v,'period');const start=date(v.start,'period.start'),end=date(v.end,'period.end');if(start>end)throw new Error('Period is reversed');return {start,end};}
// Portfolio mode is opt-in. Product fixed costs must be explicitly known,
// even when units are zero. Shared period costs are deducted exactly once.
function sellerPortfolio(input,products){
 const config=input.portfolio,source=new Map(input.products.map(p=>[p.sku,p]));
 const bySku=new Map(products.map(p=>[p.sku,p]));
 const missingFixedCostSkus=input.products.filter(p=>!Object.hasOwn(p.economics,'fixedCost')).map(p=>p.sku);
 const shared=nonneg(config.sharedFixedCostWon,'sharedFixedCostWon');
 const target=Object.hasOwn(config,'targetProfitWon')?nonneg(config.targetProfitWon,'targetProfitWon'):null;
 const fixed=missingFixedCostSkus.length?null:input.products.reduce((n,p)=>n+nonneg(p.economics.fixedCost,'fixedCost'),0n);
 const totalFixed=fixed===null?null:fixed+shared;
 const baseUnits=new Map(input.products.filter(p=>p.plannedUnits!=null).map(p=>[p.sku,nonneg(p.plannedUnits,'plannedUnits')]));
 function calculate(scenarioId,quantities,overrides=new Map()){
  const missingQuantitySkus=products.filter(p=>!quantities.has(p.sku)).map(p=>p.sku);
  const complete=!missingQuantitySkus.length&&fixed!==null;
  const common={scenarioId,state:complete?'calculated':'inputs-incomplete',missingQuantitySkus};
  if(!complete)return {...common,plannedUnits:null,salesWon:null,variableCostWon:null,contributionWon:null,
   contributionMarginBps:null,profitBeforeTaxWon:null,targetVarianceWon:null,profitChangeFromBaseWon:null};
  let units=0n,sales=0n,variable=0n,contribution=0n;
  for(const [sku,n] of quantities){
   const alt=overrides.get(sku),e=alt?.economics??source.get(sku).economics,u=alt?.unit??bySku.get(sku).unitEconomics;
   units+=n;sales+=nonneg(e.price,'price')*n;
   variable+=BigInt(u.totalVariableCost)*n;contribution+=BigInt(u.contribution)*n;
  }
  if(sales-variable!==contribution)throw new Error('Portfolio arithmetic invariant failed');
  const profit=contribution-totalFixed;
  return {...common,plannedUnits:safe(units),salesWon:safe(sales),variableCostWon:safe(variable),
   contributionWon:safe(contribution),contributionMarginBps:sales===0n?null:safe(contribution*10000n/sales),
   profitBeforeTaxWon:safe(profit),targetVarianceWon:target===null?null:safe(profit-target),profitChangeFromBaseWon:null};
 }
 const base=calculate('base',baseUnits),seen=new Set(['base']),scenarios=[];
 for(const s of config.scenarios??[]){
  if(seen.has(s.id.toLowerCase()))throw new Error('Duplicate or reserved scenario reference');
  seen.add(s.id.toLowerCase());
  const quantities=new Map();
  for(const row of s.quantities){
   if(!bySku.has(row.sku)||quantities.has(row.sku))throw new Error('Unknown or duplicate scenario SKU');
   quantities.set(row.sku,nonneg(row.units,'scenario units'));
  }
  if(quantities.size!==products.length)throw new Error('Each scenario must include every SKU');
  const overrides=new Map();
  for(const row of s.economicsOverrides??[]){
   const {sku,...changes}=row;
   if(!bySku.has(sku)||overrides.has(sku)||!Object.keys(changes).length)
    throw new Error('Unknown, duplicate or empty scenario economics override');
   const economics={...source.get(sku).economics,...changes};
   // Fixed costs are immutable in a volume/economics sensitivity scenario.
   // Reuse the exact standalone unit-fee rounding implementation.
   const unit=seller(economics);
   overrides.set(sku,{economics,unit,fields:Object.keys(changes).sort()});
  }
  const result=calculate(s.id,quantities,overrides);
  if(overrides.size){
   const changedProducts=[...overrides].map(([sku,a])=>{
    const old=source.get(sku).economics,u=bySku.get(sku).unitEconomics;
    return {sku,fields:a.fields,units:safe(quantities.get(sku)),
     before:{priceWon:old.price,feeRateBps:old.feeRateBps,rounding:old.rounding,feeWon:u.fee,nonFeeVariableCostWon:u.totalVariableCost-u.fee,contributionWon:u.contribution},
     after:{priceWon:a.economics.price,feeRateBps:a.economics.feeRateBps,rounding:a.economics.rounding,feeWon:a.unit.fee,nonFeeVariableCostWon:a.unit.totalVariableCost-a.unit.fee,contributionWon:a.unit.contribution}};
   });
   let bridge=null;
   if(base.profitBeforeTaxWon!==null&&result.profitBeforeTaxWon!==null){
    let volume=0n,price=0n,fee=0n,cost=0n;
    for(const [sku,n] of quantities){
     const u=bySku.get(sku).unitEconomics;
     volume+=(n-baseUnits.get(sku))*BigInt(u.contribution);
     const a=overrides.get(sku);
     if(!a)continue;
     price+=(BigInt(a.economics.price)-BigInt(source.get(sku).economics.price))*n;
     fee+=(BigInt(u.fee)-BigInt(a.unit.fee))*n;
     cost+=(BigInt(u.totalVariableCost-u.fee)-BigInt(a.unit.totalVariableCost-a.unit.fee))*n;
    }
    const total=volume+price+fee+cost;
    if(total!==BigInt(result.profitBeforeTaxWon)-BigInt(base.profitBeforeTaxWon))
     throw new Error('Portfolio sensitivity bridge invariant failed');
    bridge={volumeEffectWon:safe(volume),priceEffectWon:safe(price),feeEffectWon:safe(fee),
     otherVariableCostEffectWon:safe(cost),totalEffectWon:safe(total)};
   }
   result.sensitivity={changedProducts,bridge,
    attributionOrder:'volume-at-base-unit-contribution-then-price-fee-cost-at-scenario-volume'};
  }
  if(base.profitBeforeTaxWon!==null&&result.profitBeforeTaxWon!==null)
   result.profitChangeFromBaseWon=safe(BigInt(result.profitBeforeTaxWon)-BigInt(base.profitBeforeTaxWon));
  scenarios.push(result);
 }
 if(base.profitBeforeTaxWon!==null)base.profitChangeFromBaseWon=0;
 const goalPlans=[],goalIds=new Set();
 // All price computations use the existing helper's fee rounding. Search
 // over integer ticks: price - rounded proportional fee is nondecreasing
 // for the supported 0..10000 bps rates and all three rounding modes.
 for(const goal of config.goalPlans??[]){
  const {id:goalId,kind,targetProfitWon}=goal;
  if(goalIds.has(goalId.toLowerCase())||goalId.toLowerCase()==='base')
   throw new Error('Duplicate or reserved goal reference');
  goalIds.add(goalId.toLowerCase());
  const wanted=BigInt(targetProfitWon);
  const required=totalFixed===null?null:totalFixed+wanted;
  const common={goalId,kind,targetProfitWon,requiredContributionWon:required===null?null:safe(required)};
  if(kind==='fixed-mix'){
   const mix=new Map();
   for(const row of goal.quantities){
    if(!bySku.has(row.sku)||mix.has(row.sku))throw new Error('Unknown or duplicate goal SKU');
    mix.set(row.sku,nonneg(row.units,'mix units'));
   }
   if(mix.size!==products.length||![...mix.values()].some(n=>n>0n))
    throw new Error('Goal mix must specify every SKU and a positive bundle quantity');
   const cap=BigInt(goal.maxBundles);
   let units=0n,revenue=0n,contribution=0n;
   for(const [sku,n] of mix){
    units+=n;revenue+=BigInt(source.get(sku).economics.price)*n;
    contribution+=BigInt(bySku.get(sku).unitEconomics.contribution)*n;
   }
   let count=null,reason=null;
   if(required===null)reason='missing-fixed-cost';
   else if(required===0n)count=0n;
   else if(contribution<=0n)reason='nonpositive-bundle-contribution';
   else{
    const needed=(required+contribution-1n)/contribution;
    if(needed>cap)reason='bundle-limit';
    else count=needed;
   }
   const solution=count===null?null:{
    bundles:safe(count),plannedUnits:safe(units*count),salesWon:safe(revenue*count),
    profitBeforeTaxWon:safe(contribution*count-totalFixed),
    quantities:[...mix].map(([sku,n])=>({sku,units:safe(n*count)}))
   };
   goalPlans.push({...common,state:solution?'solution-found':required===null?'inputs-incomplete':'no-solution',
    reason,maxBundles:goal.maxBundles,bundleUnits:safe(units),bundleSalesWon:safe(revenue),
    bundleContributionWon:safe(contribution),
    minimumBundlesUncapped:required===null?null:required===0n?0:contribution<=0n?null:safe((required+contribution-1n)/contribution),
    solution});
  }else{
   if(!bySku.has(goal.sku)||goal.minPriceWon>goal.maxPriceWon)throw new Error('Invalid price-search SKU or bounds');
   const sku=goal.sku,e=source.get(sku).economics,u=bySku.get(sku).unitEconomics;
   const min=BigInt(goal.minPriceWon),max=BigInt(goal.maxPriceWon),step=BigInt(goal.priceStepWon);
   const ticks=(max-min)/step,last=min+ticks*step;
   const n=baseUnits.get(sku);
   let reason=null,solution=null;
   if(base.profitBeforeTaxWon===null)reason='missing-base-input';
   else if(n===0n)reason='zero-selected-units';
   else{
    // Reuse the exact existing helper, with equivalent collapsed non-fee
    // costs. Its safe-integer validation also applies to each candidate.
    const cost=u.totalVariableCost-u.fee;
    const other=BigInt(base.profitBeforeTaxWon)-BigInt(u.contribution)*n;
    const at=tick=>{
     const price=min+tick*step;
     const unit=seller({...e,price:safe(price),costs:[cost],fixedCost:0});
     return {price,unit,profit:other+BigInt(unit.contribution)*n};
    };
    if(at(ticks).profit<wanted)reason='price-limit';
    else{
     let lo=0n,hi=ticks;
     while(lo<hi){
      const mid=(lo+hi)/2n;
      if(at(mid).profit>=wanted)hi=mid;else lo=mid+1n;
     }
     const best=at(lo),previous=lo===0n?null:at(lo-1n);
     if(best.profit<wanted||previous&&previous.profit>=wanted)throw new Error('Price search invariant failed');
     solution={priceWon:safe(best.price),selectedUnits:safe(n),unitFeeWon:best.unit.fee,
      unitContributionWon:best.unit.contribution,unitMarginBps:best.unit.marginBps,
      profitBeforeTaxWon:safe(best.profit),previousPriceWon:previous?safe(previous.price):null,
      previousProfitBeforeTaxWon:previous?safe(previous.profit):null};
    }
   }
   goalPlans.push({...common,state:solution?'solution-found':reason==='missing-base-input'?'inputs-incomplete':reason==='zero-selected-units'?'not-applicable':'no-solution',
    reason,sku,basePriceWon:e.price,minPriceWon:goal.minPriceWon,maxPriceWon:goal.maxPriceWon,
    priceStepWon:goal.priceStepWon,lastSearchablePriceWon:safe(last),solution});
  }
 }
 return {state:base.state,productCount:products.length,missingFixedCostSkus,
  productFixedCostWon:fixed===null?null:safe(fixed),sharedFixedCostWon:safe(shared),
  totalFixedCostWon:totalFixed===null?null:safe(totalFixed),targetProfitWon:target===null?null:safe(target),
  base,scenarios,...(goalPlans.length?{goalPlans,goalAssumptions:'Fixed mix uses whole bundles at baseline economics; price search changes one SKU on the supplied grid with baseline quantities and fixed costs unchanged. No demand or capacity forecast.'}:{}),actualProfitVerified:false,sharedCostDeductedOnce:true,
  limitation:scenarios.some(s=>s.sensitivity)?
   'Projected scenarios use supplied quantities and explicit unit-economics overrides; period fixed costs are unchanged. Attribution uses base unit contribution for volume, then scenario volume for price, fee and cost. No forecast or tax determination.':
   'Projected volume scenarios using the same supplied unit economics and period fixed costs. Check for duplicate cost allocation; settlement remains separate. No forecast or tax determination.'};
}
function sellerReview(input){
 obj(input,'input');const range=period(input.period),rows=list(input.products,'products',100);if(rows.length===0)throw new Error('At least one product is required');
 const seen=new Set(),warnings=[];
 const products=rows.map(p=>{
  obj(p,'product');const sku=id(p.sku,'sku');if(seen.has(sku))throw new Error('Duplicate product SKU');seen.add(sku);
  const e=obj(p.economics,'economics'),unit=seller(e);
  let scenario=null;
  if(p.plannedUnits!==undefined&&p.plannedUnits!==null){
   const units=nonneg(p.plannedUnits,'plannedUnits'),fixed=nonneg(e.fixedCost??0,'fixedCost');
   scenario={plannedUnits:Number(units),salesWon:safe(nonneg(e.price,'price')*units),contributionWon:safe(BigInt(unit.contribution)*units),profitBeforeTaxWon:safe(BigInt(unit.contribution)*units-fixed),scope:'user-supplied scenario, not realized profit'};
  }
  const stock=p.inventory==null?null:inventory(p.inventory);
  const flags=[];
  if(unit.contribution<0)flags.push('negative-unit-contribution');
  else if(unit.contribution===0)flags.push('zero-unit-contribution');
  if(scenario&&scenario.profitBeforeTaxWon<0)flags.push('planned-period-loss');
  if(!scenario)flags.push('missing-planned-units');
  if(!stock)flags.push('missing-inventory');
  else if(stock.suggestedOrderUnits>0)flags.push('reorder-review');
  for(const code of flags)warnings.push({scope:sku,code});
  return {sku,unitEconomics:unit,scenario,inventory:stock,flags};
 });
 const settlement=input.settlement==null?null:reconcile(input.settlement);
 if(!settlement)warnings.push({scope:'settlement',code:'missing-settlement'});
 else if(settlement.unmatchedCount>0)warnings.push({scope:'settlement',code:'settlement-mismatch'});
 const portfolio=Object.hasOwn(input,'portfolio')?sellerPortfolio(input,products):null;
 if(portfolio){
  for(const sku of portfolio.missingFixedCostSkus)warnings.push({scope:sku,code:'portfolio-fixed-cost-missing'});
  if(portfolio.state==='inputs-incomplete')warnings.push({scope:'portfolio',code:'portfolio-inputs-incomplete'});
  if(portfolio.base.profitBeforeTaxWon!==null&&portfolio.base.profitBeforeTaxWon<0)warnings.push({scope:'portfolio',code:'portfolio-planned-loss'});
  if(portfolio.base.targetVarianceWon!==null&&portfolio.base.targetVarianceWon<0)warnings.push({scope:'portfolio',code:'portfolio-target-shortfall'});
 }
 return {schemaVersion:1,workflow:'seller-review',period:range,products,settlement,warnings,...(portfolio?{portfolio}:{}),reviewRequired:true,networkCalled:false,ordersPlaced:false,limitations:['KRW inputs and fees are supplied by the user; current channel terms and tax treatment are not verified.','Product scenarios and reported settlement are separate; do not treat projected profit as realized profit or sum shared fixed costs twice.','Inventory output is a reorder-review suggestion, not a purchase authorization.']};
}
function launchReview(input){
 obj(input,'input');const asOf=date(input.asOf,'asOf');
 const checklist=launch({items:input.items??[]});
 const privacy=input.files==null?null:audit({files:input.files});
 const reviewReasons=[];
 if(checklist.unresolved.length)reviewReasons.push('unresolved-checklist-items');
 if(!privacy)reviewReasons.push('no-code-evidence-supplied');
 else {if(privacy.matchedHints)reviewReasons.push('lexical-hints-to-review');if(privacy.truncated)reviewReasons.push('privacy-findings-truncated');}
 reviewReasons.push('independent-evidence-and-policy-review-required');
 return {schemaVersion:1,workflow:'launch-review',asOf,state:'review-required',checklist,privacy,reviewReasons,legalApproval:false,storeApproval:false,networkCalled:false,limitations:['Checklist statuses and evidence references are user-supplied, not independently verified.','Privacy findings are lexical hints from supplied files; absent findings do not demonstrate absence of personal data.','Current law, platform policy, actual data flow and release approval require separate review.']};
}
function piiAccessReview(input){
 const {policyRef,allowedReasons,permissions,cases}=input,seen=new Set();
 const summary={cases:cases.length,matched:0,unexpectedAllow:0,unexpectedDeny:0,reasonMismatch:0};
 // Each case uses the same supplied policy and the existing single-request
 // evaluator. The caller's expected decision is never used to grant access.
 const results=cases.map(test=>{
  const {expectedDecision,expectedReason,...request}=test;
  if(seen.has(request.requestId))throw new Error('Duplicate policy test request reference');
  seen.add(request.requestId);
  if(expectedReason!==undefined&&(expectedReason==='policy-match')!==(expectedDecision==='allow-simulation'))throw new Error('Inconsistent expected policy decision and reason');
  const simulation=simulateAccess({...request,allowedReasons,permissions});
  let status='matched';
  if(simulation.decision!==expectedDecision)status=simulation.decision==='allow-simulation'?'unexpected-allow':'unexpected-deny';
  else if(expectedReason!==undefined&&expectedReason!==simulation.reason)status='reason-mismatch';
  const counter={'matched':'matched','unexpected-allow':'unexpectedAllow','unexpected-deny':'unexpectedDeny','reason-mismatch':'reasonMismatch'}[status];
  summary[counter]++;
  return {requestId:request.requestId,expectedDecision,expectedReason:expectedReason??null,actualDecision:simulation.decision,actualReason:simulation.reason,status,auditPreview:simulation.audit};
 });
 return {schemaVersion:1,workflow:'pii-access-review',policyRef,summary,results,
  state:summary.matched===summary.cases?'expectations-matched':'mismatch-found',
  reviewRequired:true,authorizationEnforced:false,auditPersisted:false,networkCalled:false,
  limitations:['This is a simulation against user-supplied pseudonymous cases and policy rows, not a production access-control or audit system.','Matching all expected decisions does not establish sufficient test coverage, legal compliance, or authorization.','Use only synthetic references and reason codes; do not include actual records, credentials or private values.']};
}
export function runWorkflow(name,input){
 if(typeof name!=='string'||!Object.hasOwn(workflowSchemas,name))throw new Error('Unknown workflow');
 if(!matches(workflowSchemas[name],input))throw new Error('Invalid workflow input schema');
 if(name==='seller-review')return sellerReview(input);
 if(name==='launch-review')return launchReview(input);
 if(name==='pii-access-review')return piiAccessReview(input);
 throw new Error('Unknown workflow');
}
const money=n=>n===null?'미확인':String(n).replace(/\B(?=(\d{3})+(?!\d))/g,',')+'원';
const cell=s=>String(s).replace(/[\\|*_\x60<>\r\n]/g,c=>c==='\r'||c==='\n'?' ':'\\'+c);
export function workflowMarkdown(r){
 const lines=[];
 if(r.workflow==='seller-review'){
  lines.push('# 쇼핑몰 운영 종합 검토','',r.period.start+' ~ '+r.period.end,'','**입력 기반 시뮬레이션 · 실제 정산 및 발주 승인과 별도**','','## 상품별 단위 경제성','','| SKU | 단위 공헌이익 | 마진율 | 손익분기 수량 | 계획 손익 | 발주 검토 수량 |','|---|---:|---:|---:|---:|---:|');
  for(const p of r.products)lines.push('| '+cell(p.sku)+' | '+money(p.unitEconomics.contribution)+' | '+(p.unitEconomics.marginBps/100).toFixed(2)+'% | '+(p.unitEconomics.breakEvenUnits??'미도달')+' | '+money(p.scenario?.profitBeforeTaxWon??null)+' | '+(p.inventory?.suggestedOrderUnits??'미확인')+' |');
  if(r.portfolio){
   const p=r.portfolio;
   lines.push('','## 전체 상품 판매량 시나리오','','- 상품 전용 고정비: '+money(p.productFixedCostWon),'- 공통 고정비 (한 번 차감): '+money(p.sharedFixedCostWon),'- 전체 고정비: '+money(p.totalFixedCostWon),'- 목표 계획 손익: '+money(p.targetProfitWon));
   if(p.missingFixedCostSkus.length)lines.push('- 고정비 미입력 SKU: '+p.missingFixedCostSkus.map(cell).join(', '));
   lines.push('','| 시나리오 | 상태 | 판매량 | 매출 | 공헌이익 | 계획 세전손익 | 목표 차이 | 기준 대비 |','|---|---|---:|---:|---:|---:|---:|---:|');
   for(const s of [p.base,...p.scenarios])lines.push('| '+cell(s.scenarioId)+' | '+cell(s.state)+' | '+(s.plannedUnits??'미확인')+' | '+money(s.salesWon)+' | '+money(s.contributionWon)+' | '+money(s.profitBeforeTaxWon)+' | '+money(s.targetVarianceWon)+' | '+money(s.profitChangeFromBaseWon)+' |');
   if(p.base.missingQuantitySkus.length)lines.push('','- 기준 판매량 미입력 SKU: '+p.base.missingQuantitySkus.map(cell).join(', '));
   if(p.goalPlans){
    lines.push('','## 목표 손익 역산','','| 목표 | 방식 | 목표 세전손익 | 상태 | 최소 묶음 | 최소 가격 | 계산 손익 |','|---|---|---:|---|---:|---:|---:|');
    for(const g of p.goalPlans)lines.push('| '+cell(g.goalId)+' | '+cell(g.kind)+' | '+money(g.targetProfitWon)+' | '+cell(g.state+(g.reason?' / '+g.reason:''))+' | '+(g.solution?.bundles??'미확인')+' | '+money(g.solution?.priceWon??null)+' | '+money(g.solution?.profitBeforeTaxWon??null)+' |');
    lines.push('','- 명시한 판매 구성·가격 범위 내 산술 결과입니다. 실제 수요 또는 재고 충족을 보장하지 않습니다.');
   }
   const sensitive=p.scenarios.filter(s=>s.sensitivity);
   if(sensitive.length){
    lines.push('','## 손익 변화 원인 분석','','| 시나리오 | 판매량 효과 | 가격 효과 | 수수료 효과 | 기타 변동비 효과 | 총 변화 |','|---|---:|---:|---:|---:|---:|');
    for(const s of sensitive){
     const b=s.sensitivity.bridge;
     lines.push('| '+cell(s.scenarioId)+' | '+money(b?.volumeEffectWon??null)+' | '+money(b?.priceEffectWon??null)+' | '+money(b?.feeEffectWon??null)+' | '+money(b?.otherVariableCostEffectWon??null)+' | '+money(b?.totalEffectWon??null)+' |');
    }
    lines.push('','- 판매량 효과는 기준 단위 공헌이익, 나머지 효과는 대안 판매량에서 계산합니다. 고정비는 유지합니다.');
   }else lines.push('','- 동일한 단위 경제성과 기간 고정비를 적용한 가정입니다. 실제 정산과 별도로 확인하세요.');
  }
  lines.push('','## 정산 대사','');
  if(r.settlement)lines.push('- 기대 정산액: '+money(r.settlement.expectedWon),'- 입력 실정산액: '+money(r.settlement.actualWon),'- 차이: '+money(r.settlement.deltaWon),'- 불일치 주문: '+r.settlement.unmatchedCount+'건');
  else lines.push('- 정산 입력 없음.');
  lines.push('','## 검토 신호','',...(r.warnings.length?r.warnings.map(w=>'- '+cell(w.scope)+': '+cell(w.code)):['- 계산된 경고 없음. 추가 검토는 필요함.']));
 }else if(r.workflow==='launch-review'){
  lines.push('# 한국 서비스 출시 종합 검토','',r.asOf,'','**검토 필요 · 법적 적합성 또는 스토어 승인 결과가 아닙니다.**','','| 영역 | 입력 상태 | 증빙 참조 |','|---|---|---|');
  for(const a of r.checklist.items)lines.push('| '+cell(a.key)+' | '+cell(a.status)+' | '+cell(a.evidenceRef??'미확인')+' |');
  lines.push('','## 개인정보 코드 단서','');
  if(r.privacy){lines.push('- 검사 파일: '+r.privacy.filesScanned,'- 발견 단서: '+r.privacy.matchedHints,'','| 파일 | 줄 | 분류 |','|---|---:|---|');for(const f of r.privacy.findings)lines.push('| '+cell(f.path)+' | '+f.line+' | '+cell(f.rule)+' |');}
  else lines.push('- 코드 입력 없음.');
  lines.push('','## 추가 검토','',...r.reviewReasons.map(x=>'- '+cell(x)));
 }else if(r.workflow==='pii-access-review'){
  lines.push('# 개인정보 접근권한 시나리오 검토','','정책 참조: '+cell(r.policyRef),'','**시뮬레이션 · 실제 권한 집행 및 감사 로그 저장 결과가 아닙니다.**','','- 전체: '+r.summary.cases+'건 · 기대 일치: '+r.summary.matched+'건','- 예상 외 허용: '+r.summary.unexpectedAllow+'건 · 예상 외 거부: '+r.summary.unexpectedDeny+'건 · 사유 불일치: '+r.summary.reasonMismatch+'건','','| 요청 참조 | 기대 결정 | 기대 사유 | 실제 시뮬레이션 | 실제 사유 | 비교 상태 |','|---|---|---|---|---|---|');
  for(const a of r.results)lines.push('| '+cell(a.requestId)+' | '+cell(a.expectedDecision)+' | '+cell(a.expectedReason??'미지정')+' | '+cell(a.actualDecision)+' | '+cell(a.actualReason)+' | '+cell(a.status)+' |');
 }else throw new Error('Unknown report');
 lines.push('','## 한계','',...r.limitations.map(x=>'- '+x),'');
 return lines.join('\n');
}
