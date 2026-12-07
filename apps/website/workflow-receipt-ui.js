// SPDX-License-Identifier: Apache-2.0
// Explicit local file/paste import, no network or persistent input storage.
(function(){
 'use strict';
 const $=id=>document.getElementById(id),engine=globalThis.KoreanSkillsWorkflow;
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const STATUS={completed:'완료',failed:'실패',skipped:'건너뜀'};
 const REASONS={'local-execution-failed':'로컬 함수 실행 실패','result-size-limit':'결과 크기 제한','invalid-result':'결과 형식 오류',
  'binding-source-unavailable':'연결 결과 없음','binding-value-invalid':'연결 값 오류','resolved-input-invalid':'연결 후 입력 오류','prior-step-failed':'이전 단계 실패'};
 let generation=0;
 function resetOutput(message){
  generation++;$('wr-output').hidden=true;$('wr-empty').hidden=false;
  for(const id of ['wr-summary','wr-progress','wr-steps'])$(id).replaceChildren();
  $('wr-digest').value='';$('wr-scope').textContent='';$('wr-state').textContent='';$('wr-trust').textContent='';
  $('wr-error').textContent='';$('wr-error').hidden=true;$('wr-status').textContent=message;
  return generation;
 }
 function fail(message){$('wr-error').textContent=message;$('wr-error').hidden=false;$('wr-status').textContent='검증하지 못했습니다.';}
 function render(report,receipt){
  $('wr-scope').textContent='v'+report.libraryVersion+' · '+report.profile;
  $('wr-state').textContent=report.reportedExecutionState==='completed'?'기록상 전체 완료':'기록상 실행 중단';
  const s=report.summary;
  $('wr-summary').replaceChildren(...[['전체 단계',s.stepCount],['완료',s.completed],['실패',s.failed],['건너뜀',s.skipped],['적용 연결',s.bindingAppliedCount],['결과 바이트',s.resultBytes]].map(([label,n])=>{
   const card=el('div');card.append(el('strong',String(n)),el('span',label));return card;
  }));
  $('wr-progress').replaceChildren(...report.steps.map(row=>{const seg=el('span');seg.dataset.status=row.status;seg.title=row.id+' · '+STATUS[row.status];return seg;}));
  $('wr-progress').setAttribute('aria-label','완료 '+s.completed+'개, 실패 '+s.failed+'개, 건너뜀 '+s.skipped+'개');
  $('wr-trust').textContent='결과 해시·기록된 연결 일치 확인. '+(report.expectedReceiptSha256Matched?'외부에서 제공한 결과 해시 일치. ':'독립 결과 해시 미제공. ')+(report.expectedReviewSha256Matched?'기존 검토 해시 필드 일치. ':'')+'실행 인증과 원본 입력 재검증은 하지 않았습니다.';
  $('wr-digest').value=report.receiptSha256;
  $('wr-steps').replaceChildren(...report.steps.map((row,i)=>{
   const item=el('details',undefined,'receipt-row');item.dataset.status=row.status;
   item.append(el('summary',STATUS[row.status]+' · '+row.title+' · '+row.id),el('p',row.target+' · WAVE '+row.wave));
   if(row.reason)item.append(el('p',REASONS[row.reason]??'검토 필요'));
   if(row.resultSha256)item.append(el('p','결과 SHA-256: '+row.resultSha256));
   for(const b of row.bindings)item.append(el('p',b.fromStep+'.'+b.fromField+' → '+b.toField+' ('+b.unit+') · 출처 해시 '+b.sourceResultSha256));
   if(row.resolvedInputSha256)item.append(el('p','기록된 입력 SHA-256: '+row.resolvedInputSha256+' (원본 입력 미검증)'));
   // Reveal values only after the user explicitly expands the result.
   if(row.status==='completed'){
    const details=el('details'),pre=el('pre');
    details.append(el('summary','결과 JSON 보기 · 공유 전 확인'),pre);
    details.addEventListener('toggle',()=>{pre.textContent=details.open?JSON.stringify(receipt.steps[i].result,null,2):'';});
    item.append(details);
   }
   return item;
  }));
  $('wr-empty').hidden=true;$('wr-output').hidden=false;$('wr-status').textContent='기록의 내부 일관성을 확인했습니다.';
 }
 for(const id of ['wr-input','wr-hash','wr-review-hash'])$(id).addEventListener('input',()=>resetOutput('입력이 변경되었습니다. 다시 검증하세요.'));
 $('wr-file').addEventListener('change',async()=>{
  const token=resetOutput('파일 읽기 중'),file=$('wr-file').files?.[0];
  // Never retain a previous receipt while a different file is being read.
  $('wr-input').value='';$('wr-file').value='';
  if(!file){$('wr-status').textContent='결과 입력 대기';return;}
  if(file.size>1000000){fail('파일 크기 제한을 초과했습니다.');return;}
  try{
   const buffer=await file.arrayBuffer();if(token!==generation)return;
   if(buffer.byteLength>1000000)throw new Error();
   $('wr-input').value=new TextDecoder('utf-8',{fatal:true}).decode(buffer);
   $('wr-status').textContent='파일을 읽었습니다. 결과 검증을 선택하세요.';
  }catch{if(token===generation)fail('UTF-8 JSON 파일을 확인하세요.');}
 });
 $('wr-verify').addEventListener('click',async()=>{
  const token=resetOutput('결과 기록 검증 중');
  try{
   const receipt=engine.parse($('wr-input').value);
   const result=await engine.verifyReceipt(receipt,{expectedReceiptSha256:$('wr-hash').value.trim()||null,expectedReviewSha256:$('wr-review-hash').value.trim()||null});
   if(token===generation)render(result,receipt);
  }catch{if(token===generation)fail('결과 구조, 해시 또는 업무 범위가 일치하지 않거나 SHA-256을 지원하지 않는 브라우저입니다. 로컬 CLI에서도 확인할 수 있습니다.');}
 });
 $('wr-clear').addEventListener('click',()=>{for(const id of ['wr-input','wr-file','wr-hash','wr-review-hash'])$(id).value='';resetOutput('결과 입력 대기');});
})();
