import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {searchSkills,routeTask} from '../scripts/search.mjs';
import {createSite} from '../scripts/build-site.mjs';
import {invoke,toolDefinitions} from '../scripts/mcp-tools.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const {skills}=read('catalog.json'),suite=read('evals/retrieval.json');
const known=new Set(skills.map(s=>s.name));
test('all skills have curated aliases, with no normalized duplicate between skills',()=>{
 const seen=new Map();
 for(const s of skills){assert.ok(Array.isArray(s.aliases)&&s.aliases.length>=3,s.name);
  for(const a of s.aliases){const key=a.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');assert.ok(key.length>=2);assert.ok(!seen.has(key),a);seen.set(key,s.name);}
 }
});
test('exact skill identifiers and exact titles resolve, including Unicode normalization',()=>{
 for(const s of skills){assert.equal(routeTask(skills,s.name).suggestions[0].skill,s.name);assert.equal(routeTask(skills,s.name).state,'suggested');assert.equal(searchSkills(skills,s.name)[0].name,s.name);assert.equal(routeTask(skills,s.title.normalize('NFD')).suggestions[0].skill,s.name);}
});
test('authored routing cases match the expected leading skill',()=>{
 for(const q of suite.queries){assert.ok(known.has(q.expected));const r=routeTask(skills,q.query);assert.equal(r.suggestions[0]?.skill,q.expected,q.query);assert.equal(r.executionPerformed,false);assert.equal(r.externalCallsPerformed,false);}
});
test('multi-intent requests are ambiguous; unrelated requests abstain',()=>{
 for(const q of suite.ambiguous){const r=routeTask(skills,q.query);assert.equal(r.state,'ambiguous',q.query);for(const s of q.expected)assert.ok(r.suggestions.some(x=>x.skill===s),s);}
 const short=routeTask(skills,'복비와 부가세 계산');assert.equal(short.state,'ambiguous');assert.ok(short.suggestions.some(x=>x.skill==='kr-brokerage-fee'));
 for(const q of suite.noMatch){const r=routeTask(skills,q);assert.equal(r.state,'no-match',q);assert.deepEqual(r.suggestions,[]);}
});
test('helper filters, bounded input, and no raw query echo',()=>{
 const r=routeTask(skills,'국세청 상태조회',{helpersOnly:true});assert.ok(r.suggestions.every(s=>s.capability==='local-helper'));
 const secret='PRIVATE-SENTINEL-9382';assert.ok(!JSON.stringify(routeTask(skills,'판매 마진 '+secret)).includes(secret));
 for(const q of ['','***','가'.repeat(501),null])assert.throws(()=>routeTask(skills,q));
 for(const limit of [0,11,1.5])assert.throws(()=>routeTask(skills,'부가세',{limit}));
});
test('CLI, MCP and public directory use identical routing results',()=>{
 const q='원가와 판매 마진을 계산해 줘',expected=routeTask(skills,q);
 const cli=spawnSync(process.execPath,[fileURLToPath(new URL('scripts/ks.mjs',root)),'route',q],{encoding:'utf8',timeout:20000});assert.equal(cli.status,0,cli.stderr);assert.deepEqual(JSON.parse(cli.stdout),expected);
 assert.ok(toolDefinitions.some(t=>t.name==='kr_route_task'));assert.deepEqual(invoke('kr_route_task',{query:q}),expected);
 const context=vm.createContext({});vm.runInContext(createSite().files.get('directory-data.js'),context,{timeout:3000});assert.deepEqual(JSON.parse(JSON.stringify(context.KoreanSkillsDirectory.route(q))),expected);
 assert.deepEqual(JSON.parse(JSON.stringify(context.KoreanSkillsDirectory.search('복비'))),searchSkills(skills,'복비').map(s=>s.name));
});

test('overlapping compounds retain a separate later occurrence of the shorter intent',()=>{
 const one=routeTask(skills,'사업자등록번호 표기');
 assert.deepEqual(one.suggestions.map(x=>x.skill),['kr-business-number-format']);
 const q='사업자등록번호 표기와 사업자등록';
 const both=routeTask(skills,q);
 assert.equal(both.state,'ambiguous');
 assert.deepEqual(new Set(both.suggestions.map(x=>x.skill)),new Set(['kr-business-number-format','kr-business-registration']));
 assert.equal(routeTask(skills,q,{limit:1}).state,'ambiguous');
 assert.deepEqual(invoke('kr_route_task',{query:q}),both);
 const context=vm.createContext({});vm.runInContext(createSite().files.get('directory-data.js'),context,{timeout:3000});
 assert.deepEqual(JSON.parse(JSON.stringify(context.KoreanSkillsDirectory.route(q))),both);
});
test('short Korean aliases require a word or explicit particle/task suffix',()=>{
 for(const q of ['연차별 연구 계획','공문자열 처리'])assert.equal(routeTask(skills,q).state,'no-match',q);
 for(const [q,skill] of [['연차를 확인','kr-annual-leave'],['공문을 작성','kr-official-letter'],['복비계산해줘','kr-brokerage-fee']]){
  const r=routeTask(skills,q);assert.equal(r.state,'suggested');assert.equal(r.suggestions[0].skill,skill);
 }
 assert.deepEqual(routeTask(skills,'연차별 사업계획서').suggestions.map(x=>x.skill),['kr-business-plan']);
});
test('repeated anchors do not inflate scores; normalized matching is deterministic',()=>{
 const a=routeTask(skills,'복비를 확인해줘'),b=routeTask(skills,'복비 복비 복비를 확인해줘');
 assert.deepEqual(a.suggestions,b.suggestions);
 assert.deepEqual(routeTask(skills,'복비를 확인해줘'.normalize('NFD')),a);
 const repeated='복비 '.repeat(124).trim();
 assert.equal(routeTask(skills,repeated).suggestions[0].matched.length,1);
 assert.equal(routeTask(skills,'ㄱㅇㅈㅂ').state,'ambiguous');
 assert.equal(routeTask(skills,'사업자등록번호 표기와 사업자등록',{helpersOnly:true}).suggestions.every(x=>x.capability==='local-helper'),true);
});
