// SPDX-License-Identifier: Apache-2.0
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const engine=globalThis.KoreanSkillsWeb;
 const err=$('input-error');
 if(!engine){err.hidden=false;err.textContent='계산 엔진을 불러오지 못했습니다. 같은 폴더의 파일을 확인하세요.';return;}
 const tools=engine.listTools(),packs=engine.listPacks(),byName=new Map(tools.map(t=>[t.name,t]));
 const form=$('tool-form'),fields=$('fields'),input=$('json-input'),metrics=$('metrics'),output=$('output'),review=$('review-tables');
 let active=null,mode='form',controls=new Map(),resultText='';
 const el=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
 const roundLabels={'floor':'내림','ceil':'올림','half-up':'반올림'};
 const labels={...roundLabels,'user-confirmed':'사용자 확인','unconfirmed':'미확인','not-applicable':'해당 없음','ordinary':'통상임금','average':'평균임금','income':'수입','expense':'지출','business':'사업','non-business':'사업 외','unclassified':'미분류','missing-evidence':'증빙 누락','negative-adjustment-review':'음수 조정 검토','matched':'일치','missing':'실정산 누락','unexpected':'기대 내역 없음','over':'초과 정산','under':'부족 정산'};
 const labelOf=v=>Object.hasOwn(labels,v)?labels[v]:String(v);
 const fmt=n=>new Intl.NumberFormat('ko-KR',{maximumFractionDigits:2}).format(n);
 $('version').textContent='· V'+engine.version+' PREVIEW';
 $('tool-count').textContent=tools.length+'개';
 function error(message,ctrl=null){err.hidden=false;err.textContent=message;if(ctrl){ctrl.setAttribute('aria-invalid','true');ctrl.focus();}}
 function clearError(){err.hidden=true;err.textContent='';for(const {ctrl} of controls.values())ctrl.removeAttribute('aria-invalid');input.removeAttribute('aria-invalid');}
 function invalidate(message='입력값이 변경됐습니다. 다시 계산해 주세요.'){
  resultText='';metrics.replaceChildren();metrics.hidden=true;review.replaceChildren();review.hidden=true;output.textContent='';$('raw-result').hidden=true;$('raw-result').open=false;$('copy-status').textContent='';$('result-empty').hidden=false;$('result-state').className='status';$('result-state').textContent='입력 대기';$('input-status').textContent=message;clearError();
 }
 function normalize(s){return String(s).normalize('NFKC').toLowerCase().replace(/[\s_-]+/gu,'');}
 function renderChoices(query=''){
  const q=normalize(query);$('tool-list').replaceChildren();let count=0;
  for(const t of tools){
   if(q&&!normalize(t.title+' '+t.name+' '+t.description).includes(q))continue;
   const b=el('button',undefined,'tool-choice');b.type='button';b.dataset.tool=t.name;b.setAttribute('aria-pressed',String(active?.name===t.name));b.append(el('span',t.title),el('small','↗'));b.addEventListener('click',()=>selectTool(t.name));$('tool-list').append(b);count++;
  }
  $('no-tools').hidden=count!==0;
 }
 function integer(raw,label){
  if(!/^-?\d+$/.test(raw.trim()))throw new Error(label+'에는 정수만 입력해 주세요.');
  const n=Number(raw.trim());if(!Number.isSafeInteger(n))throw new Error(label+'의 숫자 범위를 확인해 주세요.');return n;
 }
 const nullableInteger=s=>Array.isArray(s.anyOf)&&s.anyOf.length===2&&s.anyOf.some(x=>x.type==='null')&&s.anyOf.some(x=>x.type==='integer');
 function encodeField(s,v){
  if(v===undefined)return '';
  if(s.type==='array'&&s.items?.type==='integer')return v.length?v.join(', '):'[]';
  if(s.type==='array'||s.type==='object')return JSON.stringify(v,null,2);
  return String(v);
 }
 function renderFields(data){
  fields.replaceChildren();controls=new Map();
  for(const [key,s] of Object.entries(active.schema.properties)){
   const required=active.schema.required.includes(key),label=active.fields[key]??key;
   const row=el('div',undefined,'field'),tagId='field-'+key;
   const lab=el('label',label);lab.htmlFor=tagId;if(!required)lab.append(el('span','선택','optional'));row.append(lab);
   let ctrl,hint='';
   if(s.enum){
    ctrl=el('select');for(const value of s.enum){const option=el('option',labelOf(value));option.value=value;ctrl.append(option);}
    if(!required||data[key]===undefined){const option=el('option','선택하세요');option.value='';ctrl.prepend(option);}
   }else if(s.type==='integer'||nullableInteger(s)){
    ctrl=el('input');ctrl.type='text';ctrl.inputMode=nullableInteger(s)?'text':s.minimum>=0?'numeric':'text';ctrl.placeholder=nullableInteger(s)?'정수 또는 null':'정수 입력';
    hint=nullableInteger(s)?'정수, 명시적 null 또는 빈 입력(누락)을 사용하세요.':key.endsWith('Bps')?'100bps = 1%, 1000bps = 10%.':'쉼표 없이 정수로 입력하세요.';
   }else if(s.type==='string'){
    ctrl=el('input');ctrl.type='text';ctrl.spellcheck=false;
    const dateField=['asOf','start','end'].includes(key);
    ctrl.placeholder=dateField?'YYYY-MM-DD':'가명 참조값';
    hint=dateField?'실제 달력 날짜를 YYYY-MM-DD로 입력하세요.':'개인 식별정보 대신 가명 참조값을 입력하세요.';
   }else if(s.type==='array'&&s.items?.type==='integer'){
    ctrl=el('input');ctrl.type='text';ctrl.placeholder='1000, 2000, 3000';hint=key==='weekendIsoDays'?'월요일=1, 일요일=7. 휴무 요일이 없으면 []를 입력하세요.':'정수 금액은 쉼표로 구분하고 빈 목록은 []로 입력하세요. 천 단위 구분 쉼표는 사용하지 않습니다.';
   }else{
    ctrl=el('textarea');ctrl.rows=6;ctrl.spellcheck=false;row.classList.add('full');hint='예제 형식과 같은 JSON 배열을 입력하세요.';
   }
   ctrl.id=tagId;ctrl.name=key;ctrl.autocomplete='off';ctrl.value=encodeField(s,data[key]);if(required)ctrl.setAttribute('aria-required','true');if(ctrl.tagName!=='SELECT')ctrl.maxLength=s.type==='string'?(s.maxLength??(key==='asOf'?10:1000000)):1000000;
   if(hint){const h=el('p',hint,'hint');h.id='hint-'+key;ctrl.setAttribute('aria-describedby',h.id);row.append(ctrl,h);}else row.append(ctrl);
   ctrl.addEventListener('input',()=>invalidate());ctrl.addEventListener('change',()=>invalidate());fields.append(row);controls.set(key,{ctrl,s,required,label});
  }
 }
 function fieldError(message,ctrl){
  const e=new Error(message);e.control=ctrl;throw e;
 }
 function formValue({complete=true}={}){
  const data={};
  for(const [key,{ctrl,s,required,label}] of controls){
   const raw=s.type==='string'&&!s.enum?ctrl.value:ctrl.value.trim();
   if(!raw){if(complete&&required)fieldError(label+'을(를) 입력해 주세요.',ctrl);continue;}
   try{
    // Bound the raw text before any conversion or JSON parsing.
    if(raw.length>1000000)throw new Error('입력 크기 제한을 초과했습니다.');
    if(nullableInteger(s))data[key]=raw==='null'?null:integer(raw,label);
    else if(s.type==='integer')data[key]=integer(raw,label);
    else if(s.enum||s.type==='string')data[key]=raw;
    else if(s.type==='array'&&s.items?.type==='integer'){
     data[key]=/^\[\s*\]$/.test(raw)?[]:raw.split(',').map(v=>integer(v,label));
    }else data[key]=engine.parseValue(raw);
    if(!engine.editableField(active.name,key,data[key]))throw new Error(label+'의 형식 또는 허용 범위를 확인해 주세요.');
   }catch(e){fieldError(e instanceof Error?e.message:label+'의 입력을 확인해 주세요.',ctrl);}
  }
  return engine.validateInput(data);
 }
 function jsonValue(){
  try{return engine.parseInput(input.value);}
  catch(e){fieldError(e instanceof Error?e.message:'JSON 입력을 확인해 주세요.',input);}
 }
 function applyMode(next,data){
  mode=next;$('form-mode').setAttribute('aria-pressed',String(next==='form'));$('json-mode').setAttribute('aria-pressed',String(next==='json'));fields.hidden=next!=='form';$('json-panel').hidden=next!=='json';
  if(next==='form')renderFields(data);else input.value=JSON.stringify(data,null,2);
 }
 function switchMode(next){
  if(!active||next===mode)return;
  try{
   const data=mode==='form'?formValue({complete:false}):jsonValue();
   // Preserve missing fields and explicitly supplied empty arrays. Never drop
   // unsupported fields or coerce a JSON value to a different type.
   if(next==='form')for(const [k,v] of Object.entries(data)){
    if(!engine.editableField(active.name,k,v))fieldError('입력 폼으로 옮길 수 없는 항목 또는 값이 있습니다. JSON을 수정해 주세요.',input);
   }
   applyMode(next,data);clearError();
  }catch(e){error(e instanceof Error?e.message:'입력 형식을 확인해 주세요.',e.control??null);}
 }
 function loadExample(){
  if(!active)return;applyMode(mode,active.example);invalidate('합성 예제 입력값입니다. 실제 값으로 바꿔 계산할 수 있습니다.');
 }
 function selectTool(name){
  const tool=byName.get(name);if(!tool)return;
  active=tool;$('tool-title').textContent=tool.title;$('tool-category').textContent=tool.category;$('tool-description').textContent=tool.description;$('tool-note').textContent=tool.note;
  $('guide-link').href='https://github.com/uulab-official/korean-skills/tree/main/skills/'+tool.name;
  mode='form';loadExample();renderChoices($('tool-search').value);
 }
 function displayValue(v,kind){
  if(v===null||v===undefined)return '해당 없음 / 미확인';
  if(kind==='won')return fmt(v)+'원';if(kind==='bps')return fmt(v/100)+'%';if(kind==='count')return fmt(v)+'개';if(kind==='days')return fmt(v)+'일';if(kind==='minutes')return fmt(v)+'분';if(kind==='status')return labelOf(v);if(kind==='listCount')return fmt(v.length)+'개';if(kind==='flags')return v.length?v.map(labelOf).join(' · '):'별도 표시 없음';if(kind==='refs')return v.join(', ');return String(v);
 }

 // CSV is a local review export, not a tax filing or a substitute for the
 // complete machine-readable JSON. Preserve numeric values and neutralize
 // text that spreadsheet programs may otherwise interpret as formulas.
 function csvFormulaRisk(value){
  const normalized=value.normalize('NFKC');
  return /^[\s\uFEFF\u200B-\u200F\u202A-\u202E\u2060-\u206F]*[=+\-@]/u.test(normalized)||/^[\s\uFEFF\u200B-\u200F\u202A-\u202E\u2060-\u206F]*[\t\r\n]/u.test(value);
 }
 function csvCell(value){
  if(value===null||value===undefined)return '""';
  let text=String(value);
  if(typeof value==='string'&&csvFormulaRisk(text))text="'"+text;
  return '"'+text.replace(/"/g,'""')+'"';
 }
 function csvHeader(label,kind){
  const units={won:'원',bps:'%',minutes:'분',days:'일',count:'개',listCount:'개'};
  return Object.hasOwn(units,kind)?label+' ('+units[kind]+')':label;
 }
 function csvValue(value,kind){
  if(value===null||value===undefined)return null;
  if(kind==='bps')return value/100;
  if(kind==='listCount')return value.length;
  if(typeof value==='number')return value;
  return displayValue(value,kind);
 }
 function reviewCsv(spec,rows){
  const header=spec.columns.map(([,label,kind])=>csvHeader(label,kind));
  const lines=[header,...rows.map(row=>spec.columns.map(([key,,kind])=>csvValue(row[key],kind)))];
  return '\uFEFF'+lines.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
 }
 function downloadCsv(spec,rows,status){
  if(!rows.length)return;
  let url=null,link=null;
  try{
   const blob=new Blob([reviewCsv(spec,rows)],{type:'text/csv;charset=utf-8'});
   url=URL.createObjectURL(blob);link=el('a');link.href=url;link.download=active.name+'-'+spec.source+'.csv';link.hidden=true;
   document.body.append(link);link.click();status.textContent='CSV 다운로드를 요청했습니다. 저장 파일을 확인해 주세요.';
  }catch{status.textContent='CSV를 다운로드하지 못했습니다. 전체 JSON 결과를 사용할 수 있습니다.';}
  finally{link?.remove();if(url!==null){const release=url;setTimeout(()=>URL.revokeObjectURL(release),1000);}}
 }
 function renderReviewTables(result){
  review.replaceChildren();
  for(const spec of active.tables??[]){
   const source=result[spec.source];
   const rows=spec.entries?Object.entries(source).map(([kind,values])=>({kind,...values})):source;
   if(!Array.isArray(rows))throw new Error('결과 표를 표시할 수 없습니다.');
   const section=el('section',undefined,'review-section'),heading=el('h3',spec.title);
   section.append(heading);
   if(!rows.length){section.append(el('p','제공된 결과 항목이 없습니다.','hint'));review.append(section);continue;}
   const toolbar=el('div',undefined,'review-toolbar'),searchField=el('div',undefined,'review-search-field');
   const search=el('input'),searchLabel=el('label','결과 검색'),download=el('button','CSV 다운로드','secondary review-export');
   search.type='search';search.className='review-search';search.id='review-search-'+spec.source;searchLabel.htmlFor=search.id;search.placeholder='참조, 분류, 검토 사항…';search.autocomplete='off';search.maxLength=200;search.spellcheck=false;
   search.setAttribute('aria-describedby','review-count-'+spec.source);download.type='button';
   searchField.append(searchLabel,search);toolbar.append(searchField,download);section.append(toolbar);
   const exportStatus=el('p',undefined,'hint review-export-status');exportStatus.setAttribute('role','status');
   section.append(el('p','CSV는 검색에 일치하는 전체 행을 저장합니다. 공유 전에 내용과 참조값을 확인하세요.','hint'),exportStatus);
   const scroll=el('div',undefined,'review-scroll');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label',spec.title);
   const table=el('table',undefined,'review-table'),caption=el('caption',spec.title,'sr'),head=el('thead'),tr=el('tr');
   for(const [,label] of spec.columns){const th=el('th',label);th.scope='col';tr.append(th);}
   head.append(tr);const body=el('tbody');table.append(caption,head,body);scroll.append(table);section.append(scroll);
   const empty=el('p','검색 결과가 없습니다. 검색어를 변경해 주세요.','hint review-empty');empty.hidden=true;section.append(empty);
   const pager=el('div',undefined,'review-pager'),prev=el('button','이전','secondary'),next=el('button','다음','secondary'),status=el('span',undefined,'hint');
   prev.type=next.type='button';status.id='review-count-'+spec.source;status.setAttribute('role','status');
   let page=0,filtered=rows;const size=50;
   // Build the search index once from the visible, localized columns and raw
   // values; neither search nor export mutates the original result.
   const index=rows.map(row=>({row,text:spec.columns.map(([key,,kind])=>normalize(displayValue(row[key],kind))+' '+normalize(row[key]??'')).join(' ')}));
   function paint(){
    body.replaceChildren();
    for(const row of filtered.slice(page*size,(page+1)*size)){
     const r=el('tr');
     for(const [key,,kind] of spec.columns)r.append(el('td',displayValue(row[key],kind)));
     body.append(r);
    }
    const last=Math.max(0,Math.ceil(filtered.length/size)-1);
    prev.disabled=page===0;next.disabled=page===last;prev.hidden=next.hidden=last===0;
    download.disabled=!filtered.length;scroll.hidden=!filtered.length;empty.hidden=!!filtered.length;
    status.textContent=filtered.length?(page*size+1)+'–'+Math.min(filtered.length,(page+1)*size)+' / '+filtered.length+'개':'0 / 0개';
    if(filtered.length!==rows.length)status.textContent+=' (전체 '+rows.length+'개)';
   }
   search.addEventListener('input',()=>{
    const terms=search.value.slice(0,200).trim().split(/\s+/u).map(normalize).filter(Boolean);
    filtered=terms.length?index.filter(x=>terms.every(term=>x.text.includes(term))).map(x=>x.row):rows;
    page=0;exportStatus.textContent='';paint();
   });
   prev.addEventListener('click',()=>{if(page>0){page--;paint();}});
   next.addEventListener('click',()=>{if((page+1)*size<filtered.length){page++;paint();}});
   download.addEventListener('click',()=>downloadCsv(spec,filtered,exportStatus));
   pager.append(prev,status,next);section.append(pager);
   paint();review.append(section);
  }
  review.hidden=!review.childElementCount;
 }
 function calculate(event){
  event.preventDefault();if(!active)return;invalidate('계산에 사용한 입력값을 확인하세요.');
  try{
   const data=mode==='form'?formValue():jsonValue();
   let result;try{result=engine.execute(active.name,data);}catch{throw new Error('계산하지 못했습니다. 숫자 범위, 세율·수수료 및 입력 간 관계를 확인해 주세요.');}
   for(const [key,label,kind] of active.results){
    const value=result[key],card=el('div',undefined,'metric'+(typeof value==='number'&&value<0?' negative':''));
    card.append(el('div',label,'metric-label'),el('div',displayValue(value,kind),'metric-value'));metrics.append(card);
   }
   renderReviewTables(result);
   resultText=JSON.stringify(result,null,2);output.textContent=resultText;metrics.hidden=false;$('raw-result').hidden=false;$('result-empty').hidden=true;$('result-state').className='status done';$('result-state').textContent='계산 완료';
  }catch(e){
   metrics.replaceChildren();metrics.hidden=true;review.replaceChildren();review.hidden=true;
   error(e instanceof Error?e.message:'입력 형식을 확인해 주세요.',e.control??null);
  }
 }
 async function copy(value,status){
  if(!value)return;
  try{if(!navigator.clipboard)throw new Error();await navigator.clipboard.writeText(value);status.textContent='복사했습니다.';}
  catch{status.textContent='클립보드 복사가 제한되었습니다. 표시된 텍스트를 직접 선택해 복사해 주세요.';}
 }
 function renderPacks(){
  for(const p of packs){
   const card=el('article',undefined,'panel pack');card.append(el('h3',p.title),el('p',p.description),el('p',p.skills.length+'개 스킬 · '+p.skills.filter(s=>s.helper).length+'개 실행 도구'));
   const details=el('details'),summary=el('summary','구성 스킬 보기'),ul=el('ul');for(const s of p.skills){const li=el('li'),a=el('a',s.title);a.href='https://github.com/uulab-official/korean-skills/tree/main/skills/'+s.name;li.append(a);ul.append(li);}details.append(summary,ul);card.append(details);
   const command='python scripts/install.py plan --dest /path/to/skills --pack '+p.id,code=el('code',command),b=el('button','설치 준비 명령 복사','secondary');b.type='button';b.addEventListener('click',()=>copy(command,$('pack-status')));card.append(code,b);$('pack-grid').append(card);
  }
 }
 form.addEventListener('submit',calculate);$('form-mode').addEventListener('click',()=>switchMode('form'));$('json-mode').addEventListener('click',()=>switchMode('json'));
 input.addEventListener('input',()=>invalidate());$('tool-search').addEventListener('input',e=>renderChoices(e.target.value));
 $('reset').addEventListener('click',loadExample);$('clear').addEventListener('click',()=>{if(active){applyMode(mode,{});invalidate('입력을 초기화했습니다. 필요한 값을 입력하세요.');}});
 $('copy-result').addEventListener('click',()=>copy(resultText,$('copy-status')));
 renderPacks();
 const selected=new URLSearchParams(globalThis.location?.search??'').get('tool');
 selectTool(byName.has(selected)?selected:tools[0].name);
})();
