// SPDX-License-Identifier: Apache-2.0
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createSite,writeSite} from './build-site.mjs';
const candidates=process.env.CHROME_PATH?[process.env.CHROME_PATH]:['google-chrome','google-chrome-stable','chromium','chromium-browser'];
const chrome=candidates.find(cmd=>spawnSync(cmd,['--version'],{encoding:'utf8',timeout:10000}).status===0);
if(!chrome){console.error('Chrome/Chromium required. Set CHROME_PATH.');process.exit(1);}
const tmp=mkdtempSync(join(tmpdir(),'ks-directory-browser-'));
const harnesses=[["index.html","","(()=>{\n const $=id=>document.getElementById(id),assert=(v,m)=>{if(!v)throw new Error(m);};\n const marker=document.createElement('output');marker.id='directory-test-result';document.body.append(marker);\n function change(id,value,type='input'){$(id).value=value;$(id).dispatchEvent(new Event(type,{bubbles:true}));}\n const visible=()=>[...document.querySelectorAll('#directory-grid .skill-card')].filter(c=>!c.hidden);\n try{\n  assert(visible().length===74,'initial catalog');\n  change('directory-search','ㄱㅇㅈㅂ');assert(visible().some(c=>c.dataset.name==='kr-privacy-audit'),'Korean initials');\n  change('directory-search','kr-seller-profit');assert(visible()[0]?.dataset.name==='kr-seller-profit','exact rank');\n  $('directory-reset').click();assert(visible().length===74,'reset');\n  change('directory-capability','api','change');assert(visible().length===3,'API filter');\n  $('directory-reset').click();change('directory-capability','local','change');assert(visible().length===31,'local filter');\n  change('directory-category','seller','change');assert(visible().length>0&&visible().every(c=>c.dataset.category==='seller'),'combined filter');\n  change('directory-search','zzzz-not-a-skill');assert(visible().length===0&&!$('directory-empty').hidden,'empty state');\n  $('directory-reset').click();assert(document.querySelectorAll('.pack-card').length===7,'pack cards');\n  assert(document.querySelector('[data-name=\"kr-seller-profit\"] h3 a').getAttribute('href')==='skills/kr-seller-profit/index.html','local detail');\n  marker.textContent='PASS';\n }catch(e){marker.textContent='FAIL: '+e.message;}\n})();"],["skills/kr-seller-profit/index.html","","(()=>{\n const marker=document.createElement('output');marker.id='directory-test-result';document.body.append(marker);\n try{\n  if(!document.querySelector('.guide h3')||!document.querySelector('.side .copy')||!document.querySelector('a[href=\"../../tools.html?tool=kr-seller-profit\"]'))throw new Error('Missing guide, copy or calculator link');\n  marker.textContent='PASS';\n }catch(e){marker.textContent='FAIL: '+e.message;}\n})();"],["tools.html","?tool=kr-korean-currency","(()=>{\n const marker=document.createElement('output');marker.id='directory-test-result';document.body.append(marker);\n try{\n  if(document.getElementById('tool-title').textContent!=='한국식 원화 표기')throw new Error('Tool deep link not selected');\n  document.querySelector('#tool-form button[type=submit]').click();\n  if(JSON.parse(document.getElementById('output').textContent).koreanUnits!=='1억 2345만 6789원')throw new Error('Deep-linked calculation mismatch');\n  if(document.getElementById('guide-link').getAttribute('href')!=='skills/kr-korean-currency/index.html')throw new Error('Guide backlink missing');\n  marker.textContent='PASS';\n }catch(e){marker.textContent='FAIL: '+e.message;}\n})();"]];
try{
 const dir=join(tmp,'site');writeSite(dir,createSite());
 for(const [path,query,harness] of harnesses){
  const file=join(dir,path),name='directory-test.js';writeFileSync(join(dirname(file),name),harness);
  writeFileSync(file,readFileSync(file,'utf8').replace('</body>','<script defer src="'+name+'"></script></body>'));
  for(const viewport of ['1280,900','390,844']){
   const url=pathToFileURL(file).href+query;
   const p=spawnSync(chrome,['--headless','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--disable-background-networking','--no-sandbox','--user-data-dir='+join(tmp,'profile-'+path.replaceAll('/','-')+'-'+viewport.replace(',','-')),'--window-size='+viewport,'--virtual-time-budget=3000','--dump-dom',url],{encoding:'utf8',timeout:45000,maxBuffer:6*1024*1024});
   if(p.status!==0||!p.stdout?.includes('<output id="directory-test-result">PASS</output>'))throw new Error(path+' '+viewport+': '+(p.stdout?.match(/<output id="directory-test-result">([^<]*)<\/output>/)?.[1]??p.error?.message??'missing marker'));
   console.log(path+' '+viewport+' passed');
  }
 }
}catch(e){console.error(e.message);process.exitCode=1;}finally{rmSync(tmp,{recursive:true,force:true});}
