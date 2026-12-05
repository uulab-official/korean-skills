// SPDX-License-Identifier: Apache-2.0
// Deterministic Korean retrieval and conservative intent suggestions.
function normalize(s){
 const CHO=Array.from('ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ');
 return Array.from(String(s).normalize('NFKC').toLowerCase()).map(c=>{const n=c.codePointAt(0);return n>=0x1100&&n<=0x1112?CHO[n-0x1100]:c;}).join('').replace(/[^\p{L}\p{N}]/gu,'');
}
function initials(s){
 const CHO=Array.from('ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ');
 return Array.from(normalize(s)).map(c=>{const n=c.codePointAt(0);return n>=0xac00&&n<=0xd7a3?CHO[Math.floor((n-0xac00)/588)]:c;}).join('');
}
function initialQuery(q){return [...q].every(c=>'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'.includes(c));}
function includes(field,q){return initialQuery(q)?initials(field).includes(q):normalize(field).includes(q);}
export function searchSkills(skills,query,{helpersOnly=false}={}){
 if(typeof query!=='string'||query.length>300)throw new Error('Invalid search query');
 const full=normalize(query);if(!full)throw new Error('Empty search');
 const terms=query.trim().split(/\s+/u).map(normalize).filter(Boolean);
 return skills.filter(s=>!helpersOnly||s.status==='helper-preview').map(s=>{
  const aliases=s.aliases??[],fields=[s.name,s.title,s.description,s.categoryTitle,s.category,...aliases];
  const phrase=fields.some(f=>includes(f,full)),all=terms.every(t=>fields.some(f=>includes(f,t)));
  if(!phrase&&!all)return null;
  const n=normalize(s.name),title=normalize(s.title);
  let score=(n===full?250:0)+(title===full?180:0)+(aliases.some(a=>normalize(a)===full)?150:0)+(includes(s.title,full)?65:0)+(aliases.some(a=>includes(a,full))?55:0)+(includes(s.name,full)?45:0)+(includes(s.description,full)?25:0);
  if(phrase)score+=15;
  for(const t of terms){if(includes(s.title,t))score+=8;if(aliases.some(a=>includes(a,t)))score+=6;if(includes(s.name,t))score+=5;if(includes(s.description,t))score+=3;}
  return {s,score};
 }).filter(Boolean).sort((a,b)=>b.score-a.score||(a.s.name<b.s.name?-1:a.s.name>b.s.name?1:0)).map(r=>r.s);
}
export function routeTask(skills,query,{helpersOnly=false,limit=5}={}){
 if(typeof query!=='string'||query.length>500||!Number.isSafeInteger(limit)||limit<1||limit>10)throw new Error('Invalid routing input');
 const full=normalize(query);if(!full)throw new Error('Empty routing input');
 const filtered=skills.filter(s=>!helpersOnly||s.status==='helper-preview');
 const candidates=[];
 for(const s of filtered){
  const terms=[{phrase:s.name,kind:'skill-name'},{phrase:s.title,kind:'title'},...(s.aliases??[]).map(phrase=>({phrase,kind:'alias'}))];
  const unique=new Map();
  for(const t of terms){const n=normalize(t.phrase);if(n.length>=2&&!unique.has(n))unique.set(n,{...t,n});}
  const matches=[];
  for(const t of unique.values()){
   if(full===t.n){matches.push({...t,at:0,end:full.length,points:t.kind==='skill-name'?500:t.kind==='title'?440:420,exact:true});continue;}
   // Do not guess a long-form intent from a lone generic word in a description.
   // Match explicit, curated intent anchors only. Initials are lookup-only.
   if(initialQuery(full)){if(full.length>=3&&initials(t.phrase).includes(full))matches.push({...t,at:0,end:full.length,points:45+Math.min(full.length,10),exact:false});continue;}
   if(t.n.length<3&&!query.normalize('NFKC').split(/[^\p{L}\p{N}]+/u).some(word=>normalize(word).startsWith(t.n)))continue;
   let at=full.indexOf(t.n);
   if(at>=0)matches.push({...t,at,end:at+t.n.length,points:45+Math.min(t.n.length,30)*6+(t.kind==='title'?8:0),exact:false});
  }
  if(!matches.length)continue;
  matches.sort((a,b)=>b.points-a.points||b.n.length-a.n.length||a.at-b.at||(a.phrase<b.phrase?-1:a.phrase>b.phrase?1:0));
  const best=matches[0],independent=[best];
  for(const m of matches.slice(1))if(independent.every(x=>m.end<=x.at||m.at>=x.end))independent.push(m);
  const score=best.points+Math.min(30,(independent.length-1)*10);
  candidates.push({skill:s.name,title:s.title,category:s.category,capability:s.status==='helper-preview'?'local-helper':s.adapter?'official-api':s.name==='kr-hwpx-document'?'document-adapter':'workflow',score,exact:best.exact,best,matched:independent.slice(0,3).map(x=>({phrase:x.phrase,kind:x.kind}))});
 }
 candidates.sort((a,b)=>b.score-a.score||(a.skill<b.skill?-1:a.skill>b.skill?1:0));
 // Discard shorter overlapping anchors only when a stronger, non-identical
 // match contains them. E.g. 사업자등록번호 표기 vs 사업자등록.
 const ranked=candidates.filter((c,i)=>!candidates.slice(0,i).some(other=>!c.exact&&other.best.at<=c.best.at&&other.best.end>=c.best.end&&other.best.n.length>c.best.n.length&&other.best.points>=c.best.points+12));
 const top=ranked[0];
 const ambiguous=!!top&&!top.exact&&ranked.slice(1).some(c=>c.score>=top.score-24||(c.best.points>=63&&(c.best.end<=top.best.at||c.best.at>=top.best.end)));
 // Initial-only input is useful for discovery, not intent resolution.
 const state=!top?'no-match':ambiguous||initialQuery(full)?'ambiguous':'suggested';
 return {schemaVersion:1,state,suggestions:ranked.slice(0,limit).map(({best,exact,...c})=>c),selectionRequiresReview:true,executionPerformed:false,externalCallsPerformed:false,method:'curated-phrase-routing',limitation:'Suggestions are lexical matches, not an AI interpretation or proof of applicability. Confirm the task and required inputs before using a skill.'};
}
