#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Verify a trusted static build before deployment, without serving or executing it.
import {readFileSync,lstatSync,readdirSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createSite,normalizeBase} from './build-site.mjs';

const MAX_FILE=2*1024*1024,MAX_TOTAL=32*1024*1024,MAX_FILES=2000;
const hash=b=>createHash('sha256').update(b).digest('hex');
function fail(m){throw new Error(m);}
function regular(p,max=MAX_FILE){
 const s=lstatSync(p);
 if(!s.isFile()||s.isSymbolicLink()||s.size>max)fail('Invalid static file');
 const b=readFileSync(p);
 if(b.length>max)fail('Static file exceeds limit');
 return b;
}
function safePath(p){return typeof p==='string'&&p.length<=240&&p.split('/').every(s=>/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(s)&&!s.endsWith('.')&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s));}
function scan(root){
 const names=[],folded=new Set();
 function walk(base,prefix='',depth=0){
  if(depth>12)fail('Static tree exceeds depth');
  for(const e of readdirSync(base,{withFileTypes:true})){
   const name=prefix+e.name,key=name.toLowerCase();
   if(!safePath(name)||folded.has(key)||folded.size>=MAX_FILES)fail('Unsafe static tree');
   folded.add(key);
   if(e.isSymbolicLink())fail('Symlink in static tree');
   if(e.isDirectory())walk(join(base,e.name),name+'/',depth+1);
   else if(e.isFile())names.push(name);
   else fail('Unsupported static entry');
  }
 }
 walk(root);return names.sort();
}
export function verifySite(dir,{expectedBase=null,rebuild=true}={}){
 const full=resolve(dir),st=lstatSync(full);
 if(!st.isDirectory()||st.isSymbolicLink())fail('Invalid static directory');
 const root=realpathSync(full),manifestBytes=regular(join(root,'site-manifest.json'));
 const manifest=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(manifestBytes));
 if(manifest.schemaVersion!==1||typeof manifest.version!=='string'||!/^\d+\.\d+\.\d+$/.test(manifest.version)||!Array.isArray(manifest.files)||manifest.files.length>MAX_FILES)fail('Invalid static manifest');
 const base=manifest.baseUrl===null?null:normalizeBase(manifest.baseUrl);
 if(manifest.baseUrl!==base||manifest.indexingEnabled!==!!base)fail('Invalid indexing state');
 if(expectedBase!==null&&base!==normalizeBase(expectedBase))fail('Deployment base mismatch');
 const actual=scan(root),names=['site-manifest.json'],seen=new Set(names);let total=manifestBytes.length,pages=0;
 for(const row of manifest.files){
  if(!row||!safePath(row.path)||seen.has(row.path.toLowerCase())||!Number.isSafeInteger(row.bytes)||row.bytes<0||row.bytes>MAX_FILE||typeof row.sha256!=='string'||!/^[0-9a-f]{64}$/.test(row.sha256))fail('Invalid static manifest entry');
  seen.add(row.path.toLowerCase());names.push(row.path);
  const bytes=regular(join(root,...row.path.split('/')));
  total+=bytes.length;if(total>MAX_TOTAL||bytes.length!==row.bytes||hash(bytes)!==row.sha256)fail('Static file digest mismatch: '+row.path);
  if(row.path.endsWith('.html'))pages++;
 }
 if(JSON.stringify(names.sort())!==JSON.stringify(actual)||pages!==manifest.pages)fail('Static file set differs');
 if(rebuild){
  const expected=createSite({baseUrl:base??undefined});
  if(expected.files.size!==actual.length)fail('Static rebuild file count differs');
  for(const [p,content] of expected.files)if(!regular(join(root,...p.split('/'))).equals(Buffer.from(content,'utf8')))fail('Static rebuild differs: '+p);
 }
 return {version:manifest.version,baseUrl:base,indexingEnabled:!!base,pages,files:actual.length,bytes:total,manifestSha256:hash(manifestBytes),integrityVerified:true,rebuildMatched:rebuild,liveDeploymentVerified:false,publisherAuthenticated:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href){
 try{
  const args=process.argv.slice(2);let dir,expectedBase=null;
  for(let i=0;i<args.length;i+=2){if(!args[i+1])fail('Missing option value');if(args[i]==='--dir'&&!dir)dir=args[i+1];else if(args[i]==='--base-url'&&expectedBase===null)expectedBase=args[i+1];else fail('Invalid option');}
  if(!dir)fail('Usage: verify-site.mjs --dir DIR [--base-url HTTPS_URL]');
  console.log(JSON.stringify(verifySite(dir,{expectedBase}),null,2));
 }catch(e){console.error(e instanceof Error?e.message:'Static verification failed');process.exitCode=1;}
}
