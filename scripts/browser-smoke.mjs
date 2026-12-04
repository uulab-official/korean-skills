// SPDX-License-Identifier: Apache-2.0
// Actual Chrome DOM smoke test using an isolated, trusted temporary static site.
import {readFileSync,writeFileSync,mkdtempSync,cpSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=new URL('../',import.meta.url);
const candidates=process.env.CHROME_PATH?[process.env.CHROME_PATH]:['google-chrome','google-chrome-stable','chromium','chromium-browser'];
const chrome=candidates.find(cmd=>spawnSync(cmd,['--version'],{encoding:'utf8',timeout:10000}).status===0);
if(!chrome){console.error('Chrome/Chromium required. Set CHROME_PATH.');process.exit(1);}
const tmp=mkdtempSync(join(tmpdir(),'korean-skills-browser-'));
const harness="(()=>{\n const $=id=>document.getElementById(id),check=(x,msg)=>{if(!x)throw new Error(msg);};\n const result=document.createElement('output');result.id='browser-test-result';document.body.append(result);\n const submit=()=>document.querySelector('#tool-form button[type=submit]').click();\n const change=(node,value)=>{node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));};\n try{\n  check(globalThis.KoreanSkillsWeb.listTools().length===10,'engine');\n  check(document.querySelectorAll('.tool-choice').length===10,'tool list');\n  check(document.querySelectorAll('.pack').length===7,'pack list');\n  check($('tool-title').textContent==='쇼핑몰 판매 마진','default tool');\n  submit();check($('result-state').textContent==='계산 완료','first calculation');\n  check(JSON.parse($('output').textContent).contribution===7500,'seller result');\n  change($('field-price'),'25000');check($('metrics').hidden,'stale result cleared');\n  submit();check(JSON.parse($('output').textContent).contribution===12250,'edited calculation');\n  $('json-mode').click();check(!$('json-panel').hidden,'json mode');\n  check(JSON.parse($('json-input').value).price===25000,'mode preserves input');\n  change($('json-input'),'{broken');submit();check(!$('input-error').hidden&&$('metrics').hidden,'invalid json');\n  $('reset').click();submit();check(JSON.parse($('output').textContent).contribution===7500,'reset');\n  $('form-mode').click();check(!$('fields').hidden,'form mode');\n  change($('tool-search'),'원화');check(document.querySelectorAll('.tool-choice').length===1,'search');\n  document.querySelector('[data-tool=\"kr-korean-currency\"]').click();submit();\n  check(JSON.parse($('output').textContent).koreanUnits==='1억 2345만 6789원','currency');\n  $('clear').click();check($('field-won').value===''&&$('metrics').hidden,'clear');\n  change($('tool-search'),'부가세');document.querySelector('[data-tool=\"kr-vat-estimate\"]').click();submit();\n  check(JSON.parse($('output').textContent).netEstimate===6000,'nested array');\n  change($('field-sales'),'[{broken]');submit();check(!$('input-error').hidden,'invalid nested array');\n  result.textContent='PASS';\n }catch(e){result.textContent='FAIL: '+e.message;}\n})();";
try{
 const site=join(tmp,'site');cpSync(fileURLToPath(new URL('apps/website/',root)),site,{recursive:true});
 const html=join(site,'tools.html');writeFileSync(html,readFileSync(html,'utf8').replace('</body>','<script defer src="browser-test.js"></script></body>'));writeFileSync(join(site,'browser-test.js'),harness);
 const page=pathToFileURL(html).href;
 for(const viewport of ['1280,900','390,844']){
  const args=['--headless','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--no-sandbox','--user-data-dir='+join(tmp,'profile-'+viewport.replace(',','-')),'--window-size='+viewport,'--virtual-time-budget=3000','--dump-dom',page];
  const p=spawnSync(chrome,args,{encoding:'utf8',timeout:45000,maxBuffer:4*1024*1024});
  if(p.status!==0||!p.stdout?.includes('<output id="browser-test-result">PASS</output>')){
   const match=p.stdout?.match(/<output id="browser-test-result">([^<]*)<\/output>/);
   throw new Error('Browser smoke failed at '+viewport+': '+(match?.[1]??p.error?.message??'missing test marker'));
  }
  console.log('Browser interaction passed at '+viewport);
 }
}catch(e){console.error(e.message);process.exitCode=1;}finally{rmSync(tmp,{recursive:true,force:true});}
