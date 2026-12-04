// SPDX-License-Identifier: Apache-2.0
// Deterministic Korean catalog retrieval; no embeddings or network.
const CHO=Array.from('ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ');
function normalize(s){
 return Array.from(String(s).normalize('NFKC').toLowerCase()).map(c=>{
  const n=c.codePointAt(0);return n>=0x1100&&n<=0x1112?CHO[n-0x1100]:c;
 }).join('').replace(/[^\p{L}\p{N}]/gu,'');
}
function initials(s){return Array.from(normalize(s)).map(c=>{const n=c.codePointAt(0);return n>=0xac00&&n<=0xd7a3?CHO[Math.floor((n-0xac00)/588)]:c;}).join('');}
function initialQuery(q){return [...q].every(c=>CHO.includes(c));}
function includes(field,q){return initialQuery(q)?initials(field).includes(q):normalize(field).includes(q);}
export function searchSkills(skills,query,{helpersOnly=false}={}){
 if(typeof query!=='string'||query.length>300)throw new Error('Invalid search query');
 const full=normalize(query);if(!full)throw new Error('Empty search');
 const terms=query.trim().split(/\s+/u).map(normalize).filter(Boolean);
 return skills.filter(s=>!helpersOnly||s.status==='helper-preview').map(s=>{
  const fields=[s.name,s.title,s.description,s.categoryTitle,s.category];
  const phrase=fields.some(f=>includes(f,full));
  const all=terms.every(t=>fields.some(f=>includes(f,t)));
  if(!phrase&&!all)return null;
  const n=normalize(s.name),title=normalize(s.title);
  let score=(n===full?150:0)+(title===full?130:0)+(includes(s.title,full)?65:0)+(includes(s.name,full)?45:0)+(includes(s.description,full)?25:0);
  if(phrase)score+=15;
  for(const t of terms){if(includes(s.title,t))score+=8;if(includes(s.name,t))score+=5;if(includes(s.description,t))score+=3;}
  return {s,score};
 }).filter(Boolean).sort((a,b)=>b.score-a.score||(a.s.name<b.s.name?-1:a.s.name>b.s.name?1:0)).map(r=>r.s);
}
