import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {generateFromRepository,browserConfigs} from '../scripts/generate-web-tools.mjs';
const root=new URL('../',import.meta.url),read=p=>readFileSync(new URL(p,root),'utf8'),json=p=>JSON.parse(read(p));
const source=read('apps/website/tools-engine.js'),context=vm.createContext({});
vm.runInContext(source,context,{timeout:3000});
const engine=context.KoreanSkillsWeb,plain=v=>JSON.parse(JSON.stringify(v));
const fixtures=['helpers','v02'].flatMap(n=>json('tests/fixtures/'+n+'.json'));
const catalog=json('catalog.json');
test('generated web engine is synchronized with original CLI and schemas',()=>{
 assert.equal(source.replace(/\r\n/g,'\n'),generateFromRepository());
 assert.equal(engine.version,catalog.version);
 assert.equal(engine.listTools().length,10);
 assert.equal(engine.listPacks().length,7);
});
test('every browser calculator reproduces the existing golden fixture',()=>{
 for(const config of browserConfigs){
  const f=fixtures.find(x=>x.skill===config.name);assert.ok(f,config.name);
  assert.deepEqual(plain(engine.execute(config.name,f.input)),f.expected,config.name);
  assert.throws(()=>engine.execute(config.name,f.invalid),undefined,config.name+' invalid');
  assert.throws(()=>engine.execute(config.name,{...f.input,unexpected:1}),undefined,config.name+' unknown field');
  for(const [key] of config.results)assert.ok(Object.hasOwn(f.expected,key),config.name+' result key '+key);
 }
});
test('tool lookup has no arbitrary execution and returned metadata is isolated',()=>{
 assert.throws(()=>engine.execute('__proto__',{}));
 assert.throws(()=>engine.execute('kr-business-status',{}));
 assert.throws(()=>engine.execute('kr-privacy-audit',{}));
 const a=engine.listTools();a[0].example.price=0;a[0].name='bad';assert.notEqual(engine.listTools()[0].name,'bad');assert.notEqual(engine.listTools()[0].example.price,0);
 assert.equal(vm.runInContext('typeof fetch',context),'undefined');
 assert.equal(vm.runInContext('typeof process',context),'undefined');
});
test('static page loads local assets, has CSP and no external scripts',()=>{
 const page=read('apps/website/tools.html');
 assert.ok(page.includes("connect-src 'none'"));assert.ok(page.includes("form-action 'none'"));
 assert.ok(page.includes('src="tools-engine.js"'));assert.ok(page.includes('src="tools-ui.js"'));
 assert.ok(!/<script[^>]+src=["']https?:/i.test(page));
 assert.ok(read('apps/website/index.html').includes('href="tools.html"'));
 assert.ok(!/\b(?:fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|innerHTML)\b/.test(read('apps/website/tools-ui.js')));
});

test('browser JSON boundary uses byte limits, shared tree limits and safe fixed diagnostics',()=>{
 assert.deepEqual(plain(engine.parseInput('{"won":10000}')),{won:10000});
 const valid='{"won":10000}';
 assert.deepEqual(plain(engine.parseInput(valid+' '.repeat(1000000-valid.length))),{won:10000});
 assert.throws(()=>engine.parseInput(valid+' '.repeat(1000001-valid.length)),/1,000,000/);
 assert.throws(()=>engine.parseInput('{"text":"'+'한'.repeat(333334)+'"}'),/1,000,000/);
 assert.throws(()=>engine.parseInput('{"text":"'+'😀'.repeat(250001)+'"}'),/1,000,000/);
 for(const value of ['[]','null','42','{"won":1e999}','{"__proto__":{"sentinel":true}}','{"x":{"constructor":true}}','{"x":'+'['.repeat(30)+'0'+']'.repeat(30)+'}']){
  assert.throws(()=>engine.parseInput(value),undefined,value.slice(0,80));
 }
 assert.throws(()=>engine.parseInput('{"PRIVATE-SENTINEL":'),e=>!e.message.includes('PRIVATE-SENTINEL'));
 assert.throws(()=>engine.execute('kr-korean-currency',{won:10000,extra:'한'.repeat(333334)}),/1,000,000/);
 assert.throws(()=>engine.execute('kr-korean-currency',JSON.parse('{"won":10000,"__proto__":{}}')));
 assert.throws(()=>engine.validateInput({x:Array(100000).fill(0)}));
});
test('form field representation accepts only schema-compatible supplied values',()=>{
 assert.equal(engine.editableField('kr-household-budget','savings',[]),true);
 assert.equal(engine.editableField('kr-household-budget','savings',null),false);
 assert.equal(engine.editableField('kr-household-budget','savings',[1.25]),false);
 assert.equal(engine.editableField('kr-seller-profit','rounding','half-up'),true);
 assert.equal(engine.editableField('kr-seller-profit','rounding','auto'),false);
 assert.equal(engine.editableField('kr-seller-profit','fixedCost',0),true);
 assert.equal(engine.editableField('kr-seller-profit','unknown',0),false);
 assert.equal(engine.editableField('kr-quotation','lines',[{kind:'sale',quantity:1,unitPrice:100,taxRateBps:1000,unknown:1}]),false);
});
