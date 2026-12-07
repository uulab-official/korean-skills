// SPDX-License-Identifier: Apache-2.0
(function(){
 'use strict';
 const $=id=>document.getElementById(id),engine=globalThis.KoreanSkillsTaxCsv;
 const names=['ledger','vat','accounts','transactions','allocations'];
 const labels={ledger:'수입·지출 장부',vat:'매입·매출 자료',accounts:'가명 계좌',transactions:'입출금 내역',allocations:'장부 배분'};
 let revision=0,prepared=null;
 const pending=new Map(),fileTokens=new Map(),rawTexts=new Map();
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 function invalidate(message='입력이 변경되었습니다. 다시 검토하세요.'){
  revision++;prepared=null;$('tc-result').hidden=true;$('tc-export').disabled=true;$('tc-copy').disabled=true;
  $('tc-error').hidden=true;$('tc-error').textContent='';$('tc-status').textContent=message;
  $('tc-summary').replaceChildren();$('tc-preview').replaceChildren();$('tc-tables').replaceChildren();
  $('tc-digest').value='';$('tc-json').value='';$('tc-json-details').open=false;$('tc-copy-status').textContent='';
  $('tc-review').disabled=pending.size>0;
  return revision;
 }
 function fail(message){$('tc-error').textContent=message;$('tc-error').hidden=false;$('tc-status').textContent='검토하지 못했습니다.';}
 function syncPanels(){$('tc-vat-panel').hidden=!$('tc-vat-on').checked;$('tc-cash-panel').hidden=!$('tc-cash-on').checked;}
 function cancelFile(name){fileTokens.set(name,(fileTokens.get(name)??0)+1);pending.delete(name);rawTexts.delete(name);}
 function retainText(name,value){$('tc-'+name).value=value;rawTexts.set(name,{raw:value,display:$('tc-'+name).value});}
 function textOf(name){const current=$('tc-'+name).value,stored=rawTexts.get(name);return stored&&stored.display===current?stored.raw:current;}
 function setText(name,value){cancelFile(name);retainText(name,value);$('tc-'+name+'-file').value='';$('tc-'+name+'-status').textContent='';}
 function download(name,text,mime){
  const url=URL.createObjectURL(new Blob([text],{type:mime})),a=document.createElement('a');
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 for(const name of names){
  $('tc-'+name).addEventListener('input',()=>{cancelFile(name);$('tc-'+name+'-status').textContent='';invalidate();});
  $('tc-'+name+'-file').addEventListener('change',async()=>{
   const file=$('tc-'+name+'-file').files?.[0];$('tc-'+name+'-file').value='';
   cancelFile(name);$('tc-'+name).value='';invalidate('파일 읽기 중');
   const status=$('tc-'+name+'-status');
   if(!file){status.textContent='파일 선택 취소';return;}
   if(file.size>500000){status.textContent='최대 500,000바이트를 초과했습니다.';return;}
   const token=fileTokens.get(name);pending.set(name,token);$('tc-review').disabled=true;status.textContent='읽기 중';
   try{
    const bytes=await file.arrayBuffer();
    if(fileTokens.get(name)!==token)return;
    if(bytes.byteLength>500000)throw Error();
    // Preserve an initial BOM for exact UTF-8 CSV text digest parity.
    retainText(name,new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes));
    status.textContent='파일 읽기 완료 · 내용 확인 후 검토';
   }catch{if(fileTokens.get(name)===token)status.textContent='UTF-8 CSV 파일을 확인하세요.';}
   finally{if(fileTokens.get(name)===token){pending.delete(name);invalidate('파일 입력을 확인하고 검토하세요.');}}
  });
 }
 for(const id of ['tc-date','tc-year','tc-vat-start','tc-vat-end','tc-rounding','tc-cash-start','tc-cash-end','tc-meta'])$(id).addEventListener('input',()=>invalidate());
 for(const id of ['tc-vat-on','tc-cash-on'])$(id).addEventListener('change',()=>{syncPanels();invalidate();});
 for(const button of document.querySelectorAll('[data-tax-template]'))button.addEventListener('click',()=>{
  const name=button.dataset.taxTemplate,template=engine.templates($('tc-lang').value)[name];
  download('tax-'+name+'.csv','\uFEFF'+template,'text/csv;charset=utf-8');
 });
 function reset(){
  for(const name of names)setText(name,'');
  for(const id of ['tc-date','tc-year','tc-vat-start','tc-vat-end','tc-cash-start','tc-cash-end','tc-meta'])$(id).value='';
  $('tc-vat-on').checked=false;$('tc-cash-on').checked=false;$('tc-rounding').value='half-up';
  syncPanels();invalidate('자료 입력 대기');
 }
 $('tc-clear').addEventListener('click',reset);
 $('tc-example').addEventListener('click',()=>{
  reset();const e=engine.example();
  $('tc-date').value=e.reportDate;$('tc-year').value=String(e.taxYear);
  $('tc-vat-on').checked=true;$('tc-cash-on').checked=true;
  $('tc-vat-start').value=e.vat.period.start;$('tc-vat-end').value=e.vat.period.end;$('tc-rounding').value=e.vat.rounding;
  $('tc-cash-start').value=e.cash.period.start;$('tc-cash-end').value=e.cash.period.end;
  setText('ledger',e.ledgerCsv);setText('vat',e.vat.documentsCsv);setText('accounts',e.cash.accountsCsv);setText('transactions',e.cash.transactionsCsv);setText('allocations',e.cash.allocationsCsv);
  $('tc-meta').value=JSON.stringify({sources:e.sources,bindings:e.bindings},null,2);syncPanels();invalidate('합성 예제 입력 완료');
 });
 function input(){
  const year=$('tc-year').value;
  if(!/^\d{4}$/.test(year))throw Error('귀속연도를 확인하세요.');
  const raw=$('tc-meta').value;
  if(raw.length>1000000||new TextEncoder().encode(raw).length>1000000)throw Error('증빙 입력 크기 제한');
  let meta={};
  if(raw.trim()){
   try{meta=JSON.parse(raw);}catch{throw Error('증빙 JSON 문법을 확인하세요.');}
   if(!meta||typeof meta!=='object'||Array.isArray(meta)||Object.keys(meta).some(k=>!['sources','bindings'].includes(k)))throw Error('증빙 JSON에는 sources와 bindings만 허용합니다.');
  }
  const q={reportDate:$('tc-date').value,taxYear:Number(year),ledgerCsv:textOf('ledger'),...meta};
  if($('tc-vat-on').checked)q.vat={period:{start:$('tc-vat-start').value,end:$('tc-vat-end').value},rounding:$('tc-rounding').value,documentsCsv:textOf('vat')};
  if($('tc-cash-on').checked)q.cash={period:{start:$('tc-cash-start').value,end:$('tc-cash-end').value},accountsCsv:textOf('accounts'),transactionsCsv:textOf('transactions'),allocationsCsv:textOf('allocations')};
  return q;
 }
 const won=v=>v==null?'미확인':v.toLocaleString('ko-KR')+'원';
 function row(label,value){const n=el('div',undefined,'tax-preview-row');n.append(el('span',label),el('strong',String(value)));return n;}
 function render(p){
  prepared=p;const r=p.review,v=p.preview;
  for(const [title,n] of [['장부',r.ledgerRecords],['매입·매출',r.vatDocuments],['입출금',r.cashTransactions],['증빙 검토 필요',r.reviewNeededScopes]]){
   const card=el('div');card.append(el('strong',n===null?'미입력':String(n)),el('span',title));$('tc-summary').append(card);
  }
  $('tc-preview').append(row('사업 분류 기록 차액',won(v.businessRecordedNetWon)));
  if(v.vat)$('tc-preview').append(row('매출 산술 세액',won(v.vat.outputTaxWon)),row('명시 분류 기준 차액',won(v.vat.netScenarioWon)),row('공제 분류 미확인',v.vat.unreviewedPurchases+'건'));
  if(v.cash)$('tc-preview').append(row('입출금 순이동',won(v.cash.netMovementWon)),row('미배분 금액',won(v.cash.unallocatedWon)),row('잔액 불일치',v.cash.balanceMismatches+'개'));
  for(const t of r.tables){
   const item=el('details');item.append(el('summary',labels[t.table]+' · '+t.records+'건 · '+t.headerLanguage),el('p',t.sourceSha256,'tax-hash'));$('tc-tables').append(item);
  }
  $('tc-digest').value=r.reviewSha256;$('tc-result').hidden=false;$('tc-export').disabled=false;$('tc-copy').disabled=false;$('tc-status').textContent='자료 구조·산술 검토 완료 · 신고 또는 실제 지급 인증 아님';
 }
 function message(e){
  const m=e instanceof Error?e.message:String(e?.message??'');
  const row=/^Invalid (ledger|vat|accounts|transactions|allocations) CSV record (\d+)$/.exec(m);
  if(row)return labels[row[1]]+' '+row[2]+'행의 금액·날짜·분류·참조를 확인하세요.';
  const header=/^(Unexpected CSV headers|Invalid CSV syntax|CSV row limit exceeded) in (ledger|vat|accounts|transactions|allocations)$/.exec(m);
  if(header)return labels[header[2]]+'의 헤더 순서·CSV 문법·행 수를 확인하세요.';
  if(m==='SHA-256 unavailable')return '보안 컨텍스트에서 SHA-256을 사용할 수 없습니다.';
  if(['귀속연도를 확인하세요.','증빙 입력 크기 제한','증빙 JSON 문법을 확인하세요.','증빙 JSON에는 sources와 bindings만 허용합니다.'].includes(m))return m;
  return '자료 범위·필수 금액·연결·증빙 또는 크기 제한을 확인하세요.';
 }
 $('tc-review').addEventListener('click',async()=>{
  if(pending.size)return;
  const token=invalidate('검토 중');$('tc-review').disabled=true;
  try{
   const p=await engine.prepare(input());
   if(token===revision)render(p);
  }catch(e){if(token===revision)fail(message(e));}
  finally{if(token===revision)$('tc-review').disabled=pending.size>0;}
 });
 $('tc-export').addEventListener('click',()=>{if(prepared)download('tax-report-input.json',JSON.stringify(prepared.envelope,null,2)+'\n','application/json');});
 $('tc-copy').addEventListener('click',async()=>{
  if(!prepared)return;
  const token=revision;
  try{await navigator.clipboard.writeText(prepared.review.reviewSha256);if(token===revision)$('tc-copy-status').textContent='검토 해시 복사 완료';}
  catch{if(token===revision)$('tc-copy-status').textContent='검토 해시를 직접 선택해 복사하세요.';}
 });
 $('tc-json-details').addEventListener('toggle',()=>{$('tc-json').value=$('tc-json-details').open&&prepared?JSON.stringify(prepared.envelope,null,2):'';});
 reset();
})();
