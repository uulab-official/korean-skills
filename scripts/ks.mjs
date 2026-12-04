#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
const catalog=JSON.parse(readFileSync(join(root,'catalog.json'),'utf8'));
const usage='Korean Skills '+catalog.version+'\n\nUsage:\n  node scripts/ks.mjs list [--helpers] [--json]\n  node scripts/ks.mjs search <query> [--helpers] [--json]\n  node scripts/ks.mjs info <skill>\n  node scripts/ks.mjs example <skill>\n  node scripts/ks.mjs run <skill> < input.json\n  node scripts/ks.mjs install-command <skill>\n  node scripts/ks.mjs audit-project <directory> [--markdown]\n  node scripts/ks.mjs doctor\n\nNo network access or automatic installation. Node.js >=22.';
function error(message){console.error(message);process.exitCode=1;}
function skill(name){return catalog.skills.find(s=>s.name===name);}
function output(x){console.log(JSON.stringify(x,null,2));}
function normalized(s){return s.normalize('NFC').toLowerCase().replace(/[\s_-]+/gu,'');}
function textRows(rows){for(const s of rows)console.log(s.name+'\t'+s.title+'\t'+(s.status==='helper-preview'?'helper':'workflow'));}
function run(){
 const [cmd='help',...args]=process.argv.slice(2);
 if(['help','--help','-h'].includes(cmd)){console.log(usage);return;}
 if(cmd==='--version'){console.log(catalog.version);return;}
 if(cmd==='list'||cmd==='search'){
  const opts=new Set(args.filter(a=>a.startsWith('--')));if([...opts].some(x=>!['--helpers','--json'].includes(x))){error('Unknown option');return;}
  const words=args.filter(a=>!a.startsWith('--'));if((cmd==='list'&&words.length)||(cmd==='search'&&!words.length)){error(usage);return;}
  const q=normalized(words.join(' '));if(cmd==='search'&&!q){error('Empty search');return;}
  const rows=catalog.skills.filter(s=>(!opts.has('--helpers')||s.status==='helper-preview')&&(cmd==='list'||normalized(s.name+' '+s.title+' '+s.description+' '+s.categoryTitle).includes(q)));
  if(opts.has('--json'))output(rows);else textRows(rows);return;
 }
 if(cmd==='audit-project'){
  if(args.length<1||args.length>2||args[0].startsWith('-')||(args.length===2&&args[1]!=='--markdown')){error('Usage: audit-project <directory> [--markdown]');return;}
  const p=spawnSync(process.execPath,[join(root,'skills','kr-privacy-audit','scripts','inspect-project.mjs'),...args],{stdio:'inherit',shell:false});process.exitCode=p.status??1;return;
 }
 if(cmd==='doctor'){
  if(args.length){error(usage);return;}
  if(Number(process.versions.node.split('.')[0])<22){error('Node.js 22 or newer required');return;}
  const p=spawnSync(process.execPath,[join(root,'scripts','validate.mjs')],{stdio:'inherit'});process.exitCode=p.status??1;return;
 }
 if(!['info','example','run','install-command'].includes(cmd)||args.length!==1){error(usage);return;}
 const s=skill(args[0]);if(!s){error('Unknown skill');return;}
 if(cmd==='info'){output(s);return;}
 if(cmd==='install-command'){console.log('npx skills add uulab-official/korean-skills --skill '+s.name);return;}
 if(s.status!=='helper-preview'||s.helper!=='scripts/run.mjs'){error('This skill has no local executable helper');return;}
 const base=join(root,'skills',s.name);
 if(cmd==='example'){const file=join(base,'assets','example.json');if(!existsSync(file)){error('Example not available');return;}process.stdout.write(readFileSync(file,'utf8'));return;}
 const p=spawnSync(process.execPath,[join(base,'scripts','run.mjs')],{stdio:'inherit',shell:false});if(p.error){error('Helper process failed to start');return;}process.exitCode=p.status??1;
}
run();
