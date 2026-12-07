#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
import {readFileSync,writeFileSync} from 'node:fs';
import {synchronize} from './standalone-entry.mjs';
const root=new URL('../',import.meta.url),catalog=JSON.parse(readFileSync(new URL('catalog.json',root),'utf8'));
const args=process.argv.slice(2);
if(args.length!==1||!['--check','--write'].includes(args[0])){console.error('Usage: sync-standalone.mjs --check|--write');process.exitCode=1;}else{
 const files=[];
 for(const s of catalog.skills){
  if(!/^kr-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s.name))throw new Error('Invalid catalog skill');
  if(s.status==='helper-preview'){
   if(s.helper!=='scripts/run.mjs')throw new Error('Unexpected helper path');
   files.push({path:'skills/'+s.name+'/'+s.helper,options:{}});
  }
  if(s.adapter){
   if(!/^scripts\/[a-z-]+\.mjs$/.test(s.adapter.script)||s.adapter.mode!=='official-read-only')throw new Error('Unexpected adapter metadata');
   files.push({path:'skills/'+s.name+'/'+s.adapter.script,options:{keyEnv:s.adapter.keyEnv}});
  }
 }
 let changed=0;
 const transport=readFileSync(new URL('scripts/official-transport.mjs',root),'utf8').replace(/\r\n/g,'\n');
 for(const s of catalog.skills.filter(s=>s.adapter)){
  const path='skills/'+s.name+'/scripts/transport.mjs',url=new URL(path,root);
  let source;try{source=readFileSync(url,'utf8').replace(/\r\n/g,'\n');}catch(e){if(e.code!=='ENOENT')throw e;}
  if(source===transport)continue;
  changed++;
  if(args[0]==='--write')writeFileSync(url,transport,'utf8');
  else console.error('Standalone official transport out of date: '+path);
 }
 for(const {path,options} of files){
  const url=new URL(path,root),source=readFileSync(url,'utf8').replace(/\r\n/g,'\n'),next=synchronize(source,options);
  if(next===source)continue;
  changed++;
  if(args[0]==='--write')writeFileSync(url,next,'utf8');
  else console.error('Standalone CLI boundary out of date: '+path);
 }
 if(changed&&args[0]==='--check')process.exitCode=1;
 else console.log('Standalone CLI boundary: '+files.length+' scripts, '+changed+' changed.');
}
