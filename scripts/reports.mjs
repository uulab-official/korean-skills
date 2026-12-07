// SPDX-License-Identifier: Apache-2.0
// Reproducible, user-supplied evidence review reports. No network or file writes here.
import {runWorkflow,workflowMarkdown} from './workflows.mjs';
import {run as businessDays} from '../skills/kr-business-days/scripts/run.mjs';
import {run as taxCalendar} from '../skills/kr-tax-calendar/scripts/run.mjs';
import {workflowSchemas,skillSchemas,matches} from './mcp-schemas.mjs';
import {createHash} from 'node:crypto';
import {prepareHrTaxReport,finalizeHrTaxReport,hrTaxTables} from './hr-tax-reports.mjs';

export const reportTypes=['seller-review','launch-review','calendar-review','hr-review','tax-prep-review','pii-access-review'];
const own=(x,k)=>Object.hasOwn(x,k);
const fail=m=>{throw new Error(m);};
function object(v,label){if(!v||typeof v!=='object'||Array.isArray(v))fail('Invalid object: '+label);return v;}
function exact(v,keys,label){object(v,label);if(Object.keys(v).some(k=>!keys.includes(k)))fail('Unexpected field: '+label);return v;}
function list(v,label,max){if(!Array.isArray(v)||v.length>max)fail('Invalid list: '+label);return v;}
function id(v,label){if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))fail('Invalid reference: '+label);return v;}
function str(v,label,max=300){if(typeof v!=='string'||!v.trim()||v.length>max||/[\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(v))fail('Invalid text: '+label);return v.trim();}
function date(v,label){if(typeof v!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000'))fail('Invalid date: '+label);const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)fail('Invalid date: '+label);return v;}
function optDate(v,label){return v==null?null:date(v,label);}
function publicUrl(value){
 if(typeof value!=='string'||value.length>700||/[\u0000-\u0020\u007f]/u.test(value))fail('Invalid source URL');
 let u;try{u=new URL(value);}catch{fail('Invalid source URL');}
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.port)fail('Use public HTTPS source links without credentials, query or fragment');
 return u.href;
}
function sourcesOf(values,reportDate){
 const map=new Map();
 for(const row of list(values,'sources',300)){
  exact(row,['ref','title','kind','url','reviewedOn','reviewState','validFrom','validTo'],'source');
  const ref=id(row.ref,'source'),title=str(row.title,'source title',200);
  if(map.has(ref))fail('Duplicate source reference');
  if(!['public-agency','vendor','internal'].includes(row.kind)||!['user-reviewed','unreviewed'].includes(row.reviewState))fail('Invalid source kind or review state');
  if(row.kind==='internal'&&row.url!=null)fail('Internal evidence must use a reference rather than a URL');
  const url=row.kind==='internal'?null:publicUrl(row.url);
  const reviewedOn=optDate(row.reviewedOn,'reviewedOn'),validFrom=optDate(row.validFrom,'validFrom'),validTo=optDate(row.validTo,'validTo');
  if(reviewedOn&&reviewedOn>reportDate)fail('Source review date is after report date');
  if(validFrom&&validTo&&validFrom>validTo)fail('Reversed source validity dates');
  map.set(ref,{ref,title,kind:row.kind,url,reviewedOn,reviewState:row.reviewState,validFrom,validTo});
 }
 return map;
}
function evidenceState(source,start,end){
 if(!source)return 'missing-source';
 if(source.reviewState!=='user-reviewed'||!source.reviewedOn)return 'review-needed';
 if((source.validFrom&&source.validFrom>start)||(source.validTo&&source.validTo<end))return 'outside-supplied-period';
 if(!source.validFrom||!source.validTo)return 'coverage-unspecified';
 return 'user-evidence-recorded';
}
function evidenceFor(scope,refs,map,start,end){
 const rows=refs.map(ref=>({ref,state:evidenceState(map.get(ref),start,end)}));
 const state=!rows.length?'missing-evidence':rows.some(x=>x.state!=='user-evidence-recorded')?'review-needed':'user-evidence-recorded';
 return {scope,period:{start,end},state,sources:rows};
}
function bindingsOf(input,allowed){
 const map=new Map();
 for(const row of list(input,'bindings',400)){
  exact(row,['scope','sourceRefs'],'binding');const scope=str(row.scope,'scope',180);
  if(!allowed.has(scope)||map.has(scope))fail('Unknown or duplicate evidence scope');
  const refs=list(row.sourceRefs,'sourceRefs',30).map(r=>id(r,'source'));
  if(!refs.length||new Set(refs).size!==refs.length)fail('Empty or duplicate evidence references');
  map.set(scope,refs);
 }
 return map;
}
// Korean civil date of the evaluated instant, independent of its input offset.
function koreanCaseDate(instant){
 const d=new Date(Date.parse(instant)+9*60*60*1000);
 if(!Number.isFinite(+d)||d.getUTCFullYear()<1||d.getUTCFullYear()>9999)fail('Invalid KST scenario date');
 return d.toISOString().slice(0,10);
}
function calendarReview(input){
 exact(input,['businessDays','schedule'],'calendar input');
 if(!matches(skillSchemas['kr-business-days'],input.businessDays)||!matches(skillSchemas['kr-tax-calendar'],input.schedule))fail('Invalid calendar input schema');
 const days=businessDays(input.businessDays),schedule=taxCalendar(input.schedule);
 // Do not expose pre-filtered ICS: evidence-aware export is built below.
 const {ics,...review}=schedule;
 return {schemaVersion:1,workflow:'calendar-review',days,schedule:review,reviewRequired:true,networkCalled:false};
}
export function buildReport(type,envelope,version){
 if(!reportTypes.includes(type))fail('Unknown report type');
 if(typeof version!=='string'||! /^\d+\.\d+\.\d+$/.test(version))fail('Invalid report version');
 exact(envelope,['reportDate','input','sources','bindings'],'report input');
 const reportDate=date(envelope.reportDate,'reportDate');
 const map=sourcesOf(envelope.sources??[],reportDate);
 let result,scopes=[],bindings,calendarInput;
 if(type==='hr-review'||type==='tax-prep-review'){
  const prepared=prepareHrTaxReport(type,envelope.input,reportDate);result=prepared.result;scopes=prepared.scopes;
 }else if(type==='calendar-review'){
  result=calendarReview(envelope.input);
  calendarInput=envelope.input.schedule;
  if(result.schedule.asOf!==reportDate)fail('Calendar asOf must equal reportDate');
  const {start,end}=result.days;
  scopes.push({scope:'business-day-calendar',start,end,refs:[]});
  for(const event of result.schedule.events)scopes.push({scope:'event:'+event.ref,start:event.dueDate,end:event.dueDate,refs:[event.sourceRef]});
 }else{
  if(!matches(workflowSchemas[type],envelope.input))fail('Invalid workflow input schema');
  result=runWorkflow(type,envelope.input);
  if(type==='seller-review'){
   const {start,end}=result.period;
   for(const p of result.products){
    scopes.push({scope:'product:'+p.sku+':economics',start,end,refs:[]});
    if(p.inventory)scopes.push({scope:'product:'+p.sku+':inventory',start,end,refs:[]});
   }
   if(result.settlement)scopes.push({scope:'settlement',start,end,refs:[]});
   if(result.portfolio){
    scopes.push({scope:'portfolio:costs',start,end,refs:[]},{scope:'portfolio:base',start,end,refs:[]});
    for(const s of result.portfolio.scenarios)scopes.push({scope:'portfolio:scenario:'+s.scenarioId,start,end,refs:[]});
    for(const g of result.portfolio.goalPlans??[])scopes.push({scope:'portfolio:goal:'+g.goalId,start,end,refs:[]});
   }
  }else if(type==='pii-access-review'){
   const dates=result.results.map(row=>koreanCaseDate(row.auditPreview.at)).sort();
   scopes.push({scope:'policy:'+result.policyRef,start:dates[0],end:dates.at(-1),refs:[]});
   for(const row of result.results){
    const day=koreanCaseDate(row.auditPreview.at);
    row.scenarioDateKst=day;
    row.plannedScenario=day>reportDate;
    scopes.push({scope:'case:'+row.requestId,start:day,end:day,refs:[]});
   }
  }else{
   if(result.asOf>reportDate)fail('Launch review date is after report date');
   for(const item of result.checklist.items)scopes.push({scope:item.key,start:result.asOf,end:result.asOf,refs:item.evidenceRef?[item.evidenceRef]:[]});
  }
 }
 bindings=bindingsOf(envelope.bindings??[],new Set(scopes.map(s=>s.scope)));
 const evidence=scopes.map(s=>evidenceFor(s.scope,[...new Set([...s.refs,...(bindings.get(s.scope)??[])])].sort(),map,s.start,s.end));
 const used=new Set(evidence.flatMap(e=>e.sources.map(s=>s.ref)));
 const sourceRegister=[...map.values()].sort((a,b)=>a.ref<b.ref?-1:a.ref>b.ref?1:0).map(s=>({...s,used:used.has(s.ref)}));
 let calendarIcs=null;
 if(type==='calendar-review'){
  const statuses=new Map(evidence.map(e=>[e.scope,e]));
  // An event requires its original sourceRef and all additional bound
  // references to have supplied date coverage and user review.
  const eligible=calendarInput.events.filter(e=>e.verification==='confirmed'&&statuses.get('event:'+e.ref)?.state==='user-evidence-recorded');
  calendarIcs=taxCalendar({asOf:reportDate,events:eligible}).ics;
  result.schedule.exportedCount=eligible.length;
  result.schedule.excludedUnconfirmed=calendarInput.events.filter(e=>e.verification!=='confirmed').length;
  result.schedule.excludedMissingEvidence=calendarInput.events.length-eligible.length-result.schedule.excludedUnconfirmed;
 }
 if(type==='hr-review'||type==='tax-prep-review')finalizeHrTaxReport(result,evidence);
 if(type==='pii-access-review'){
  const byScope=new Map(evidence.map(e=>[e.scope,e.state]));
  result.policyEvidenceState=byScope.get('policy:'+result.policyRef);
  for(const row of result.results)row.evidenceState=byScope.get('case:'+row.requestId);
  result.plannedScenarioCount=result.results.filter(row=>row.plannedScenario).length;
 }
 const reviewCount=evidence.filter(s=>s.state!=='user-evidence-recorded').length;
 return {report:{schemaVersion:1,version,type,reportDate,state:'review-required',result,evidence,sourceRegister,summary:{evidenceScopes:evidence.length,recordedScopes:evidence.length-reviewCount,reviewNeededScopes:reviewCount},externalSourcesChecked:false,authenticityVerified:false,approvalGranted:false,limitations:['출처 종류·검토 여부·적용 기간은 사용자 제공 정보이며 자동 검증되지 않습니다.','사용자 근거가 모두 기록되어도 실제 적법성·승인·세무 신고액·계약 효력을 확정하지 않습니다.','보고서에는 가명 식별자와 사용자가 제공한 일부 제목·날짜·출처가 포함됩니다. 공유 전 민감정보를 검토하세요.',...(type==='hr-review'?['연차 기록 잔액은 법정 발생·소멸 판정이 아니며 퇴직금 산술 예상은 지급 의무 또는 승인된 금액이 아닙니다. 직원별 금액은 합산하지 않습니다.',...(result.payrollReview?['급여 합계는 제공된 직원 자료만 집계한 산술 결과이며 전체 인원, 실제 지급, 세금·보험 요율 또는 법정 명세서 적합성을 확인하지 않습니다. 지급 기록과 계산 차인지급액의 대사는 별도입니다.']:[]),...(result.attendanceReview?['근태 검토는 사용자가 배분한 상호 배타적인 시간과 직접 지정한 단가·배율을 사용합니다. 법정 근로시간 분류, 수당, 초과근무 인정 또는 지급 의무를 판단하지 않습니다.']:[])]:type==='tax-prep-review'?['월별 빈 기록은 실제 거래 부재를 뜻하지 않습니다. 사용자 분류 차액은 세법상 소득금액·공제 인정액 또는 신고세액이 아닙니다.',...(result.vatReview?['부가세 자료 검토는 명시 세율과 사용자 공제 분류에 따른 산술 및 장부 비교입니다. 미확인 공제 분류가 있으면 차액을 보류하고, 실제 납부·환급·신고세액은 결정하지 않습니다.']:[]),...(result.cashReview?['입출금 자료는 가명 계좌와 사용자가 지정한 배분·내부이체 분류로 검토하며 은행 잔액, 세무 분류, 실제 소득 또는 거래 완전성을 인증하지 않습니다.']:[])]:type==='pii-access-review'?['권한 시나리오는 사용자 제공 정책과 기대값의 비교이며, 증빙 기록과 기대값 일치 여부는 별도입니다. 실제 권한 집행, 감사 로그 저장 또는 보안 인증을 하지 않습니다.','시나리오 날짜는 UTC 시각을 KST 날짜로 변환하며, 기준일 이후는 계획 시나리오입니다. 정책 근거와 개별 시나리오 근거는 별도로 연결합니다.']:[])]},calendarIcs};
}
const md=s=>String(s??'미확인').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/[\\|*_\x60<>\[\]#!~]/g,'\\$&');
const html=s=>String(s??'미확인').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>typeof v==='number'?v.toLocaleString('ko-KR'):v===null||v===undefined?'미확인':String(v);
const label=v=>({'missing-source':'출처 누락','missing-evidence':'증빙 누락','review-needed':'검토 필요','outside-supplied-period':'입력 적용기간 불일치','coverage-unspecified':'적용기간 미입력','user-evidence-recorded':'사용자 증빙 기록됨'}[v]??v);
function table(headers,rows){return [headers,...rows];}
function reportTables(r){
 const sections=[];
 if(r.type==='hr-review'||r.type==='tax-prep-review')sections.push(...hrTaxTables(r));
 else if(r.type==='seller-review'){
  sections.push({title:'상품별 경제성',rows:table(['SKU','공헌이익(원)','마진율(%)','계획 세전손익(원)','발주 검토(개)'],r.result.products.map(p=>[p.sku,p.unitEconomics.contribution,p.unitEconomics.marginBps/100,p.scenario?.profitBeforeTaxWon??null,p.inventory?.suggestedOrderUnits??null]))});
  if(r.result.settlement)sections.push({title:'정산 대사',rows:table(['주문 참조','기대(원)','입력 실정산(원)','차이(원)','상태'],r.result.settlement.rows.map(p=>[p.orderId,p.expectedWon,p.actualWon,p.deltaWon,p.state]))});
  if(r.result.portfolio){
   const p=r.result.portfolio;
   sections.push({title:'전체 상품 고정비 및 목표',rows:table(['항목','금액 또는 검토 내용'],[
    ['상품 전용 고정비(원)',p.productFixedCostWon],['공통 고정비(원) · 한 번 차감',p.sharedFixedCostWon],
    ['전체 고정비(원)',p.totalFixedCostWon],['목표 계획 손익(원)',p.targetProfitWon],
    ['고정비 미입력 SKU',p.missingFixedCostSkus.join(', ')||'없음'],['기준 판매량 미입력 SKU',p.base.missingQuantitySkus.join(', ')||'없음'],
    ['기준',p.scenarios.some(s=>s.sensitivity)?'명시적 단위 경제성 변경 · 기간 고정비 유지 · 실제 정산과 별도':'동일한 단위 경제성과 기간 고정비 가정 · 실제 정산과 별도']
   ])});
   sections.push({title:'전체 상품 판매량 시나리오',file:'portfolio.csv',rows:table(
    ['시나리오','상태','판매량','매출(원)','공헌이익(원)','계획 세전손익(원)','목표 차이(원)','기준 대비(원)'],
    [p.base,...p.scenarios].map(s=>[s.scenarioId,s.state,s.plannedUnits,s.salesWon,s.contributionWon,s.profitBeforeTaxWon,s.targetVarianceWon,s.profitChangeFromBaseWon]))});
   if(p.goalPlans)sections.push({title:'목표 손익 역산',file:'portfolio-goals.csv',rows:table(
    ['목표','방식','목표 세전손익(원)','상태','사유','최소 묶음','선택 SKU','최소 가격(원)','계산 세전손익(원)'],
    p.goalPlans.map(g=>[g.goalId,g.kind,g.targetProfitWon,g.state,g.reason,g.solution?.bundles??null,g.sku??null,g.solution?.priceWon??null,g.solution?.profitBeforeTaxWon??null]))});
   const sensitive=p.scenarios.filter(s=>s.sensitivity);
   if(sensitive.length){
    sections.push({title:'손익 변화 원인 분석',file:'portfolio-sensitivity.csv',rows:table(
     ['시나리오','판매량 효과(원)','가격 효과(원)','수수료 효과(원)','기타 변동비 효과(원)','총 변화(원)'],
     sensitive.map(s=>{const b=s.sensitivity.bridge;return [s.scenarioId,b?.volumeEffectWon??null,b?.priceEffectWon??null,b?.feeEffectWon??null,b?.otherVariableCostEffectWon??null,b?.totalEffectWon??null];}))});
    sections.push({title:'상품별 단위 경제성 변경',file:'portfolio-overrides.csv',rows:table(
     ['시나리오','SKU','변경 필드','판매량','기준 가격(원)','변경 가격(원)','기준 수수료(bps)','변경 수수료(bps)','기준 반올림','변경 반올림','기준 수수료(원)','변경 수수료(원)','기준 기타 변동비(원)','변경 기타 변동비(원)','기준 공헌이익(원)','변경 공헌이익(원)'],
     sensitive.flatMap(s=>s.sensitivity.changedProducts.map(c=>[s.scenarioId,c.sku,c.fields.join(', '),c.units,c.before.priceWon,c.after.priceWon,c.before.feeRateBps,c.after.feeRateBps,c.before.rounding,c.after.rounding,c.before.feeWon,c.after.feeWon,c.before.nonFeeVariableCostWon,c.after.nonFeeVariableCostWon,c.before.contributionWon,c.after.contributionWon])))});
   }
  }
  sections.push({title:'검토 신호',rows:table(['범위','검토 신호'],r.result.warnings.map(w=>[w.scope,w.code]))});
 }else if(r.type==='pii-access-review'){
  const p=r.result,s=p.summary;
  sections.push({title:'권한 정책 검토 요약',file:'access-summary.csv',rows:table(['정책 참조','전체','기대 일치','예상 외 허용','예상 외 거부','사유 불일치','계획 시나리오','정책 증빙'],[[p.policyRef,s.cases,s.matched,s.unexpectedAllow,s.unexpectedDeny,s.reasonMismatch,p.plannedScenarioCount,label(p.policyEvidenceState)]])});
  const headers=['요청 참조','KST 날짜','UTC 시각','계획 시나리오','사용자 참조','화면','필드','레코드 참조','입력 사유','기대 결정','기대 사유','시뮬레이션 결정','시뮬레이션 사유','비교 상태','증빙 상태'];
  const values=x=>[x.requestId,x.scenarioDateKst,x.auditPreview.at,x.plannedScenario?'yes':'no',x.auditPreview.actorId,x.auditPreview.screenId,x.auditPreview.fieldId,x.auditPreview.recordRef,x.auditPreview.reasonCode,x.expectedDecision,x.expectedReason,x.actualDecision,x.actualReason,x.status,label(x.evidenceState)];
  sections.push({title:'권한 시나리오 전체',file:'access-cases.csv',rows:table(headers,p.results.map(values))});
  sections.push({title:'기대값 불일치 항목',file:'access-mismatches.csv',rows:table(headers,p.results.filter(x=>x.status!=='matched').map(values))});
 }else if(r.type==='launch-review'){
  sections.push({title:'출시 체크리스트',rows:table(['영역','사용자 입력 상태','증빙 참조'],r.result.checklist.items.map(x=>[x.key,x.status,x.evidenceRef]))});
  if(r.result.privacy)sections.push({title:'개인정보 코드 단서',rows:table(['파일 라벨','줄','분류'],r.result.privacy.findings.map(x=>[x.path,x.line,x.rule]))});
 }else{
  const d=r.result.days;
  sections.push({title:'업무일 산술',rows:table(['시작일','종료일','전체 일수','휴무 요일','별도 제외일','업무일'],[[d.start,d.end,d.inclusiveDays,d.weekendDays,d.excludedOnWorkingDays,d.workingDays]])});
  sections.push({title:'일정 검토',rows:table(['참조','기한','제목','출처','사용자 확인'],r.result.schedule.events.map(e=>[e.ref,e.dueDate,e.title,e.sourceRef,e.verification]))});
  sections.push({title:'ICS 내보내기',rows:table(['내보냄','미확인 제외','근거 부족 제외'],[[r.result.schedule.exportedCount,r.result.schedule.excludedUnconfirmed,r.result.schedule.excludedMissingEvidence]])});
 }
 sections.push({title:'증빙 연결 및 적용기간',rows:table(['검토 영역','시작','종료','검토 상태','출처 참조와 상태'],r.evidence.map(e=>[e.scope,e.period.start,e.period.end,label(e.state),e.sources.map(s=>s.ref+': '+label(s.state)).join('; ')]))});
 sections.push({title:'사용자 출처 기록',rows:table(['참조','제목','종류','URL','검토 상태','검토일','적용 시작','적용 종료'],r.sourceRegister.map(s=>[s.ref,s.title,s.kind,s.url,s.reviewState,s.reviewedOn,s.validFrom,s.validTo]))});
 return sections;
}
function csvFormulaRisk(value){
 const normalized=value.normalize('NFKC');
 return /^[\s\uFEFF\u200B-\u200F\u202A-\u202E\u2060-\u206F]*[=+\-@]/u.test(normalized)||/^[\s\uFEFF\u200B-\u200F\u202A-\u202E\u2060-\u206F]*[\t\r\n]/u.test(value);
}
function csvCell(v){
 if(v===null||v===undefined)return '""';
 // Preserve numeric types; text formula prefixes must not execute in spreadsheets.
 let t=String(v);if(typeof v==='string'&&csvFormulaRisk(t))t="'"+t;
 return '"'+t.replace(/"/g,'""')+'"';
}
export function csv(rows){return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';}
export const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
export function reportFiles(bundle){
 const r=bundle.report;
 const sections=reportTables(r),title=({'seller-review':'쇼핑몰 운영 종합 검토','launch-review':'한국 서비스 출시 종합 검토','calendar-review':'한국 업무일·일정 검토','hr-review':'직원별 인사·퇴직금 검토','tax-prep-review':'귀속연도 소득세 자료 검토','pii-access-review':'개인정보 접근권한 시나리오 검토'})[r.type];
 const lines=['# '+title,'','기준일: '+r.reportDate+' · Korean Skills v'+r.version,'','**검토 필요 — 자동 승인·공식 검증 결과가 아닙니다.**','','증빙 검토 영역: '+r.summary.evidenceScopes+' · 사용자 기록: '+r.summary.recordedScopes+' · 추가 검토: '+r.summary.reviewNeededScopes,''];
 for(const s of sections){const [head,...rows]=s.rows;lines.push('## '+s.title,'','| '+head.map(md).join(' | ')+' |','| '+head.map(()=> '---').join(' | ')+' |',...rows.map(row=>'| '+row.map(md).join(' | ')+' |'),'');}
 lines.push('## 한계','',...r.limitations.map(v=>'- '+md(v)),'');
 const css='@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:14px/1.65 system-ui,sans-serif;color:#15243a;max-width:1050px;margin:36px auto;padding:0 20px}h1{font-size:30px;letter-spacing:-.05em;margin:0 0 10px}h2{font-size:19px;margin:28px 0 10px}p{margin:8px 0}.notice{background:#eef3f8;border-left:4px solid #365b83;padding:12px}.summary{display:flex;flex-wrap:wrap;gap:24px;margin:20px 0}.summary strong{display:block;font-size:22px}table{border-collapse:collapse;width:100%;font-size:12px;table-layout:fixed}th,td{border:1px solid #dbe3ed;padding:7px;text-align:left;overflow-wrap:anywhere;vertical-align:top}th{background:#edf2f7}thead{display:table-header-group}tr{break-inside:avoid}section{margin:18px 0}footer{border-top:1px solid #dbe3ed;margin-top:25px;padding-top:12px;color:#526176;font-size:12px}@media print{body{margin:0;padding:0}.summary{gap:12px}}';
 const markup='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>'+html(title)+'</title><style>'+css+'</style></head><body><main><h1>'+html(title)+'</h1><p>'+html(r.reportDate)+' · Korean Skills v'+html(r.version)+'</p><p class="notice">검토 필요 — 자동 승인·공식 검증 결과가 아닙니다.</p><div class="summary"><div><strong>'+r.summary.evidenceScopes+'</strong>전체 검토 영역</div><div><strong>'+r.summary.recordedScopes+'</strong>사용자 증빙 기록</div><div><strong>'+r.summary.reviewNeededScopes+'</strong>추가 검토</div></div>'+sections.map(s=>'<section><h2>'+html(s.title)+'</h2><table><thead><tr>'+s.rows[0].map(v=>'<th scope="col">'+html(v)+'</th>').join('')+'</tr></thead><tbody>'+s.rows.slice(1).map(row=>'<tr>'+row.map(v=>'<td>'+html(fmt(v))+'</td>').join('')+'</tr>').join('')+'</tbody></table></section>').join('')+'<footer>'+r.limitations.map(v=>'<p>'+html(v)+'</p>').join('')+'</footer></main></body></html>\n';
 const out=new Map([['report.json',JSON.stringify(r,null,2)+'\n'],['report.md',lines.join('\n')],['report.html',markup],['evidence.csv',csv([['scope','start','end','state','source_refs'],...r.evidence.map(e=>[e.scope,e.period.start,e.period.end,e.state,e.sources.map(s=>s.ref+':'+s.state).join('; ')])])],['sources.csv',csv(sections.at(-1).rows)]]);
 if(r.type==='hr-review'||r.type==='tax-prep-review'||r.type==='pii-access-review'){
  for(const section of sections)if(section.file)out.set(section.file,csv(section.rows));
 }else if(r.type==='seller-review'){
  out.set('products.csv',csv(sections[0].rows));
  if(r.result.settlement)out.set('settlement.csv',csv(sections[1].rows));
  if(r.result.portfolio)for(const s of sections)if(s.file)out.set(s.file,csv(s.rows));
 }else if(r.type==='launch-review'){
  out.set('checklist.csv',csv(sections[0].rows));
  if(r.result.privacy)out.set('privacy-hints.csv',csv(sections[1].rows));
 }else{
  out.set('schedule.csv',csv(sections[1].rows));out.set('schedule.ics',bundle.calendarIcs);
 }
 const manifest={schemaVersion:1,reportType:r.type,version:r.version,reportDate:r.reportDate,files:[...out].sort(([a],[b])=>a<b?-1:1).map(([name,text])=>({name,bytes:Buffer.byteLength(text,'utf8'),sha256:hash(text)})),authenticityVerified:false};
 out.set('manifest.json',JSON.stringify(manifest,null,2)+'\n');return out;
}
