// SPDX-License-Identifier: Apache-2.0
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const grid=$('directory-grid'),feedback=$('directory-feedback');
 if(grid&&globalThis.KoreanSkillsDirectory){
  const cards=[...grid.querySelectorAll('.skill-card')],byName=new Map(cards.map(c=>[c.dataset.name,c]));
  const q=$('directory-search'),category=$('directory-category'),capability=$('directory-capability');
  function filter(){
   let names=[];
   try{names=q.value.trim()?globalThis.KoreanSkillsDirectory.search(q.value):cards.map(c=>c.dataset.name);}catch{names=[];}
   const matches=new Set(names);let count=0;
   for(const c of cards){const show=matches.has(c.dataset.name)&&(!category.value||c.dataset.category===category.value)&&(!capability.value||c.dataset.capability===capability.value);c.hidden=!show;if(show)count++;}
   // Match the CLI ranking; non-matches remain hidden.
   for(const name of names){const card=byName.get(name);if(card)grid.append(card);}
   for(const card of cards)if(card.hidden)grid.append(card);
   $('directory-count').textContent=count+'개 스킬';$('directory-empty').hidden=count!==0;
  }
  q.addEventListener('input',filter);category.addEventListener('change',filter);capability.addEventListener('change',filter);
  $('directory-reset').addEventListener('click',()=>{q.value='';category.value='';capability.value='';filter();q.focus();});
 }
 const routeForm=$('route-form');
 if(routeForm&&globalThis.KoreanSkillsDirectory){
  const query=$('route-query'),status=$('route-status'),result=$('route-results');
  function clear(){result.replaceChildren();status.textContent='';}
  query.addEventListener('input',clear);
  routeForm.addEventListener('submit',event=>{
   event.preventDefault();clear();
   let response;
   try{response=globalThis.KoreanSkillsDirectory.route(query.value);}catch{status.textContent='업무 요청을 500자 이내로 입력해 주세요.';return;}
   status.textContent=response.state==='no-match'?'일치하는 업무 단서를 찾지 못했습니다. 구체적인 업무명으로 다시 입력해 주세요.':response.state==='ambiguous'?'여러 업무 후보가 있습니다. 필요한 범위를 선택해 확인하세요.':'관련 스킬 후보입니다. 적용 범위와 필요한 입력을 확인하세요.';
   for(const item of response.suggestions){
    const card=document.createElement('article');card.className='route-result';card.dataset.skill=item.skill;
    const link=document.createElement('a');link.href='skills/'+item.skill+'/index.html';link.textContent=item.title+' ↗';
    const meta=document.createElement('p');meta.className='muted';meta.textContent=({'local-helper':'로컬 실행 도구','official-api':'공식 API · 별도 승인','document-adapter':'문서 도구','workflow':'업무 가이드'})[item.capability];
    const reason=document.createElement('p');reason.textContent='일치한 단서: '+item.matched.map(m=>m.phrase).join(' · ');
    card.append(link,meta,reason);result.append(card);
   }
  });
 }
 for(const button of document.querySelectorAll('button[data-copy]')){
  button.addEventListener('click',async()=>{
   const target=button.closest('.skill-card')?.querySelector('.copy-status')??feedback??button.closest('section')?.querySelector('.copy-status')??document.querySelector('.copy-status');
   if(!target)return;
   try{if(!navigator.clipboard)throw new Error();await navigator.clipboard.writeText(button.dataset.copy);target.textContent='설치 명령을 복사했습니다.';}
   catch{target.textContent='복사할 명령: '+button.dataset.copy;}
  });
 }
})();
