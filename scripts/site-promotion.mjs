#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Bind exact, verified static bytes to a CI run. Signature verification is
// deliberately external (gh attestation verify), not a claimed property of JSON.
import {readFileSync,writeFileSync,lstatSync,readdirSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {verifySite} from './verify-site.mjs';

export const PRODUCTION_ORIGIN='https://korean-skills.pages.dev/';
export const REPOSITORY='uulab-official/korean-skills';
export const PROJECT='korean-skills';
export const CI_WORKFLOW='.github/workflows/ci.yml';
const RECEIPT='promotion.json',PROOF='provenance.sigstore.jsonl';
function fail(m){throw new Error(m);}
function directory(p){
 const s=lstatSync(p);if(!s.isDirectory()||s.isSymbolicLink())fail('Expected a regular candidate directory');
 return realpathSync(p);
}
function regular(p,max){
 const s=lstatSync(p);if(!s.isFile()||s.isSymbolicLink()||s.size<1||s.size>max)fail('Invalid candidate file');
 const b=readFileSync(p);if(b.length>max)fail('Candidate file exceeds limit');return b;
}
function identity(commit,runId,attempt){
 if(typeof commit!=='string'||!/^[0-9a-f]{40}$/.test(commit)||typeof runId!=='string'||!/^[1-9][0-9]{0,19}$/.test(runId)||typeof attempt!=='string'||!/^[1-9][0-9]{0,8}$/.test(attempt))fail('Exact CI commit, run and attempt required');
 return {sourceCommit:commit,ciRunId:runId,ciRunAttempt:attempt};
}
export function receiptFor(dir,commit,runId,attempt){
 const source=identity(commit,runId,attempt),root=directory(resolve(dir));
 const checked=verifySite(join(root,'site'),{expectedBase:PRODUCTION_ORIGIN});
 if(!checked.rebuildMatched||!checked.indexingEnabled||checked.baseUrl!==PRODUCTION_ORIGIN)fail('Expected a verified production build');
 return {schemaVersion:1,repository:REPOSITORY,workflow:CI_WORKFLOW,sourceRef:'refs/heads/main',...source,
  version:checked.version,project:PROJECT,origin:PRODUCTION_ORIGIN,
  pages:checked.pages,files:checked.files,bytes:checked.bytes,manifestSha256:checked.manifestSha256,
  trustedRebuildMatched:true,signatureVerifiedByThisTool:false,liveDeploymentVerified:false};
}
const encode=value=>JSON.stringify(value,null,2)+'\n';
function exactEntries(root,names){
 if(JSON.stringify(readdirSync(root).sort())!==JSON.stringify([...names].sort()))fail('Unexpected candidate directory contents');
}
export function prepareCandidate(dir,commit,runId,attempt){
 const root=directory(resolve(dir));exactEntries(root,['site']);
 const receipt=receiptFor(root,commit,runId,attempt);
 writeFileSync(join(root,RECEIPT),encode(receipt),{encoding:'utf8',flag:'wx'});
 return receipt;
}
export function verifyCandidate(dir,commit,runId,attempt){
 const root=directory(resolve(dir));exactEntries(root,['site',RECEIPT,PROOF]);
 const receipt=receiptFor(root,commit,runId,attempt);
 if(!regular(join(root,RECEIPT),32768).equals(Buffer.from(encode(receipt),'utf8')))fail('Candidate receipt differs from exact CI identity or trusted site');
 regular(join(root,PROOF),2*1024*1024);
 return {...receipt,proofFilePresent:true};
}
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
 try{
  const [mode,...args]=process.argv.slice(2);
  if(!['prepare','verify'].includes(mode)||args.length!==8)fail('Usage: site-promotion.mjs prepare|verify --dir DIR --commit SHA --run-id ID --attempt N');
  const options=new Map();
  for(let i=0;i<args.length;i+=2){if(!['--dir','--commit','--run-id','--attempt'].includes(args[i])||options.has(args[i])||!args[i+1])fail('Invalid candidate options');options.set(args[i],args[i+1]);}
  const call=mode==='prepare'?prepareCandidate:verifyCandidate;
  console.log(encode(call(options.get('--dir'),options.get('--commit'),options.get('--run-id'),options.get('--attempt'))));
 }catch(e){console.error(e instanceof Error?e.message:'Candidate verification failed');process.exitCode=1;}
}
