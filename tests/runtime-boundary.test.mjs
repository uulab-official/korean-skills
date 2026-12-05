import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawnSync,spawn} from 'node:child_process';
import {synchronize,INPUT_BYTES,ADAPTER_INPUT_BYTES,TREE_DEPTH,TREE_NODES} from '../scripts/standalone-entry.mjs';
import {safeJsonTree} from '../scripts/json-boundary.mjs';

const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const catalog=read('catalog.json'),helpers=catalog.skills.filter(s=>s.status==='helper-preview'),adapters=catalog.skills.filter(s=>s.adapter);
const fixtures=new Map(['helpers','v02','v03','v07','v12'].flatMap(n=>read('tests/fixtures/'+n+'.json')).map(f=>[f.skill,f]));
const entry=(s)=>fileURLToPath(new URL('skills/'+s.name+'/'+(s.adapter?.script??s.helper),root));
function invoke(s,input,args=s.adapter?['--dry-run']:[]){
 return spawnSync(process.execPath,[entry(s),...args],{input,encoding:'utf8',timeout:20000,maxBuffer:10*1024*1024});
}
function rejected(p,code){
 assert.equal(p.status,1,p.error?.message??p.stderr);assert.equal(p.stdout,'');
 assert.ok(p.stderr.startsWith(code+':'),p.stderr);
 assert.ok(!p.stderr.includes('PRIVATE-INPUT-SENTINEL'));
}
const malformed=Buffer.concat([Buffer.from('{"text":"PRIVATE-INPUT-SENTINEL'),Buffer.from([0xc3,0x28]),Buffer.from('"}')]);
const nested='{"x":'+'['.repeat(TREE_DEPTH+2)+'0'+']'.repeat(TREE_DEPTH+2)+'}';
test('all standalone entries use the canonical generated boundary',()=>{
 assert.equal(helpers.length,34);assert.equal(adapters.length,3);
 for(const s of [...helpers,...adapters]){
  const code=readFileSync(entry(s),'utf8').replace(/\r\n/g,'\n');
  assert.equal(synchronize(code,s.adapter?{keyEnv:s.adapter.keyEnv}:{}),code,s.name);
  assert.ok(!code.includes("readFileSync(0"),s.name);
 }
});
for(const s of [...helpers,...adapters]){
 test(s.name+' rejects malformed, oversized and reserved-property JSON before execution',()=>{
  const limit=s.adapter?ADAPTER_INPUT_BYTES:INPUT_BYTES;
  rejected(invoke(s,Buffer.alloc(limit+1,32)),'KS_INPUT_LIMIT');
  rejected(invoke(s,malformed),'KS_INVALID_UTF8');
  rejected(invoke(s,'{"PRIVATE-INPUT-SENTINEL":'),'KS_INVALID_JSON');
  rejected(invoke(s,'{"__proto__":{"PRIVATE-INPUT-SENTINEL":true}}'),'KS_INPUT_STRUCTURE');
  rejected(invoke(s,nested),'KS_INPUT_STRUCTURE');
  const input=s.adapter?read('skills/'+s.name+'/assets/example.json'):fixtures.get(s.name).input;
  const ok=invoke(s,JSON.stringify(input));
  assert.equal(ok.status,0,ok.stderr);
  if(s.adapter)assert.equal(JSON.parse(ok.stdout).networkCalled,false);
  else assert.deepEqual(JSON.parse(ok.stdout),fixtures.get(s.name).expected);
 });
}
test('exact byte limit accepts valid input; multibyte text counts UTF-8 bytes, not JS characters',()=>{
 const helper=helpers.find(s=>s.name==='kr-korean-currency'),data=Buffer.from('{"won":10000}');
 const padded=Buffer.concat([data,Buffer.alloc(INPUT_BYTES-data.length,32)]);
 assert.equal(invoke(helper,padded).status,0);
 rejected(invoke(helper,Buffer.concat([padded,Buffer.from(' ')])),'KS_INPUT_LIMIT');
 const multi=JSON.stringify({won:10000,extra:'한'.repeat(340000)});
 assert.ok(multi.length<INPUT_BYTES);assert.ok(Buffer.byteLength(multi)>INPUT_BYTES);
 rejected(invoke(helper,multi),'KS_INPUT_LIMIT');
});
test('root shape, nonfinite numbers, node count and usage fail cleanly',()=>{
 const helper=helpers.find(s=>s.name==='kr-korean-currency');
 for(const input of ['null','[]','42','{"won":1e999}','{"won":1,"x":{"constructor":true}}','{"x":['+'0,'.repeat(TREE_NODES)+'0]}'])rejected(invoke(helper,input),'KS_INPUT_STRUCTURE');
 rejected(invoke(helper,'{"won":1}',['--unexpected']),'KS_USAGE');
 for(const s of adapters)rejected(invoke(s,'{}',[]),'KS_USAGE');
 assert.equal(safeJsonTree({ok:[1,'한글',null]}),true);
 assert.equal(safeJsonTree(JSON.parse('{"x":1e999}')),false);
 assert.equal(safeJsonTree(JSON.parse('{"x":{"prototype":1}}')),false);
 assert.equal(safeJsonTree(JSON.parse(nested)),false);
});
test('oversized input fails without requiring EOF',async()=>{
 const s=adapters.find(s=>s.name==='kr-public-holidays');
 const child=spawn(process.execPath,[entry(s),'--dry-run'],{stdio:['pipe','pipe','pipe']});
 let out='',err='';child.stdout.setEncoding('utf8').on('data',v=>out+=v);child.stderr.setEncoding('utf8').on('data',v=>err+=v);
 child.stdin.on('error',()=>{});
 try{
  const exit=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',code=>resolve(code));});
  child.stdin.write(Buffer.alloc(ADAPTER_INPUT_BYTES+1,32)); // intentionally do not end stdin
  let timer;try{
   const code=await Promise.race([exit,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Reader waited for EOF')),10000);})]);
   assert.equal(code,1);assert.equal(out,'');assert.ok(err.startsWith('KS_INPUT_LIMIT:'));
  }finally{clearTimeout(timer);}
 }finally{child.stdin.destroy();if(child.exitCode===null)child.kill();}
});
test('root CLI and evaluator enforce the shared bounded tree and UTF-8 checks',()=>{
 for(const [file,args] of [['scripts/ks.mjs',['report','seller-review']],['scripts/ks.mjs',['workflow','launch-review']],['scripts/evaluate.mjs',['assess']]]){
  const path=fileURLToPath(new URL(file,root));
  for(const [input,code] of [[malformed,'KS_INVALID_UTF8'],[nested,'KS_INPUT_STRUCTURE'],['{"constructor":true}','KS_INPUT_STRUCTURE']]){
   const p=spawnSync(process.execPath,[path,...args],{input,encoding:'utf8',timeout:20000});
   assert.notEqual(p.status,0,p.stderr);assert.equal(p.stdout,'');assert.ok(p.stderr.includes(code),p.stderr);assert.ok(!p.stderr.includes('PRIVATE-INPUT-SENTINEL'));
  }
 }
});
