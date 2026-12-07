import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,readdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {createSite,normalizeBase,renderGuide,writeSite} from '../scripts/build-site.mjs';
import {searchSkills} from '../scripts/search.mjs';
import {browserConfigs} from '../scripts/generate-web-tools.mjs';

const root=new URL('../',import.meta.url),catalog=JSON.parse(readFileSync(new URL('catalog.json',root),'utf8')),packs=JSON.parse(readFileSync(new URL('packs.json',root),'utf8')).packs;
const categories=new Set(catalog.skills.map(s=>s.category));
const base='https://example.com/korean-skills/';
function decode(s){return s.replaceAll('&amp;','&').replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&lt;','<').replaceAll('&gt;','>');}
test('every skill, category and pack has a unique static page',()=>{
 const {files,manifest}=createSite();
 assert.equal(manifest.skills,catalog.skills.length);assert.equal(manifest.packs,packs.length);assert.equal(manifest.categories,categories.size);
 assert.equal(manifest.pages,catalog.skills.length+packs.length+categories.size+4);
 assert.equal([...files.keys()].filter(p=>p.endsWith('.html')).length,manifest.pages);
 for(const s of catalog.skills){
  const html=files.get('skills/'+s.name+'/index.html');assert.ok(html,s.name);
  assert.ok(html.includes(s.name));assert.ok(html.includes('<h1>'));assert.ok(html.includes('실무 가이드'));assert.ok(html.includes('공식 확인 시작점'));assert.ok(html.includes('이용 한계'));
  assert.ok(html.includes('--skill '+s.name));assert.ok(html.includes('GitHub 원본'));
  assert.equal(html.includes('tools.html?tool='+s.name),browserConfigs.some(c=>c.name===s.name));
 }
 for(const p of packs)assert.ok(files.has('packs/'+p.id+'/index.html'));
 for(const c of categories)assert.ok(files.has('categories/'+c+'/index.html'));
});
test('all local asset and document links resolve',()=>{
 const {files}=createSite({baseUrl:base});
 for(const [path,html] of files){
  if(!path.endsWith('.html'))continue;
  const page=new URL(path,base);
  for(const m of html.matchAll(/\b(?:href|src)="([^"]+)"/g)){
   const raw=decode(m[1]);if(/^(?:https:|mailto:)/.test(raw))continue;
   const u=new URL(raw,page);
   assert.equal(u.origin,page.origin,path+' '+raw);
   assert.ok(u.pathname.startsWith(new URL(base).pathname),path+' traversal '+raw);
   const rel=u.pathname.slice(new URL(base).pathname.length)||'index.html';
   assert.ok(files.has(rel),path+' -> '+rel);
   if(u.hash&&rel.endsWith('.html'))assert.ok(files.get(rel).includes('id="'+decodeURIComponent(u.hash.slice(1))+'"'),path+' anchor '+raw);
  }
  assert.equal((html.match(/<meta name="description"/g)||[]).length,1,path+' description');
 }
});
test('SEO is enabled only by explicit HTTPS base; preview blocks indexing',()=>{
 const preview=createSite(),live=createSite({baseUrl:base});
 assert.equal(preview.manifest.indexingEnabled,false);assert.ok(!preview.files.has('sitemap.xml'));assert.ok(preview.files.get('robots.txt').includes('Disallow: /'));assert.ok(preview.files.get('_headers').includes('X-Robots-Tag: noindex'));
 assert.equal(live.manifest.indexingEnabled,true);assert.ok(!live.files.get('_headers').includes('X-Robots-Tag'));
 const sitemap=live.files.get('sitemap.xml'),urls=[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
 assert.equal(urls.length,live.manifest.pages-1);assert.equal(live.manifest.sitemapPages,urls.length);assert.equal(new Set(urls).size,urls.length);
 for(const [path,html] of live.files){if(path.endsWith('.html')){
  if(path==='404.html'){assert.ok(html.includes('content="noindex,follow"'));assert.ok(!html.includes('rel="canonical"'));continue;}
  const canonical=path==='index.html'?base:new URL(path.endsWith('/index.html')?path.slice(0,-10):path.replace(/\.html$/,''),base).href;
  assert.ok(html.includes('rel="canonical" href="'+canonical+'"'),path);
  assert.ok(urls.includes(canonical),path);
 }}
 assert.equal(normalizeBase('https://example.com'),'https://example.com/');
 for(const v of ['http://example.com','https://name:pass@example.com','https://example.com/?key=secret','https://example.com/#x','https://example.com:8080/'])assert.throws(()=>normalizeBase(v));
});
test('guide escaping prevents script and HTML injection',()=>{
 const html=renderGuide('---\nname: test\n---\n# Title\n## 입력\n<script>alert(1)</script>\n\n- <img src=x onerror=alert(1)>\n\n\x60\x60\x60sh\n<script>xx</script>\n\x60\x60\x60\n');
 assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('<ul>'));assert.ok(html.includes('<pre><code>'));
 assert.throws(()=>renderGuide('# missing header'));
});
test('browser catalog search is identical to CLI search for Korean and 초성',()=>{
 const context=vm.createContext({});
 vm.runInContext(createSite().files.get('directory-data.js'),context,{timeout:3000});
 for(const q of ['ㄱㅇㅈㅂ','개인정보 점검','kr-seller-profit','정산','법령']){
  const result=context.KoreanSkillsDirectory.search(q);assert.deepEqual(JSON.parse(JSON.stringify(result)),searchSkills(catalog.skills,q).map(s=>s.name));
 }
 assert.throws(()=>context.KoreanSkillsDirectory.search('***'));
});
test('static output is deterministic, hashed and exclusive',()=>{
 const a=createSite({baseUrl:base}),b=createSite({baseUrl:base});assert.deepEqual([...a.files],[...b.files]);
 for(const row of a.manifest.files){
  const content=a.files.get(row.path);assert.equal(row.sha256,createHash('sha256').update(content,'utf8').digest('hex'));assert.equal(row.bytes,Buffer.byteLength(content,'utf8'));
 }
 const tmp=mkdtempSync(join(tmpdir(),'ks-site-'));
 try{const out=join(tmp,'site');writeSite(out,a);assert.ok(readdirSync(out).includes('site-manifest.json'));assert.throws(()=>writeSite(out,a));assert.equal(readFileSync(join(out,'index.html'),'utf8'),a.files.get('index.html'));}finally{rmSync(tmp,{recursive:true,force:true});}
});
test('publication uses only allowed static assets and no remote scripts',()=>{
 const {files}=createSite();
 for(const [path,html] of files){if(path.endsWith('.html')){assert.ok(!/<script[^>]+src=["']https?:/i.test(html),path);assert.ok(!/<iframe\b/i.test(html),path);}}
 assert.ok(files.get('_headers').includes("connect-src 'none'"));assert.ok(!files.has('catalog.json'));assert.ok(![...files.keys()].some(p=>p.endsWith('.mjs')||p.endsWith('.py')));
});
