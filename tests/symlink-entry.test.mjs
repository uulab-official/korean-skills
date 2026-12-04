import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,symlinkSync,writeFileSync,rmSync,cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

test('standalone helpers and dry-run adapters execute through a symlinked parent directory',t=>{
 const temp=mkdtempSync(join(tmpdir(),'ks-symlink-'));t.after(()=>rmSync(temp,{recursive:true,force:true}));
 const actual=join(temp,'actual'),alias=join(temp,'alias');mkdirSync(actual);
 try{symlinkSync(actual,alias,process.platform==='win32'?'junction':'dir');}catch(e){if(process.platform==='win32'&&['EPERM','EACCES','ENOSYS'].includes(e.code)){t.skip('Symlink privileges unavailable');return;}throw e;}
 const root=new URL('../',import.meta.url);
 for(const [name,script,args,input,check] of [
  ['kr-korean-currency','run.mjs',[],{won:10000},v=>v.koreanUnits==='1만원'],
  ['kr-seller-profit','run.mjs',[],{price:20000,costs:[8000,2500,1000],feeRateBps:500,rounding:'half-up',fixedCost:75000},v=>v.contribution===7500],
  ['kr-business-status','status.mjs',['--dry-run'],{businessNumbers:['0000000000']},v=>v.networkCalled===false],
  ['kr-law-search','lookup.mjs',['--dry-run'],{query:'예제법'},v=>v.networkCalled===false],
  ['kr-public-holidays','lookup.mjs',['--dry-run'],{year:2026,month:12},v=>v.networkCalled===false]
 ]){
  cpSync(fileURLToPath(new URL('skills/'+name+'/',root)),join(actual,name),{recursive:true});
  const entry=join(alias,name,'scripts',script);
  const p=spawnSync(process.execPath,[entry,...args],{input:JSON.stringify(input),encoding:'utf8',timeout:10000});
  assert.equal(p.status,0,name+': '+p.stderr);assert.ok(p.stdout.trim(),name+' returned no output');assert.ok(check(JSON.parse(p.stdout)),name);
 }
 const module=pathToFileURL(join(alias,'kr-korean-currency','scripts','run.mjs')).href;
 const importer=join(actual,'importer.mjs');
 writeFileSync(importer,"import {run} from "+JSON.stringify(module)+";\nconsole.log(JSON.stringify(run({won:10000})));\n");
 const imported=spawnSync(process.execPath,[join(alias,'importer.mjs')],{encoding:'utf8',timeout:10000});
 assert.equal(imported.status,0,imported.stderr);assert.equal(JSON.parse(imported.stdout).koreanUnits,'1만원');
});
