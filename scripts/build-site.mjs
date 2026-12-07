// SPDX-License-Identifier: Apache-2.0
// Static, dependency-free public directory. All skill text is escaped, never executed.
import {readFileSync,writeFileSync,mkdirSync,lstatSync,realpathSync,rmSync} from 'node:fs';
import {resolve,dirname,basename,join,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {browserConfigs} from './generate-web-tools.mjs';
import {buildWorkflowWeb} from './build-workflow-web.mjs';
import {buildTaxCsvWeb} from './build-tax-csv-web.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const repo='https://github.com/uulab-official/korean-skills';
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const fail=m=>{throw new Error(m);};
const MAX_TEXT=2*1024*1024;
function read(path){const full=join(root,path),st=lstatSync(full);if(!st.isFile()||st.isSymbolicLink()||st.size>MAX_TEXT)fail('Unsafe or oversized source file');return readFileSync(full,'utf8').replace(/\r\n/g,'\n');}
const load=p=>JSON.parse(read(p));
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
export function normalizeBase(value){
 if(value===undefined||value==='')return null;
 if(typeof value!=='string'||value.length>300||/[\s\\]/u.test(value))fail('Invalid site base URL');
 let u;try{u=new URL(value);}catch{fail('Invalid site base URL');}
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.port||u.pathname.split('/').filter(Boolean).some(p=>!slug.test(p)))fail('Use an approved public HTTPS base URL, optionally with a simple path prefix');
 return u.href.replace(/\/+$/,'')+'/';
}
function safeLink(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
function inline(s){return String(s).split(/(\x60[^\x60]+\x60)/g).map(v=>v.startsWith('\x60')&&v.endsWith('\x60')?'<code>'+esc(v.slice(1,-1))+'</code>':esc(v)).join('');}
export function renderGuide(raw){
 const normalized=String(raw).replace(/\r\n/g,'\n');
 const header=/^---\n[\s\S]*?\n---\n/.exec(normalized);
 if(!header)fail('Missing SKILL frontmatter');
 const lines=normalized.slice(header[0].length).split('\n');
 const result=[];let paragraph=[],items=[],kind=null,code=null;
 function flush(){
  if(paragraph.length){result.push('<p>'+inline(paragraph.join(' '))+'</p>');paragraph=[];}
  if(items.length){result.push('<'+kind+'>'+items.map(v=>'<li>'+inline(v)+'</li>').join('')+'</'+kind+'>');items=[];kind=null;}
 }
 for(const line of lines){
  if(code!==null){
   if(/^\s*\x60{3,}\s*$/.test(line)){result.push('<pre><code>'+esc(code.join('\n'))+'</code></pre>');code=null;}else code.push(line);
   continue;
  }
  if(/^\s*\x60{3,}/.test(line)){flush();code=[];continue;}
  const heading=/^(#{1,6})\s+(.+)$/.exec(line);
  if(heading){flush();if(heading[1].length!==1){const level=Math.min(heading[1].length+1,6);result.push('<h'+level+'>'+inline(heading[2])+'</h'+level+'>');}continue;}
  if(!line.trim()){flush();continue;}
  const bullet=/^\s*([-*]|\d+\.)\s+(.+)$/.exec(line);
  if(bullet){if(paragraph.length)flush();const next=/^\d/.test(bullet[1])?'ol':'ul';if(kind&&kind!==next)flush();kind=next;items.push(bullet[2]);continue;}
  if(items.length)flush();
  paragraph.push(line.trim());
 }
 if(code!==null)fail('Unclosed guide code block');
 flush();
 return result.join('\n');
}
function capability(s){
 if(s.status==='helper-preview')return {id:'local',label:'로컬 실행'};
 if(s.adapter)return {id:'api',label:'공식 API · 별도 승인'};
 if(s.name==='kr-hwpx-document')return {id:'document',label:'Python 문서 도구'};
 return {id:'workflow',label:'업무 가이드'};
}
const skillPath=name=>'skills/'+name+'/index.html';
const packPath=id=>'packs/'+id+'/index.html';
const categoryPath=id=>'categories/'+id+'/index.html';
export const publicPath=p=>p==='index.html'?'':p.endsWith('/index.html')?p.slice(0,-10):p.endsWith('.html')?p.slice(0,-5):p;
const install=s=>'npx skills add uulab-official/korean-skills --skill '+s.name;
const packCommand=p=>'python scripts/install.py plan --dest /path/to/skills --pack '+p.id;
const csp="default-src 'none'; script-src 'self' file:; style-src 'self' file:; img-src 'self' file:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
function metadata(title,description,base,path){
 const url=base&&path!=='404.html'?new URL(publicPath(path),base).href:null;
 return '<meta name="description" content="'+esc(description)+'"><meta name="robots" content="'+(path==='404.html'?'noindex,follow':base?'index,follow':'noindex,follow')+'"><meta property="og:type" content="website"><meta property="og:locale" content="ko_KR"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(description)+'">'+(url?'<link rel="canonical" href="'+esc(url)+'"><meta property="og:url" content="'+esc(url)+'">':'');
}
function frame({title,description,path,base,version,body,scripts=[]}){
 const up=path==='404.html'&&base?esc(base):'../'.repeat(path.split('/').length-1);
 return '<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="'+esc(csp)+'"><title>'+esc(title)+'</title>'+metadata(title,description,base,path)+'<link rel="stylesheet" href="'+(path==='404.html'&&base?esc(new URL('directory.css',base).href):up+'directory.css')+'">'+scripts.map(s=>'<script defer src="'+up+s+'"></script>').join('')+'</head><body><a class="skip" href="#main">본문으로 이동</a><header class="header"><div class="wrap nav"><a class="brand" href="'+up+'index.html">Korean Skills <span>by UULAB</span></a><nav aria-label="주 메뉴"><a href="'+up+'index.html#catalog">스킬</a><a href="'+up+'index.html#packs">업무 팩</a><a href="'+up+'tools.html">계산기</a><a href="'+up+'workflow.html">업무 플래너</a><a href="'+repo+'">GitHub ↗</a></nav></div></header><main id="main" class="wrap">'+body+'</main><footer class="footer"><div class="wrap"><span>UULAB OPEN SOURCE · Apache-2.0 · v'+esc(version)+' Preview</span><nav aria-label="하단 메뉴"><a href="'+repo+'/blob/main/SECURITY.md">보안</a><a href="'+repo+'/blob/main/DISCLAIMER.md">이용 한계</a><a href="'+repo+'/blob/main/docs/deployment.md">배포 안내</a></nav></div></footer></body></html>\n';
}
function copyButton(command){return '<button class="copy" type="button" data-copy="'+esc(command)+'">명령 복사</button>';}
function skillCard(s,prefix=''){
 const c=capability(s);
 return '<article class="skill-card" data-name="'+esc(s.name)+'" data-category="'+esc(s.category)+'" data-capability="'+c.id+'"><div class="meta"><span>'+esc(s.categoryTitle)+'</span><span class="pill '+c.id+'">'+esc(c.label)+'</span></div><h3><a href="'+prefix+skillPath(s.name)+'">'+esc(s.title)+'</a></h3><code>'+esc(s.name)+'</code><p>'+esc(s.description)+'</p><div class="card-actions"><a href="'+prefix+skillPath(s.name)+'">자세히 보기 ↗</a>'+copyButton(install(s))+'</div><p class="copy-status" role="status"></p></article>';
}
function packCard(p,byName){
 return '<article class="pack-card"><p class="kicker">WORK PACK · '+p.skills.length+'개</p><h3><a href="'+packPath(p.id)+'">'+esc(p.title)+'</a></h3><p>'+esc(p.description)+'</p><p class="pack-members">'+p.skills.slice(0,3).map(n=>esc(byName.get(n).title)).join(' · ')+' 외</p><a href="'+packPath(p.id)+'">팩 살펴보기 ↗</a></article>';
}
function guideBody(s,raw,cat,packs,browserNames){
 const c=capability(s),up='../../';
 const siblings=cat.skills.filter(x=>x.category===s.category&&x.name!==s.name).slice(0,6);
 const related=packs.filter(p=>p.skills.includes(s.name));
 const sources=s.sources.map(safeLink).filter(Boolean);
 return '<div class="crumb"><a href="'+up+'index.html">전체 스킬</a> / <a href="'+up+categoryPath(s.category)+'">'+esc(s.categoryTitle)+'</a></div><section class="detail-hero"><p class="kicker">'+esc(c.label)+' · PREVIEW</p><h1>'+esc(s.title)+'</h1><p class="slug">'+esc(s.name)+'</p><p class="lead">'+esc(s.description)+'</p><div class="hero-actions"><a class="primary" href="'+repo+'/tree/main/skills/'+s.name+'">GitHub 원본 ↗</a>'+(browserNames.has(s.name)?'<a class="secondary" href="'+up+'tools.html?tool='+s.name+'">브라우저에서 실행</a>':'')+'</div></section><div class="detail-grid"><article class="paper guide"><h2>실무 가이드</h2>'+renderGuide(raw)+'</article><aside class="side"><section class="paper"><h2>스킬 설치</h2><p>실행 전 원본 지침 및 권한을 검토하세요.</p><pre><code>'+esc(install(s))+'</code></pre>'+copyButton(install(s))+'<p class="copy-status" role="status"></p></section><section class="paper"><h2>공식 확인 시작점</h2><ul>'+sources.map(u=>'<li><a href="'+esc(u)+'">'+esc(new URL(u).hostname+new URL(u).pathname)+'</a></li>').join('')+'</ul><p class="muted">공식 링크는 최신 법령이나 적법성의 검증 결과가 아닙니다.</p></section>'+(related.length?'<section class="paper"><h2>관련 업무 팩</h2><ul>'+related.map(p=>'<li><a href="'+up+packPath(p.id)+'">'+esc(p.title)+'</a></li>').join('')+'</ul></section>':'')+'<section class="paper"><h2>관련 스킬</h2><ul>'+siblings.map(x=>'<li><a href="'+up+skillPath(x.name)+'">'+esc(x.title)+'</a></li>').join('')+'</ul></section></aside></div>';
}
export function createSite({baseUrl}={}){
 const base=normalizeBase(baseUrl),cat=load('catalog.json'),packs=load('packs.json').packs;
 if(!/^\d+\.\d+\.\d+$/.test(cat.version))fail('Invalid catalog version');
 const byName=new Map(),groups=new Map(),packIds=new Set();
 for(const s of cat.skills){
  if(!slug.test(s.name)||!s.name.startsWith('kr-')||!slug.test(s.category)||byName.has(s.name)||!Array.isArray(s.sources))fail('Invalid skill metadata');
  byName.set(s.name,s);
  if(!groups.has(s.category))groups.set(s.category,{id:s.category,title:s.categoryTitle,skills:[]});
  groups.get(s.category).skills.push(s);
 }
 for(const p of packs){if(!slug.test(p.id)||packIds.has(p.id)||!p.skills.length||new Set(p.skills).size!==p.skills.length||p.skills.some(n=>!byName.has(n)))fail('Invalid pack metadata');packIds.add(p.id);}
 const browserNames=new Set(browserConfigs.map(x=>x.name));
 const helpers=cat.skills.filter(s=>s.status==='helper-preview').length,adapterCount=cat.skills.filter(s=>s.adapter).length;
 const files=new Map(),pages=[];
 const addPage=(path,title,description,body,scripts=['directory-ui.js'])=>{if(files.has(path))fail('Duplicate page');files.set(path,frame({title,description,path,base,version:cat.version,body,scripts}));pages.push(path);};
 const categoryCards=[...groups.values()].map(g=>'<a class="category-card" href="'+categoryPath(g.id)+'"><strong>'+esc(g.title)+'</strong><span>'+g.skills.length+'개 스킬 ↗</span></a>').join('');
 const filters='<div class="filters"><label>한국어 검색<input id="directory-search" type="search" maxlength="300" placeholder="개인정보, 마진, ㄱㅇㅈㅂ" autocomplete="off"></label><label>업무 분야<select id="directory-category"><option value="">전체 분야</option>'+[...groups.values()].map(g=>'<option value="'+esc(g.id)+'">'+esc(g.title)+'</option>').join('')+'</select></label><label>실행 방식<select id="directory-capability"><option value="">전체 유형</option><option value="local">로컬 실행</option><option value="api">공식 API</option><option value="document">Python 문서</option><option value="workflow">업무 가이드</option></select></label><button id="directory-reset" type="button" class="secondary">초기화</button></div>';
 addPage('index.html','Korean Skills — 한국을 위한 AI 업무 스킬','한국 개발자, 사업자와 일반 사용자를 위한 오픈소스 AI 업무 스킬, 로컬 MCP, 계산기 및 업무 팩.','<section class="hero"><p class="kicker">UULAB OPEN SOURCE / V'+esc(cat.version)+' PREVIEW</p><h1>한국의 업무를 위한<br>AI 스킬 라이브러리.</h1><p class="lead">개발부터 사업, 문서, 생활까지. 검토 가능한 업무 지침과 로컬 실행 도구를 필요한 만큼 설치하세요.</p><div class="hero-actions"><a class="primary" href="#catalog">스킬 탐색</a><a class="secondary" href="tools.html">계산기 바로 실행</a><a class="secondary" href="workflow.html">업무 플래너</a><a class="secondary" href="workflow.html#tax-csv">세무 CSV</a></div><div class="stats"><div><strong>'+cat.skills.length+'</strong><span>한국 특화 스킬</span></div><div><strong>'+helpers+'</strong><span>Node.js 도구</span></div><div><strong>'+adapterCount+'</strong><span>공식 API 어댑터</span></div><div><strong>'+packs.length+'</strong><span>업무 팩</span></div></div></section><p class="notice">프리뷰 · 법령과 수수료는 작업 시점의 공식 원문을 확인해야 하며, 결과는 전문가 검토를 대체하지 않습니다. 실제 API 호출에는 별도 승인과 인증키가 필요합니다.</p><section class="section task-router" id="recommend"><p class="kicker">TASK FINDER</p><h2>무슨 일을 도와드릴까요?</h2><p class="muted">스킬 이름을 몰라도 한국어 업무 문장으로 후보를 찾을 수 있어요. 추천은 키워드 기반이며 자동 실행하지 않습니다.</p><form id="route-form"><label for="route-query">업무 요청</label><div class="route-controls"><input id="route-query" maxlength="500" placeholder="예: 스마트스토어 마진과 정산 차이를 확인하고 싶어" autocomplete="off"><button type="submit" class="primary">관련 스킬 찾기</button></div><p class="muted">개인정보, 계약 원문, 인증키는 입력하지 마세요.</p></form><p id="route-status" role="status" class="muted"></p><div id="route-results" class="route-grid"></div></section><section class="section"><p class="kicker">DOMAINS</p><h2>업무 분야</h2><div class="category-grid">'+categoryCards+'</div></section><section id="packs" class="section"><p class="kicker">WORK PACKS</p><h2>업무별 설치 팩</h2><div class="pack-grid">'+packs.map(p=>packCard(p,byName)).join('')+'</div></section><section class="section" id="catalog"><p class="kicker">DIRECTORY</p><h2>전체 스킬 찾기</h2>'+filters+'<p id="directory-count" class="muted" role="status">'+cat.skills.length+'개 스킬</p><p id="directory-feedback" role="status" class="copy-status"></p><div id="directory-grid" class="skill-grid">'+cat.skills.map(s=>skillCard(s)).join('')+'</div><p id="directory-empty" hidden>일치하는 스킬이 없습니다.</p></section>',['directory-data.js','directory-ui.js']);
 for(const s of cat.skills){
  try{addPage(skillPath(s.name),s.title+' — '+s.name+' | Korean Skills',s.description,guideBody(s,read('skills/'+s.name+'/SKILL.md'),cat,packs,browserNames));}catch(e){fail('Guide '+s.name+': '+(e instanceof Error?e.message:'render failed'));}
 }
 for(const p of packs)addPage(packPath(p.id),p.title+' 업무 팩 | Korean Skills',p.description,'<div class="crumb"><a href="../../index.html#packs">업무 팩</a> / '+esc(p.title)+'</div><section class="detail-hero"><p class="kicker">WORK PACK · '+p.skills.length+'개 스킬</p><h1>'+esc(p.title)+'</h1><p class="lead">'+esc(p.description)+'</p><p class="notice">설치 경로와 구성 스킬을 확인한 뒤 명시적으로 실행하세요. 아래 명령은 설치 준비 상태만 확인합니다.</p><pre><code>'+esc(packCommand(p))+'</code></pre>'+copyButton(packCommand(p))+'<p class="copy-status" role="status"></p><a href="'+repo+'/blob/main/docs/install.md">오프라인 설치 가이드 ↗</a></section><div class="skill-grid">'+p.skills.map(n=>skillCard(byName.get(n),'../../')).join('')+'</div>');
 for(const g of groups.values())addPage(categoryPath(g.id),g.title+' 스킬 | Korean Skills',g.title+' 분야의 '+g.skills.length+'개 한국 특화 업무 스킬.','<div class="crumb"><a href="../../index.html">전체 스킬</a> / '+esc(g.title)+'</div><section class="detail-hero"><p class="kicker">DOMAIN · '+g.skills.length+'개 스킬</p><h1>'+esc(g.title)+'</h1><p class="lead">업무 가이드, 로컬 실행 도구와 공식 조회 어댑터의 입력 및 제한을 확인하세요.</p></section><div class="skill-grid">'+g.skills.map(s=>skillCard(s,'../../')).join('')+'</div>');
 const tools=read('apps/website/tools.html').replace('</head>',metadata('Korean Skills 오프라인 계산기','설치 없이 브라우저에서 실행하는 한국형 계산·검토 도구 '+browserConfigs.length+'종.',base,'tools.html')+'</head>');
 // Existing tool page already has a description; remove the old tag to avoid duplicate metadata.
 files.set('tools.html',tools.replace(/<meta name="description" content="한국 사업자와 개발자를 위한 설치 없는 오프라인 계산기와 업무별 AI 스킬 팩">\n\s*/,''));
 pages.push('tools.html');
 files.set('tools.html',files.get('tools.html').replace('<a href="#packs">업무 팩</a>','<a href="#packs">업무 팩</a><a href="workflow.html">업무 플래너</a>'));
 const workflow=read('apps/website/workflow.html').replace('</head>',metadata('업무 플래너 | Korean Skills','한국형 복합 업무 단계와 데이터 연결을 구성하는 읽기 전용 로컬 계획 편집기.',base,'workflow.html')+'</head>');
 files.set('workflow.html',workflow);pages.push('workflow.html');
 files.set('workflow-engine.js',buildWorkflowWeb(read,cat,packs));
 files.set('tax-csv-engine.js',buildTaxCsvWeb(read,cat.version));
 for(const name of ['workflow.css','workflow-graph.js','workflow-ui.js','workflow-receipt-ui.js','tax-csv-ui.js'])files.set(name,read('apps/website/'+name));
 // A real not-found page disables the Pages SPA fallback for absent static assets.
 addPage('404.html','페이지를 찾을 수 없어요 | Korean Skills','요청한 페이지가 없거나 주소가 변경되었습니다.','<section class="hero"><p class="kicker">404 / PAGE NOT FOUND</p><h1>페이지를 찾을 수 없어요.</h1><p class="lead">주소를 확인하거나 전체 스킬과 업무별 도구를 다시 찾아보세요.</p><div class="hero-actions"><a class="primary" href="'+(base?esc(base):'index.html')+'">홈으로 이동</a><a class="secondary" href="'+(base?esc(new URL('tools',base).href):'tools.html')+'">계산기 보기</a></div></section>',[]);
 for(const name of ['tools.css','tools-engine.js','tools-ui.js','directory.css','directory-ui.js'])files.set(name,read('apps/website/'+name));
 // In the expanded site, the calculator links back to its generated guide.
 files.set('tools-ui.js',files.get('tools-ui.js').replace("'https://github.com/uulab-official/korean-skills/tree/main/skills/'+tool.name", "'skills/'+tool.name+'/index.html'").replace("'https://github.com/uulab-official/korean-skills/tree/main/skills/'+s.name", "'skills/'+s.name+'/index.html'"));
 const searchSource=read('scripts/search.mjs').replace(/^export function (searchSkills|routeTask)/gm,'function $1');
 if(/^\s*(?:import|export)\b/m.test(searchSource))fail('Unexpected search module dependency');
 files.set('directory-data.js',"// Generated. Do not edit.\n(function(){'use strict';\n"+searchSource+"\nconst skills="+JSON.stringify(cat.skills)+";\nglobalThis.KoreanSkillsDirectory=Object.freeze({version:"+JSON.stringify(cat.version)+",search:(query)=>searchSkills(skills,query).map(s=>s.name),route:(query,options)=>routeTask(skills,query,options)});\n})();\n");
 files.set('robots.txt',base?'User-agent: *\nAllow: /\nSitemap: '+new URL('sitemap.xml',base).href+'\n':'User-agent: *\nDisallow: /\n');
 if(base)files.set('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+pages.filter(p=>p!=='404.html').sort().map(p=>'  <url><loc>'+esc(new URL(publicPath(p),base).href)+'</loc></url>').join('\n')+'\n</urlset>\n');
 // Cloudflare Pages-compatible static hosting headers. No external scripts/analytics.
 files.set('_headers',"/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: no-referrer\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'\n"+(base?'':'  X-Robots-Tag: noindex, nofollow\n'));
 const manifest={schemaVersion:1,version:cat.version,baseUrl:base,indexingEnabled:!!base,pages:pages.length,sitemapPages:base?pages.length-1:0,skills:cat.skills.length,packs:packs.length,categories:groups.size,files:[...files].sort(([a],[b])=>a<b?-1:1).map(([path,content])=>({path,bytes:Buffer.byteLength(content,'utf8'),sha256:hash(content)}))};
 files.set('site-manifest.json',JSON.stringify(manifest,null,2)+'\n');return {files,manifest};
}
function inside(base,p){const r=relative(base,p);return r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep));}
export function writeSite(destination,site){
 if(typeof destination!=='string'||!destination.trim())fail('Explicit new output directory required');
 const full=resolve(destination),parent=realpathSync(dirname(full)),target=join(parent,basename(full)),checkout=realpathSync(root);
 if(inside(target,checkout)||inside(join(checkout,'skills'),target)||inside(join(checkout,'apps'),target)||inside(join(checkout,'.git'),target))fail('Output must not replace repository sources');
 // Write to a fresh directory only; no deletion of existing user files.
 mkdirSync(target,{mode:0o755});
 try{
  for(const [path,content] of site.files){
   if(!path.split('/').every(p=>/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(p)&&p!=='.'&&p!=='..'))fail('Unsafe output path');
   const file=join(target,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,content,{flag:'wx',encoding:'utf8'});
  }
 }catch(e){rmSync(target,{recursive:true,force:true});throw e;}
 return site.manifest;
}
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
 try{
  const args=process.argv.slice(2);let out,baseUrl;
  for(let i=0;i<args.length;i+=2){const flag=args[i],value=args[i+1];if(!value||value.startsWith('--'))fail('Missing argument');if(flag==='--out'&&!out)out=value;else if(flag==='--base-url'&&!baseUrl)baseUrl=value;else fail('Unknown or duplicate option');}
  if(!out)fail('Usage: node scripts/build-site.mjs --out <new-directory> [--base-url <approved-https-origin>]');
  const site=createSite({baseUrl});const manifest=writeSite(out,site);console.log(JSON.stringify({version:manifest.version,pages:manifest.pages,skills:manifest.skills,packs:manifest.packs,categories:manifest.categories,indexingEnabled:manifest.indexingEnabled,files:manifest.files.length+1},null,2));
 }catch(e){console.error(e instanceof Error?e.message:'Static site build failed');process.exitCode=1;}
}
