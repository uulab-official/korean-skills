import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,realpathSync,mkdtempSync,rmSync,cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {profileFor,profileList,profileArguments,version} from '../scripts/mcp-tools.mjs';
import {configuration,checkLocal} from '../scripts/client-setup.mjs';
const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const catalog=read('catalog.json'),packs=read('packs.json').packs;
const cli=fileURLToPath(new URL('scripts/ks.mjs',root)),entry=fileURLToPath(new URL('scripts/mcp.mjs',root));
const call=(path,args,input)=>spawnSync(process.execPath,[path,...args],{input,encoding:'utf8',timeout:90000,maxBuffer:8*1024*1024,shell:false});
test('all profiles expose only their selected helpers and seven discovery tools',()=>{
 const all=profileFor();assert.equal(all.toolDefinitions.length,44);assert.equal(all.skills.length,74);
 assert.equal(profileList().length,8);
 for(const p of packs){
  const profile=profileFor(p.id),expected=catalog.skills.filter(s=>p.skills.includes(s.name)&&s.status==='helper-preview').map(s=>s.name.replaceAll('-','_'));
  assert.deepEqual(new Set(profile.skills),new Set(p.skills));
  assert.deepEqual(new Set(profile.toolDefinitions.map(t=>t.name)),new Set([...expected,'kr_search_skills','kr_route_task','kr_get_skill','kr_list_packs','kr_skill_contract','kr_validate_input','kr_plan_workflow']));
  assert.equal(profile.hasTool('kr_workflow_seller_review'),false);
  assert.throws(()=>profile.invoke('kr_workflow_seller_review',{}));
  assert.equal(profile.hasTool('kr_workflow_pii_access_review'),false);
  assert.throws(()=>profile.invoke('kr_workflow_pii_access_review',{}));
  assert.deepEqual(profile.invoke('kr_list_packs',{}).packs.map(x=>x.id),[p.id]);
  for(const s of catalog.skills.filter(s=>!p.skills.includes(s.name))){
   assert.throws(()=>profile.invoke('kr_get_skill',{name:s.name}));
   assert.throws(()=>profile.invoke('kr_skill_contract',{target:s.name}));
   assert.throws(()=>profile.invoke('kr_validate_input',{target:s.name,input:{}}));
   assert.throws(()=>profile.invoke('kr_plan_workflow',{steps:[{id:'one',target:s.name}]}));
   if(s.status==='helper-preview')assert.throws(()=>profile.invoke(s.name.replaceAll('-','_'),{}));
  }
 }
 assert.deepEqual(profileArguments([]),null);assert.equal(profileArguments(['--pack','app-launch']),'app-launch');
 for(const args of [['--pack'],['--pack','unknown'],['--pack','app-launch','extra'],['--all'],['--pack','../x']])assert.throws(()=>profileArguments(args));
});
test('configuration uses actual absolute executable and entry, with distinct server names and no writes',()=>{
 for(const c of ['codex','claude-code','cursor','generic']){
  const p=configuration(c,'seller-operations');
  assert.equal(p.serverName,'korean-skills-seller-operations');assert.equal(p.clientConfigWritten,false);assert.equal(p.clientCompatibilityVerified,false);assert.equal(p.networkCalled,false);
  if(c==='codex'){
   const lines=p.configuration.trim().split('\n');
   assert.equal(lines[0],'[mcp_servers.korean-skills-seller-operations]');
   assert.equal(JSON.parse(lines[1].slice('command = '.length)),realpathSync(process.execPath));
   assert.deepEqual(JSON.parse(lines[2].slice('args = '.length)),[realpathSync(entry),'--pack','seller-operations']);
  }else{
   const x=JSON.parse(p.configuration).mcpServers[p.serverName];assert.ok(isAbsolute(x.command));assert.deepEqual(x.args,[realpathSync(entry),'--pack','seller-operations']);
   if(c==='claude-code')assert.equal(x.type,'stdio');
   assert.equal(x.env,undefined);
  }
 }
 assert.throws(()=>configuration('unknown'));
 assert.throws(()=>configuration('cursor','unknown'));
});
test('actual stdio self-check covers the full server and every scoped profile on four revisions',()=>{
 for(const p of profileList()){
  const result=checkLocal(p.id==='all'?null:p.id);assert.equal(result.version,version);assert.equal(result.localMcpVerified,true);assert.equal(result.clientCompatibilityVerified,false);assert.equal(result.clientInvoked,false);assert.equal(result.checks.length,4);assert.ok(result.checks.every(c=>c.subprocessPassed&&c.advertisedTools===p.toolCount&&c.scopeChecked===(p.id!=='all')));
 }
});
test('unknown or repeated CLI options fail without launching an unscoped server',()=>{
 for(const args of [['--pack','unknown'],['--pack','app-launch','--pack','seller-operations']]){
  const p=call(entry,args,'{"jsonrpc":"2.0","id":1,"method":"ping"}\n');assert.notEqual(p.status,0);assert.equal(p.stdout,'');
 }
 for(const args of [['setup','plan','--client','unknown'],['setup','check','--pack','unknown'],['setup','plan','--client','codex','--client','cursor']]){
  const p=call(cli,args);assert.notEqual(p.status,0);assert.equal(p.stdout,'');
 }
 const p=call(cli,['setup','plan','--client','cursor','--pack','app-launch']);assert.equal(p.status,0,p.stderr);assert.equal(JSON.parse(p.stdout).profile,'app-launch');
});
test('configuration and subprocess check work from a relocated runtime with spaces and Unicode',t=>{
 const tmp=mkdtempSync(join(tmpdir(),'ks-setup-'));t.after(()=>rmSync(tmp,{recursive:true,force:true}));
 const dir=join(tmp,'Korean Skills 한글');
 for(const name of ['scripts','skills','tests/fixtures','catalog.json','packs.json']){
  const src=fileURLToPath(new URL(name,root));cpSync(src,join(dir,name),{recursive:true,filter:p=>!p.includes('__pycache__')});
 }
 const setup=join(dir,'scripts','client-setup.mjs');
 const p=call(setup,['plan','--client','codex','--pack','company-hr']);assert.equal(p.status,0,p.stderr);
 const config=JSON.parse(p.stdout).configuration;
 assert.ok(JSON.parse(config.trim().split('\n')[2].slice('args = '.length))[0].includes('Korean Skills 한글'));
 const check=call(setup,['check','--pack','company-hr']);assert.equal(check.status,0,check.stderr);assert.equal(JSON.parse(check.stdout).localMcpVerified,true);
});
