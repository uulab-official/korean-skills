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
// Short aliases (e.g. 연차, 공문, 복비) must be a complete word or
// have an explicit Korean particle/task suffix. A mere prefix of another
// word is not sufficient evidence of intent (연차별, 공문자열, etc.).
function shortAnchorTail(tail){
 return !tail||/^(?:은|는|이|가|을|를|에|에서|에게|의|와|과|도|만|로|으로|부터|까지|랑|하고|이나|나|인지|인가|인데|이에요|예요|이며|이라면|라면|이라서|라서)$/u.test(tail)||/^(?:계산|조회|확인|작성|검토|준비|신고|정리|비교|예상|문의|양식|서식|잔액|일수|얼마)/u.test(tail);
}
function wordStarts(query){
 const starts=new Map();let offset=0;
 for(const raw of query.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u)){
  const word=normalize(raw);if(!word)continue;
  starts.set(offset,word);offset+=word.length;
 }
 return starts;
}
const matchOrder=(a,b)=>b.points-a.points||b.n.length-a.n.length||a.at-b.at||(a.phrase<b.phrase?-1:a.phrase>b.phrase?1:0);
function disjoint(a,b){return a.end<=b.at||a.at>=b.end;}
export function routeTask(skills,query,{helpersOnly=false,limit=5}={}){
 if(typeof query!=='string'||query.length>500||!Number.isSafeInteger(limit)||limit<1||limit>10)throw new Error('Invalid routing input');
 const full=normalize(query);if(!full)throw new Error('Empty routing input');
 const initialOnly=initialQuery(full),starts=wordStarts(query);
 const filtered=skills.filter(s=>!helpersOnly||s.status==='helper-preview');
 const raw=[];
 for(const s of filtered){
  const terms=[{phrase:s.name,kind:'skill-name'},{phrase:s.title,kind:'title'},...(s.aliases??[]).map(phrase=>({phrase,kind:'alias'}))];
  const unique=new Map();
  for(const t of terms){const n=normalize(t.phrase);if(n.length>=2&&!unique.has(n))unique.set(n,{...t,n});}
  const matches=[];
  for(const t of unique.values()){
   if(full===t.n){matches.push({...t,at:0,end:full.length,points:t.kind==='skill-name'?500:t.kind==='title'?440:420,exact:true});continue;}
   // Initial consonants remain lookup-only, not inferred intent.
   if(initialOnly){if(full.length>=3&&initials(t.phrase).includes(full))matches.push({...t,at:0,end:full.length,points:45+Math.min(full.length,10),exact:false});continue;}
   // Collect all occurrences, not just the first. A shorter term embedded
   // in one compound can still occur independently later in the request.
   for(let at=full.indexOf(t.n);at>=0;at=full.indexOf(t.n,at+1)){
    if(t.n.length<3){
     const word=starts.get(at);
     if(!word?.startsWith(t.n)||!shortAnchorTail(word.slice(t.n.length)))continue;
    }
    matches.push({...t,at,end:at+t.n.length,points:45+Math.min(t.n.length,30)*6+(t.kind==='title'?8:0),exact:false});
   }
  }
  if(matches.length)raw.push({s,matches});
 }
 const anchors=raw.flatMap(({s,matches})=>matches.map(m=>({skill:s.name,...m})));
 const candidates=[];
 for(const {s,matches} of raw){
  // Remove only the covered occurrence, never the entire candidate. A
  // stronger, strictly longer anchor must enclose it and beat its points.
  const remaining=matches.filter(m=>m.exact||!anchors.some(other=>other.skill!==s.name&&other.at<=m.at&&other.end>=m.end&&other.n.length>m.n.length&&other.points>=m.points+12));
  if(!remaining.length)continue;
  remaining.sort(matchOrder);
  const best=remaining[0],independent=[best],used=new Set([best.n]);
  // Repeating the same phrase cannot inflate confidence or fill the
  // public reason list. A different non-overlapping phrase may add weight.
  for(const m of remaining.slice(1))if(!used.has(m.n)&&independent.every(x=>disjoint(x,m))){independent.push(m);used.add(m.n);}
  const score=best.points+Math.min(30,(independent.length-1)*10);
  candidates.push({skill:s.name,title:s.title,category:s.category,capability:s.status==='helper-preview'?'local-helper':s.adapter?'official-api':s.name==='kr-hwpx-document'?'document-adapter':'workflow',score,exact:best.exact,best,matched:independent.slice(0,3).map(x=>({phrase:x.phrase,kind:x.kind}))});
 }
 candidates.sort((a,b)=>b.score-a.score||(a.skill<b.skill?-1:a.skill>b.skill?1:0));
 const top=candidates[0];
 const ambiguous=!!top&&!top.exact&&candidates.slice(1).some(c=>c.score>=top.score-24||(c.best.points>=57&&disjoint(c.best,top.best)));
 const state=!top?'no-match':ambiguous||initialOnly?'ambiguous':'suggested';
 return {schemaVersion:1,state,suggestions:candidates.slice(0,limit).map(({best,exact,...c})=>c),selectionRequiresReview:true,executionPerformed:false,externalCallsPerformed:false,method:'curated-phrase-routing',limitation:'Suggestions are lexical matches, not an AI interpretation or proof of applicability. Confirm the task and required inputs before using a skill.'};
}
