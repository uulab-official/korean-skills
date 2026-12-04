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
 for(const button of document.querySelectorAll('button[data-copy]')){
  button.addEventListener('click',async()=>{
   const target=button.closest('.skill-card')?.querySelector('.copy-status')??feedback??button.closest('section')?.querySelector('.copy-status')??document.querySelector('.copy-status');
   if(!target)return;
   try{if(!navigator.clipboard)throw new Error();await navigator.clipboard.writeText(button.dataset.copy);target.textContent='설치 명령을 복사했습니다.';}
   catch{target.textContent='복사할 명령: '+button.dataset.copy;}
  });
 }
})();
