// SPDX-License-Identifier: Apache-2.0
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const engine=globalThis.KoreanSkillsWeb;
 const err=$('input-error');
 if(!engine){err.hidden=false;err.textContent='계산 엔진을 불러오지 못했습니다. 같은 폴더의 파일을 확인하세요.';return;}
 const tools=engine.listTools(),packs=engine.listPacks(),byName=new Map(tools.map(t=>[t.name,t]));
 const form=$('tool-form'),fields=$('fields'),input=$('json-input'),metrics=$('metrics'),output=$('output'),review=$('review-tables');
 let active=null,mode='form',controls=new Map(),resultText='',rowDraft=null;
 const el=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
 const roundLabels={'floor':'내림','ceil':'올림','half-up':'반올림'};
 const labels={...roundLabels,'user-confirmed':'사용자 확인','unconfirmed':'미확인','not-applicable':'해당 없음','ordinary':'통상임금','average':'평균임금','income':'수입','expense':'지출','business':'사업','non-business':'사업 외','unclassified':'미분류','missing-evidence':'증빙 누락','negative-adjustment-review':'음수 조정 검토','matched':'일치','missing':'실정산 누락','unexpected':'기대 내역 없음','over':'초과 정산','under':'부족 정산','sale':'판매','return':'반품','grant':'발생','use':'사용','expire':'기록 소멸'};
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
   if(canEditRows(s)){
    const actions=el('div',undefined,'field-tools'),edit=el('button','표로 편집','secondary row-editor-open');
    edit.type='button';edit.dataset.field=key;edit.setAttribute('aria-haspopup','dialog');
    edit.addEventListener('click',()=>openRowEditor(key,edit));
    actions.append(edit,el('span','JSON 대신 행 단위로 입력','hint'));row.append(actions);
   }
   ctrl.addEventListener('input',()=>invalidate());ctrl.addEventListener('change',()=>invalidate());fields.append(row);controls.set(key,{ctrl,s,required,label});
  }
 }

 // Bounded transactional editor for the seven existing simple object arrays.
 // The original textarea remains the source of truth until Apply succeeds.
 const MAX_EDITOR_ROWS=100;
 const rowLabels={kind:'구분',quantity:'수량',unitPrice:'단가 (원)',discount:'할인 (원)',taxRateBps:'세율 (bps)',supply:'공급가 (원)',rateBps:'세율 (bps)',ref:'참조',date:'날짜',grantRef:'발생 참조',minutes:'분',evidenceRef:'증빙 참조',scope:'분류',amountWon:'기록 금액 (원)',orderId:'주문 참조',transactionId:'거래 참조',won:'정산액 (원)'};
 const nullableString=s=>Array.isArray(s.anyOf)&&s.anyOf.length===2&&s.anyOf.some(x=>x.type==='null')&&s.anyOf.some(x=>x.type==='string');
 function canEditRows(s){
  return s.type==='array'&&s.items?.type==='object'&&Object.entries(s.items.properties??{}).length>0&&Object.entries(s.items.properties).every(([key,p])=>Object.hasOwn(rowLabels,key)&&(p.type==='string'||p.type==='integer'||nullableString(p)));
 }
 function parseEditorCell(schema,raw,presence,required,label){
  if(typeof raw!=='string'||/[\u0000-\u001F\u007F-\u009F\uD800-\uDFFF]/u.test(raw))throw new Error(label+'의 입력 형식을 확인해 주세요.');
  if(nullableString(schema)){
   if(presence==='null')return null;
   if(presence==='omit'){
    if(required)throw new Error(label+'을(를) 입력해 주세요.');
    return undefined;
   }
   if(presence!=='value'||raw==='')throw new Error(label+'의 값을 입력해 주세요.');
   schema=schema.anyOf.find(x=>x.type==='string');
  }
  if(raw===''){
   if(required)throw new Error(label+'을(를) 입력해 주세요.');
   return undefined;
  }
  if(schema.type==='integer'){
   const n=integer(raw,label);
   if(n<(schema.minimum??Number.MIN_SAFE_INTEGER)||n>(schema.maximum??Number.MAX_SAFE_INTEGER))throw new Error(label+'의 허용 범위를 확인해 주세요.');
   return n;
  }
  if(schema.type==='string'){
   const length=Array.from(raw).length;
   if((schema.enum&&!schema.enum.includes(raw))||length<(schema.minLength??0)||length>(schema.maxLength??Infinity)||(schema.pattern&&!new RegExp(schema.pattern,'u').test(raw)))throw new Error(label+'의 형식을 확인해 주세요.');
   return raw;
  }
  throw new Error('표에서 지원하지 않는 입력 형식입니다.');
 }

 // Explicit delimiter, bounded rows, strict quotes. Never guess columns or
 // evaluate formulas from spreadsheet data. A blank optional cell is omitted.
 const MAX_PASTE_CHARS=128000;
 // A UTF-8 code point uses at most three bytes per UTF-16 code unit
 // (supplementary characters use four bytes for two units). Allow one BOM.
 const MAX_EDITOR_FILE_BYTES=MAX_PASTE_CHARS*3+3;
 function validDelimitedText(text){
  return !!text&&!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uD800-\uDFFF]/u.test(text);
 }
 async function readEditorFile(file){
  const format=typeof file?.name==='string'?/\.([ct]sv)$/iu.exec(file.name)?.[1]?.toLowerCase():null;
  if(!format||typeof file.arrayBuffer!=='function')throw new Error('CSV 또는 TSV 파일만 선택해 주세요.');
  if(!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX_EDITOR_FILE_BYTES)throw new Error('파일 크기 한도를 확인해 주세요. 최대 384,003바이트입니다.');
  let text;
  try{
   const buffer=await file.arrayBuffer();
   if(buffer.byteLength!==file.size||buffer.byteLength>MAX_EDITOR_FILE_BYTES)throw new Error();
   text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);
  }catch{throw new Error('파일을 읽을 수 없습니다. UTF-8 CSV 또는 TSV 파일을 사용하세요.');}
  if(text.length>MAX_PASTE_CHARS)throw new Error('파일의 텍스트가 128,000 UTF-16 한도를 초과했습니다.');
  if(!validDelimitedText(text))throw new Error('빈 파일 또는 지원하지 않는 문자가 있습니다.');
  return {format,text};
 }
 // Header-only templates contain schema names, never user-entered data.
 function editorTemplate(schema,separator){
  if(!canEditRows(schema)||!['\t',','].includes(separator))throw new Error('지원하지 않는 표 형식입니다.');
  const keys=Object.keys(schema.items.properties);
  return separator==='\t'?keys.join('\t'):'\uFEFF'+keys.map(key=>'"'+key.replace(/"/g,'""')+'"').join(',')+'\r\n';
 }
 function parseDelimited(text,separator,limit){
  if(typeof text!=='string'||text.length>MAX_PASTE_CHARS||!['\t',','].includes(separator)||!Number.isInteger(limit)||limit<1||limit>MAX_EDITOR_ROWS)throw new Error('붙여넣기 형식 또는 크기 제한을 확인해 주세요.');
  const source=text.replace(/^\uFEFF/u,'');
  if(!validDelimitedText(source))throw new Error('빈 데이터 또는 지원하지 않는 문자가 있습니다.');
  const rows=[];let row=[],value='',state='start',ended=false;
  function finishCell(){
   row.push(value);value='';state='start';
   if(row.length>16)throw new Error('최대 16개 열까지만 가져올 수 있습니다.');
  }
  function finishRow(){
   finishCell();rows.push(row);row=[];
   if(rows.length>limit+1)throw new Error('표 편집 행 한도를 초과했습니다.');
  }
  for(let i=0;i<source.length;i++){
   const c=source[i];ended=false;
   if(state==='quoted'){
    if(c==='"'){
     if(source[i+1]==='"'){value+='"';i++;}else state='closed';
    }else value+=c;
    continue;
   }
   if(c===separator){finishCell();continue;}
   if(c==='\r'||c==='\n'){
    if(c==='\r'&&source[i+1]==='\n')i++;
    finishRow();ended=true;continue;
   }
   if(state==='closed')throw new Error('닫는 인용부호 뒤의 문자를 확인해 주세요.');
   if(c==='"'){
    if(state!=='start')throw new Error('인용부호 형식을 확인해 주세요.');
    state='quoted';
   }else{value+=c;state='plain';}
  }
  if(state==='quoted')throw new Error('닫히지 않은 인용부호가 있습니다.');
  if(!ended)finishRow();
  if(rows.length<2)throw new Error('열 이름과 한 개 이상의 데이터 행이 필요합니다.');
  return rows;
 }
 function importEditorRows(schema,text,separator,limit){
  if(!canEditRows(schema))throw new Error('지원하지 않는 표 형식입니다.');
  const [header,...rows]=parseDelimited(text,separator,limit);
  const properties=schema.items.properties,required=schema.items.required;
  const seen=new Set();
  const keys=header.map(name=>{
   const normalized=name.trim();
   const candidates=Object.keys(properties).filter(k=>k===normalized||rowLabels[k]===normalized);
   if(candidates.length!==1||seen.has(candidates[0]))throw new Error('알 수 없거나 중복된 열 이름이 있습니다. 안내된 열 이름을 사용하세요.');
   seen.add(candidates[0]);return candidates[0];
  });
  if(required.some(k=>!seen.has(k)))throw new Error('필수 열 이름이 누락되었습니다.');
  return rows.map((row,index)=>{
   if(row.length!==keys.length)throw new Error((index+2)+'번째 줄의 열 개수가 헤더와 다릅니다.');
   if(row.every(v=>v===''))throw new Error((index+2)+'번째 줄이 비어 있습니다.');
   const item={};
   for(let i=0;i<keys.length;i++){
    const key=keys[i],prop=properties[key],raw=row[i];
    // Enum keys or their exact Korean labels; no fuzzy guessing.
    let value=raw;
    if(prop.enum&&!prop.enum.includes(raw)){
     const matches=prop.enum.filter(v=>labelOf(v)===raw);
     if(matches.length===1)value=matches[0];
    }
    // The string "null" is a value, not a null marker. Explicit null can
    // be selected in the structured editor after import.
    const presence=nullableString(prop)?(value===''?'omit':'value'):undefined;
    const parsed=parseEditorCell(prop,value,presence,required.includes(key),(index+2)+'번째 줄 '+rowLabels[key]);
    if(parsed!==undefined)item[key]=parsed;
   }
   return item;
  });
 }

 function rowEditorError(message,ctrl=null){
  $('row-editor-error').hidden=false;$('row-editor-error').textContent=message;
  if(ctrl){ctrl.setAttribute('aria-invalid','true');ctrl.focus();}
 }
 function clearRowError(){
  $('row-editor-error').hidden=true;$('row-editor-error').textContent='';$('row-editor-paste').removeAttribute('aria-invalid');
  for(const row of rowDraft?.rows??[])for(const c of row.cells.values()){c.input.removeAttribute('aria-invalid');c.presence?.removeAttribute('aria-invalid');}
 }
 function refreshRowEditor(){
  const draft=rowDraft;if(!draft)return;
  draft.rows.forEach((row,i)=>{
   row.number.textContent=String(i+1);
   for(const [key,c] of row.cells){
    c.input.setAttribute('aria-label',(i+1)+'행 '+rowLabels[key]);
    c.presence?.setAttribute('aria-label',(i+1)+'행 '+rowLabels[key]+' 입력 상태');
   }
   row.remove.setAttribute('aria-label',(i+1)+'행 삭제');
  });
  $('row-editor-count').textContent=draft.rows.length+' / '+draft.limit+'행';
  $('row-editor-add').disabled=draft.rows.length>=draft.limit;
  $('row-editor-empty').hidden=draft.rows.length!==0;
 }
 function addEditorRow(values={}){
  const draft=rowDraft;if(!draft||draft.rows.length>=draft.limit)return null;
  const tr=el('tr'),number=el('th');number.scope='row';tr.append(number);
  const cells=new Map();
  for(const [key,s] of Object.entries(draft.schema.items.properties)){
   const td=el('td'),required=draft.schema.items.required.includes(key);
   let input,presence=null;
   const ns=nullableString(s);
   if(s.enum){
    input=el('select');const blank=el('option','선택');blank.value='';input.append(blank);
    for(const value of s.enum){const option=el('option',labelOf(value));option.value=value;input.append(option);}
   }else{
    input=el('input');input.type='text';input.spellcheck=false;input.autocomplete='off';
    input.inputMode=s.type==='integer'&&s.minimum>=0?'numeric':'text';
    input.maxLength=s.type==='integer'?32:s.maxLength??(key==='date'?10:1000);
    input.placeholder=s.type==='integer'?'정수':key==='date'?'YYYY-MM-DD':'참조값';
   }
   if(ns){
    presence=el('select');
    for(const [value,label] of [['omit','미입력'],['null','명시적 null'],['value','값 입력']]){const o=el('option',label);o.value=value;presence.append(o);}
    presence.value=!Object.hasOwn(values,key)?'omit':values[key]===null?'null':'value';
    input.disabled=presence.value!=='value';
    presence.addEventListener('change',()=>{input.disabled=presence.value!=='value';clearRowError();if(!input.disabled)input.focus();});
    td.append(presence);
   }
   input.value=values[key]===null||values[key]===undefined?'':String(values[key]);
   if(required)input.setAttribute('aria-required','true');
   input.addEventListener('input',clearRowError);input.addEventListener('change',clearRowError);
   td.append(input);tr.append(td);cells.set(key,{input,presence,s,required});
  }
  const actions=el('td'),remove=el('button','삭제','secondary row-remove');remove.type='button';actions.append(remove);tr.append(actions);
  const row={tr,number,cells,remove};draft.rows.push(row);$('row-editor-body').append(tr);
  remove.addEventListener('click',()=>{
   const i=draft.rows.indexOf(row);if(i<0)return;draft.rows.splice(i,1);tr.remove();
   clearRowError();refreshRowEditor();
   (draft.rows[i]?.remove??draft.rows[i-1]?.remove??$('row-editor-add')).focus();
  });
  refreshRowEditor();return row;
 }

 function downloadEditorTemplate(){
  const draft=rowDraft;if(!draft)return;
  const status=$('row-editor-import-status');let url=null,link=null;
  try{
   const blob=new Blob([editorTemplate(draft.schema,',')],{type:'text/csv;charset=utf-8'});
   url=URL.createObjectURL(blob);link=el('a');link.href=url;
   link.download=draft.tool+'-'+draft.key+'-template.csv';link.hidden=true;
   document.body.append(link);link.click();
   status.textContent='빈 CSV 템플릿 다운로드를 요청했습니다. 첫 행은 유지하고 아래에 데이터를 입력하세요.';
  }catch{status.textContent='템플릿을 다운로드하지 못했습니다. 엑셀 열 이름 복사를 사용하세요.';}
  finally{link?.remove();if(url!==null){const release=url;setTimeout(()=>URL.revokeObjectURL(release),1000);}}
 }
 function updatePasteSize(){
  const paste=$('row-editor-paste'),count=paste.value.length;
  $('row-editor-paste-size').textContent=count.toLocaleString('ko-KR')+' / '+MAX_PASTE_CHARS.toLocaleString('ko-KR')+' UTF-16';
  if(count>MAX_PASTE_CHARS){
   $('row-editor-error').hidden=false;
   $('row-editor-error').textContent='붙여넣기 크기 한도를 초과했습니다. 데이터를 줄이거나 JSON 입력을 사용하세요. 입력을 자동으로 자르지 않습니다.';
   paste.setAttribute('aria-invalid','true');
  }
 }
 // In-flight file reads are scoped to this draft and invalidated by a
 // different selection, manual input, import, or a closed dialog.
 function cancelEditorFileRead(){
  if(rowDraft)rowDraft.fileReadId++;
  const picker=$('row-editor-file');
  picker.removeAttribute('aria-invalid');
  $('row-editor-file-load').disabled=!picker.files?.length;
  $('row-editor-file-status').textContent='';
 }
 async function loadEditorFile(){
  const draft=rowDraft,picker=$('row-editor-file'),file=picker.files?.[0];
  if(!draft||!file)return;
  const id=++draft.fileReadId,status=$('row-editor-file-status');
  const current=()=>rowDraft===draft&&draft.fileReadId===id;
  $('row-editor-file-load').disabled=true;
  picker.removeAttribute('aria-invalid');
  status.textContent='파일을 읽고 있습니다.';
  try{
   const {format,text}=await readEditorFile(file);
   if(!current())return;
   clearRowError();
   $('row-editor-paste').value=text;
   $('row-editor-separator').value=format;
   $('row-editor-import-status').textContent='';
   updatePasteSize();
   picker.value='';
   status.textContent='파일 내용을 불러왔습니다. 확인 후 편집 표에 가져오기를 눌러 주세요.';
  }catch(e){
   if(!current())return;
   picker.setAttribute('aria-invalid','true');
   status.textContent=e.message;
  }finally{
   if(current())$('row-editor-file-load').disabled=!picker.files?.length;
  }
 }
 function resetRowImport(){
  $('row-editor-import').open=false;
  $('row-editor-file').value='';cancelEditorFileRead();
  $('row-editor-paste').value='';updatePasteSize();
  $('row-editor-separator').value='tsv';
  $('row-editor-import-mode').value='append';
  $('row-editor-import-status').textContent='';
 }
 function importRows(){
  const draft=rowDraft;if(!draft)return;
  cancelEditorFileRead();clearRowError();$('row-editor-import-status').textContent='';
  const paste=$('row-editor-paste'),append=$('row-editor-import-mode').value==='append';
  const limit=draft.limit-(append?draft.rows.length:0);
  if(limit<1){rowEditorError('행 한도에 도달했습니다. 행을 삭제하거나 교체 모드를 선택하세요.',paste);return;}
  let rows;
  try{
   rows=importEditorRows(draft.schema,paste.value,$('row-editor-separator').value==='csv'?',':'\t',limit);
   if(!engine.editableField(draft.tool,draft.key,rows))throw new Error('가져온 행의 스키마를 확인해 주세요.');
   engine.parseValue(JSON.stringify(rows));
  }catch(e){rowEditorError(e.message,paste);return;}
  // Only mutate the draft after every incoming row has passed validation.
  if(!append){draft.rows=[];$('row-editor-body').replaceChildren();}
  for(const row of rows)addEditorRow(row);
  paste.value='';updatePasteSize();refreshRowEditor();
  $('row-editor-import-status').textContent=rows.length+'행을 '+(append?'추가':'교체')+'했습니다. 입력에 적용하기 전에는 원래 입력이 유지됩니다.';
 }

 function openRowEditor(key,trigger){
  if(rowDraft||!active)return;
  const entry=controls.get(key),dialog=$('row-editor');
  if(!entry||!canEditRows(entry.s)||typeof dialog.showModal!=='function'){
   error('이 브라우저에서는 JSON 입력을 사용해 주세요.',entry?.ctrl);return;
  }
  const {ctrl,s,label}=entry,limit=Math.min(MAX_EDITOR_ROWS,s.maxItems);
  let rows;
  try{
   rows=ctrl.value.trim()?engine.parseValue(ctrl.value):[];
   if(!Array.isArray(rows)||rows.length>limit)throw new Error('표 편집은 최대 '+limit+'행까지 가능합니다. 원본 JSON은 유지됩니다.');
   // Validate known fields before constructing controls. An explicit empty
   // draft is allowed even when the final schema requires at least one row.
   if(rows.length&&!engine.editableField(active.name,key,rows))throw new Error('JSON의 필드와 값 형식을 먼저 확인해 주세요. 원본 JSON은 유지됩니다.');
  }catch(e){error(e.message,ctrl);return;}
  rowDraft={key,ctrl,schema:s,limit,rows:[],trigger,tool:active.name,fileReadId:0};
  clearError();clearRowError();resetRowImport();
  $('row-editor-columns').textContent=editorTemplate(s,'\t');
  $('row-editor-title').textContent=label.replace(/ \(JSON 배열\)$/u,'')+' 편집';
  $('row-editor-head').replaceChildren();$('row-editor-body').replaceChildren();
  const head=el('tr');
  for(const label of ['행',...Object.keys(s.items.properties).map(k=>rowLabels[k]+(s.items.required.includes(k)?' *':'')),'편집']){
   const th=el('th',label);th.scope='col';head.append(th);
  }
  $('row-editor-head').append(head);
  for(const row of rows)addEditorRow(row);
  refreshRowEditor();dialog.showModal();$('row-editor-add').focus();
 }
 function closeRowEditor(){
  if(!rowDraft)return;const trigger=rowDraft.trigger;
  rowDraft=null;$('row-editor-body').replaceChildren();$('row-editor-head').replaceChildren();resetRowImport();clearRowError();
  if($('row-editor').open)$('row-editor').close();
  if(trigger.isConnected)trigger.focus();
 }
 function applyRowEditor(){
  const draft=rowDraft;if(!draft)return;clearRowError();
  if(active?.name!==draft.tool||controls.get(draft.key)?.ctrl!==draft.ctrl){closeRowEditor();return;}
  const rows=[];
  for(const [i,row] of draft.rows.entries()){
   const values={};
   for(const [key,c] of row.cells){
    try{const value=parseEditorCell(c.s,c.input.value,c.presence?.value,c.required,(i+1)+'행 '+rowLabels[key]);if(value!==undefined)values[key]=value;}
    catch(e){rowEditorError(e.message,c.input.disabled?c.presence:c.input);return;}
   }
   rows.push(values);
  }
  try{
   if(!engine.editableField(active.name,draft.key,rows))throw new Error('필수 행 수 또는 입력값을 확인해 주세요.');
   // Validate the serialized representation against the shared byte boundary.
   const text=JSON.stringify(rows,null,2);engine.parseValue(text);
   draft.ctrl.value=text;
   closeRowEditor();invalidate('표 편집 내용을 적용했습니다. 다시 계산해 주세요.');
  }catch(e){rowEditorError(e.message);}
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
  if(rowDraft||!active||next===mode)return;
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
  if(rowDraft)return;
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
  event.preventDefault();if(rowDraft||!active)return;invalidate('계산에 사용한 입력값을 확인하세요.');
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
 $('row-editor-add').addEventListener('click',()=>{const row=addEditorRow();if(row){clearRowError();row.cells.values().next().value.input.focus();}});
 $('row-editor-import-button').addEventListener('click',importRows);
 $('row-editor-paste').addEventListener('input',()=>{cancelEditorFileRead();clearRowError();$('row-editor-import-status').textContent='';updatePasteSize();});
 $('row-editor-file').addEventListener('change',cancelEditorFileRead);
 $('row-editor-file-load').addEventListener('click',loadEditorFile);
 $('row-editor-separator').addEventListener('change',cancelEditorFileRead);
 $('row-editor-copy-header').addEventListener('click',()=>{if(rowDraft)copy(editorTemplate(rowDraft.schema,'\t'),$('row-editor-import-status'));});
 $('row-editor-download-template').addEventListener('click',downloadEditorTemplate);
 $('row-editor-apply').addEventListener('click',applyRowEditor);
 $('row-editor-cancel').addEventListener('click',closeRowEditor);
 $('row-editor').addEventListener('cancel',event=>{event.preventDefault();closeRowEditor();});
 $('row-editor').addEventListener('close',()=>{if(rowDraft&&!$('row-editor').open)closeRowEditor();});
 renderPacks();
 const selected=new URLSearchParams(globalThis.location?.search??'').get('tool');
 selectTool(byName.has(selected)?selected:tools[0].name);
})();
