// SPDX-License-Identifier: Apache-2.0
// In-memory editor. Export is explicit; the browser never executes a skill.
(function(){
 'use strict';
 const engine=globalThis.KoreanSkillsWorkflow,graph=globalThis.KoreanSkillsWorkflowGraph,$=id=>document.getElementById(id);
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const option=(value,text)=>{const n=el('option',text);n.value=value;return n;};
 const copy=value=>JSON.parse(JSON.stringify(value));
 const STATES={'schema-match':'입력 형식 일치','schema-mismatch':'입력 오류','missing-input':'입력 필요','schema-unavailable':'수동 검토','binding-pending':'실행 시 연결 검증'};
 const ISSUES={'required-field':'필수값 누락','unknown-fields':'미등록 필드','invalid-type':'자료형 오류','invalid-enum':'허용값 오류','integer-range':'숫자 범위 오류','string-length':'문자 길이 오류','array-length':'배열 길이 오류','invalid-format':'형식 오류','no-matching-variant':'허용 형식 불일치'};
 let pack=null,steps=[],selected=null,counter=0,exported=null,sourceChoices=[];
 const current=()=>steps.find(s=>s.id===selected);
 const contract=target=>engine.contract(target,pack);
 const title=target=>contract(target).title;
 const btn=(label,handler)=>{const b=el('button',label,'secondary');b.type='button';b.addEventListener('click',handler);return b;};
 function error(message){$('wf-error').textContent=message;$('wf-error').hidden=false;}
 function invalidate(){
  exported=null;$('wf-export').value='';$('wf-download').disabled=true;$('wf-copy').disabled=true;
  $('wf-summary').hidden=true;$('wf-summary').replaceChildren();$('wf-waves').replaceChildren();
  $('wf-error').hidden=true;$('wf-copy-status').textContent='';
  $('wf-status').textContent='계획이 변경되었습니다. 다시 검증하세요.';
 }
 function menu(){
  $('wf-pack').replaceChildren(option('','전체 스킬'),...engine.packs().map(p=>option(p.id,p.title)));
  $('wf-pack').value=pack??'';
  const list=engine.plan({},pack).recipes;
  $('wf-recipe').replaceChildren(...list.map(r=>option(r.id,r.title)));
  const groups=new Map();
  for(const t of engine.targets(pack)){
   if(!groups.has(t.category)){const g=el('optgroup');g.label=t.category;groups.set(t.category,g);}
   groups.get(t.category).append(option(t.target,t.title+' · '+t.target));
  }
  $('wf-target').replaceChildren(...groups.values());
  $('wf-example').disabled=pack!==null;
  const scope=pack?' --pack '+pack:'';
  $('wf-cli').textContent='node scripts/ks.mjs review-workflow'+scope+' < plan.json\nnode scripts/ks.mjs run-workflow --expect-sha256 REVIEWED_SHA256'+scope+' < plan.json';
 }
 function replacePlan(request){
  // Require a structurally valid explicit graph before replacing any editor state.
  if(!Array.isArray(request.steps)||Object.keys(request).length!==1)throw new Error('Explicit steps required');
  engine.plan(request,pack);
  steps=request.steps.map(s=>({id:s.id,target:s.target,dependsOn:[...(s.dependsOn??[])],
   bindings:copy(s.bindings??[]),inputText:Object.hasOwn(s,'input')?JSON.stringify(s.input,null,2):''}));
  selected=steps[0]?.id??null;counter=0;invalidate();render();
 }
 function request(){
  return {steps:steps.map(s=>({id:s.id,target:s.target,...(s.dependsOn.length?{dependsOn:[...s.dependsOn]}:{}),
   ...(s.inputText.trim()?{input:engine.parse(s.inputText)}:{}),...(s.bindings.length?{bindings:copy(s.bindings)}:{})}))};
 }
 function renderSteps(){
  $('wf-count').textContent=steps.length+' / 20';$('wf-add').disabled=steps.length>=20;
  $('wf-empty').hidden=steps.length!==0;
  $('wf-steps').replaceChildren(...steps.map((s,i)=>{
   const b=el('button',undefined,'workflow-step');b.type='button';b.dataset.step=s.id;
   b.setAttribute('aria-pressed',String(s.id===selected));
   b.append(el('small','STEP '+String(i+1).padStart(2,'0')+' · '+s.id),el('strong',title(s.target)),
    el('small',s.dependsOn.length?'선행 '+s.dependsOn.join(', '):'독립 단계'));
   if(s.bindings.length)b.append(el('small','결과 연결 '+s.bindings.length+'개'));
   b.addEventListener('click',()=>{selected=s.id;render();});return b;
  }));
 }
 function renderGraph(){
  const host=$('wf-map'),scroll=$('wf-map-scroll'),left=scroll.scrollLeft,top=scroll.scrollTop;
  host.replaceChildren();scroll.hidden=steps.length===0;$('wf-map-empty').hidden=steps.length!==0;
  if(!steps.length)return;
  // Graph structure remains available while a user is editing invalid JSON.
  // Never feed draft inputs into the layout or imply they have been checked.
  const shape=engine.plan({steps:steps.map(s=>({id:s.id,target:s.target,dependsOn:[...s.dependsOn]}))},pack);
  const model=graph.layout(shape.steps,Object.fromEntries(steps.map(s=>[s.id,s.bindings])));
  const make=(tag,attrs={},value)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
   for(const [key,v] of Object.entries(attrs))n.setAttribute(key,String(v));
   if(value!==undefined)n.textContent=value;return n;};
  const shorten=(value,max)=>{const chars=Array.from(value);return chars.length>max?chars.slice(0,max-1).join('')+'…':value;};
  const svg=make('svg',{width:model.width,height:model.height,viewBox:'0 0 '+model.width+' '+model.height,role:'group','aria-label':'업무 검토 순서와 연결 관계'});
  for(const w of model.waves)svg.append(make('text',{x:w.x,y:24,class:'map-wave'},'WAVE '+String(w.number).padStart(2,'0')));
  for(const edge of model.edges){
   const cls=edge.bindingCount?' binding':'',line=make('path',{d:edge.path,class:'map-edge'+cls,'data-from':edge.from,'data-to':edge.to});
   line.append(make('title',{},edge.from+' → '+edge.to+(edge.bindingCount?' · 데이터 연결 '+edge.bindingCount+'개':' · 선행 관계')));
   svg.append(line,make('path',{d:edge.arrow,class:'map-arrow'+cls,'aria-hidden':'true'}));
  }
  for(const node of model.nodes){
   const g=make('g',{class:'map-node',tabindex:0,role:'button','aria-pressed':node.id===selected,
    'aria-label':node.title+' · '+node.id,'data-graph-step':node.id});
   g.append(make('title',{},node.title+' · '+node.id),
    make('rect',{x:node.x,y:node.y,width:node.width,height:node.height,rx:9}),
    make('text',{x:node.x+11,y:node.y+19,class:'node-label'},shorten(node.id,24)),
    make('text',{x:node.x+11,y:node.y+42,class:'node-title'},shorten(node.title,13)));
   const activate=()=>{selected=node.id;render();[...host.querySelectorAll('[data-graph-step]')].find(n=>n.dataset.graphStep===selected)?.focus({preventScroll:true});};
   g.addEventListener('click',activate);
   g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate();}});
   svg.append(g);
  }
  host.append(svg);scroll.scrollLeft=left;scroll.scrollTop=top;
 }
 function renderBindingOptions(){
  const s=current();sourceChoices=[];$('wf-from').replaceChildren();$('wf-to').replaceChildren();
  if(!s)return;
  const targetPorts=contract(s.target).bindingPorts?.inputs??{};
  const used=new Set(s.bindings.map(b=>b.toField));
  for(const d of s.dependsOn){
   const source=steps.find(row=>row.id===d);
   for(const [key,unit] of Object.entries(contract(source.target).bindingPorts?.outputs??{})){
    if(Object.entries(targetPorts).some(([k,u])=>u===unit&&!used.has(k)))sourceChoices.push({fromStep:d,fromField:key,unit});
   }
  }
  $('wf-from').replaceChildren(...sourceChoices.map((b,i)=>option(String(i),b.fromStep+' · '+b.fromField+' ('+b.unit+')')));
  if(!sourceChoices.length)$('wf-from').append(option('','연결 가능한 선행 결과 없음'));
  renderToOptions();
 }
 function renderToOptions(){
  const s=current(),b=$('wf-from').value===''?null:sourceChoices[Number($('wf-from').value)];
  const ports=s?contract(s.target).bindingPorts?.inputs??{}:{};
  const used=new Set(s?.bindings.map(row=>row.toField)??[]);
  const choices=b?Object.entries(ports).filter(([k,u])=>u===b.unit&&!used.has(k)):[];
  $('wf-to').replaceChildren(...choices.map(([k,u])=>option(k,k+' ('+u+')')));
  if(!choices.length)$('wf-to').append(option('','일치하는 입력 포트 없음'));
  $('wf-bind').disabled=!choices.length||s.bindings.length>=16||steps.reduce((sum,x)=>sum+x.bindings.length,0)>=64;
 }
 function renderInspector(){
  const s=current();$('wf-inspector').hidden=!s;$('wf-no-selection').hidden=!!s;
  $('wf-inspector-title').textContent=s?title(s.target):'단계 설정';
  if(!s)return;
  const c=contract(s.target);
  $('wf-contract').textContent=s.target+' · '+(c.mcpTool?'로컬 실행 가능':'수동 업무');
  $('wf-guide').href=s.target.startsWith('kr-')?'skills/'+s.target+'/index.html':'https://github.com/uulab-official/korean-skills/blob/main/docs/workflows.md';
  $('wf-required').textContent=c.schemaAvailable?'필수 입력: '+c.inputSchema.required.join(', '):'공유 입력 스키마 없음 · 수동 검토 필요';
  $('wf-input').value=s.inputText;$('wf-input').disabled=!c.schemaAvailable;
  $('wf-fill-example').disabled=!c.schemaAvailable;
  $('wf-clear-input').disabled=!c.schemaAvailable;
  $('wf-deps').replaceChildren(...steps.filter(row=>row.id!==s.id).map(row=>{
   const label=el('label'),check=el('input');check.type='checkbox';check.value=row.id;check.checked=s.dependsOn.includes(row.id);
   // Preserve direct bindings and prevent cycles before the graph is changed.
   const cycle=!check.checked&&!graph.canAddDependency(steps,s.id,row.id);
   check.disabled=cycle||s.bindings.some(b=>b.fromStep===row.id);
   check.addEventListener('change',()=>{
    if(check.checked&&!graph.canAddDependency(steps,s.id,row.id)){check.checked=false;error('순환 선행 관계는 추가할 수 없습니다.');return;}
    s.dependsOn=check.checked?[...s.dependsOn,row.id]:s.dependsOn.filter(d=>d!==row.id);invalidate();render();
   });
   label.append(check,el('span',row.id+' · '+title(row.target)+(cycle?' · 순환 관계 제한':'')));return label;
  }));
  if(steps.length===1)$('wf-deps').append(el('p','다른 단계를 추가하면 연결할 수 있습니다.','muted'));
  $('wf-bindings').replaceChildren(...s.bindings.map((b,i)=>{
   const row=el('div',undefined,'workflow-binding');row.append(el('span',b.fromStep+'.'+b.fromField+' → '+b.toField),btn('연결 해제',()=>{s.bindings.splice(i,1);invalidate();render();}));return row;
  }));
  const index=steps.indexOf(s);$('wf-up').disabled=index===0;$('wf-down').disabled=index===steps.length-1;
  renderBindingOptions();
 }
 function render(){renderSteps();renderInspector();renderGraph();}
 function moveSelected(delta){
  const i=steps.findIndex(s=>s.id===selected),j=i+delta;
  if(i<0||j<0||j>=steps.length)return;
  [steps[i],steps[j]]=[steps[j],steps[i]];invalidate();render();
 }
 $('wf-up').addEventListener('click',()=>moveSelected(-1));
 $('wf-down').addEventListener('click',()=>moveSelected(1));
 function validate(){
  invalidate();
  let q,p;
  try{q=request();p=engine.plan(q,pack);}catch{error('계획을 검증할 수 없습니다. JSON 형식, 단계 수, 순환 의존성 또는 연결 규칙을 확인하세요.');return;}
  if(!p.steps){error('업무 단계를 추가하세요.');return;}
  const rows=[['단계',p.summary.stepCount],['검토 순서 깊이',p.waveCount],['입력 검토 필요',p.summary.missingInput+p.summary.schemaMismatch],['연결 대기',p.summary.bindingPending??0],['수동 검토',p.summary.manualReview],['입력 형식 일치',p.summary.schemaMatched]];
  $('wf-summary').replaceChildren(...rows.map(([label,n])=>{const c=el('div');c.append(el('strong',String(n)),el('span',label));return c;}));$('wf-summary').hidden=false;
  for(let wave=1;wave<=p.waveCount;wave++){
   const column=el('section',undefined,'workflow-wave');column.append(el('h3','WAVE '+wave));
   for(const s of p.steps.filter(row=>row.wave===wave)){
    const node=el('article',undefined,'workflow-node');node.dataset.step=s.id;
    node.append(el('strong',s.title),el('p',s.id+' · '+(STATES[s.inputState]??s.inputState)));
    if(s.dependsOn.length)node.append(el('p','선행: '+s.dependsOn.join(', ')+' (실행 미확인)'));
    for(const b of s.bindings??[])node.append(el('p',b.fromStep+'.'+b.fromField+' → '+b.toField+' ('+b.unit+')'));
    for(const i of s.validation?.issues??[])node.append(el('p',(ISSUES[i.code]??'입력 검토')+' · '+(i.path.join('.')||'입력 객체')));
    if(s.validation?.issuesTruncated)node.append(el('p','상세 오류가 제한되었습니다.'));
    column.append(node);
   }
   $('wf-waves').append(column);
  }
  $('wf-status').textContent=p.state==='prepared-for-review'?'형식 및 연결 규칙 검토 완료. 실제 실행 전 CLI에서 다시 확인하세요.':p.state==='input-review-required'?'입력 검토가 필요합니다. 수정 또는 초안 내보내기가 가능합니다.':'수동 업무 검토가 필요합니다. 초안으로 내보낼 수 있습니다.';
  exported=JSON.stringify(q,null,2)+'\n';$('wf-export').value=exported;
  $('wf-download').disabled=false;$('wf-copy').disabled=false;
 }
 $('wf-apply-pack').addEventListener('click',()=>{pack=$('wf-pack').value||null;steps=[];selected=null;counter=0;invalidate();menu();render();});
 $('wf-load-recipe').addEventListener('click',()=>{const r=engine.plan({},pack).recipes.find(x=>x.id===$('wf-recipe').value);if(r)replacePlan({steps:r.steps});});
 $('wf-example').addEventListener('click',()=>{try{replacePlan(engine.boundExample());}catch{error('현재 업무 범위에서 예제를 사용할 수 없습니다.');}});
 $('wf-clear').addEventListener('click',()=>{steps=[];selected=null;counter=0;invalidate();render();});
 $('wf-add').addEventListener('click',()=>{
  if(steps.length>=20)return;
  let id;do{id='step-'+(++counter);}while(steps.some(s=>s.id===id));
  steps.push({id,target:$('wf-target').value,dependsOn:[],bindings:[],inputText:''});
  selected=id;invalidate();render();
 });
 $('wf-input').addEventListener('input',()=>{const s=current();if(s){s.inputText=$('wf-input').value;invalidate();}});
 $('wf-fill-example').addEventListener('click',()=>{const s=current();if(!s)return;const example=engine.example(s.target,pack);if(example){for(const b of s.bindings)delete example[b.toField];s.inputText=JSON.stringify(example,null,2);invalidate();render();}});
 $('wf-clear-input').addEventListener('click',()=>{const s=current();if(s){s.inputText='';invalidate();render();}});
 $('wf-from').addEventListener('change',renderToOptions);
 $('wf-bind').addEventListener('click',()=>{
  const s=current(),b=sourceChoices[Number($('wf-from').value)],toField=$('wf-to').value;
  if(!s||!b||!toField||$('wf-bind').disabled)return;
  try{
   const input=s.inputText.trim()?engine.parse(s.inputText):{};
   if(Object.hasOwn(input,toField)){error('대상 입력에 이미 값이 있습니다. 해당 값을 먼저 제거하세요.');return;}
   s.bindings.push({fromStep:b.fromStep,fromField:b.fromField,toField});invalidate();render();
  }catch{error('입력 JSON을 먼저 확인하세요.');}
 });
 $('wf-delete').addEventListener('click',()=>{
  const id=selected;steps=steps.filter(s=>s.id!==id);
  for(const s of steps){s.dependsOn=s.dependsOn.filter(d=>d!==id);s.bindings=s.bindings.filter(b=>b.fromStep!==id);}
  selected=steps[0]?.id??null;invalidate();render();
 });
 $('wf-validate').addEventListener('click',validate);
 $('wf-import-apply').addEventListener('click',()=>{try{replacePlan(engine.parse($('wf-import').value));$('wf-import').value='';}catch{error('기존 계획을 유지했습니다. 명시적 steps JSON과 업무 범위를 확인하세요.');}});
 $('wf-copy').addEventListener('click',async()=>{if(exported===null)return;const value=exported;try{await navigator.clipboard.writeText(value);if(exported===value)$('wf-copy-status').textContent='JSON을 복사했습니다.';}catch{if(exported===value){$('wf-export').focus();$('wf-export').select();$('wf-copy-status').textContent='선택된 JSON을 직접 복사하세요.';}}});
 $('wf-download').addEventListener('click',()=>{if(exported===null)return;const url=URL.createObjectURL(new Blob([exported],{type:'application/json'}));const a=el('a');a.href=url;a.download='plan.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 menu();render();
})();
