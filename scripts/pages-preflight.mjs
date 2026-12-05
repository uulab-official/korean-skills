#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Read-only Cloudflare deployment gate. Never creates, cancels or modifies resources.
import {realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {PROJECT,PRODUCTION_ORIGIN,REPOSITORY} from './site-promotion.mjs';

const API='https://api.cloudflare.com/client/v4';
const fail=m=>{throw new Error(m);};
const pending=d=>{
 const stage=d?.latest_stage;
 return !stage||!(['failure','canceled','cancelled','skipped'].includes(stage.status)||stage.name==='deploy'&&stage.status==='success');
};
async function readJson(response){
 const reader=response.body?.getReader();if(!reader)fail('Missing API response');
 const chunks=[];let n=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2*1024*1024)fail('API response exceeds limit');chunks.push(Buffer.from(value));}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,n)));
 }catch{try{await reader.cancel();}catch{}fail('Invalid Cloudflare response');}finally{reader.releaseLock();}
}
export async function checkPages({account,token,fetcher=globalThis.fetch}={}){
 if(typeof account!=='string'||!/^[a-f0-9]{32}$/i.test(account)||typeof token!=='string'||!token.trim()||token.length>2048||/[\r\n]/.test(token))fail('Configure the approved Cloudflare account and Pages API token in GitHub secrets');
 const path='/accounts/'+account+'/pages/projects/'+PROJECT;
 async function get(suffix=''){
  let r;try{r=await fetcher(API+path+suffix,{method:'GET',redirect:'error',credentials:'omit',headers:{authorization:'Bearer '+token,accept:'application/json'},signal:AbortSignal.timeout(10000)});}catch{fail('Cloudflare read-only preflight request failed');}
  if(!r.ok){try{await r.body?.cancel();}catch{}fail('Cloudflare preflight HTTP '+r.status);}
  const body=await readJson(r);if(body?.success!==true||body.result==null)fail('Cloudflare preflight rejected the request');
  return body;
 }
 const {result:project}=await get(),config=project.source?.config;
 if(project.name!==PROJECT||project.subdomain!==new URL(PRODUCTION_ORIGIN).hostname||project.production_branch!=='main'||project.source?.type!=='github'||config?.owner+'/'+config?.repo_name!==REPOSITORY||config.production_deployments_enabled!==false||config.preview_deployment_setting!=='none')fail('Unexpected Pages project or automatic deployment configuration; do not publish');
 // Refuse while any build could race with the promoted deployment. Do not
 // cancel older deployments or relax branch controls automatically.
 let total=0,finished=false;
 for(let page=1;page<=20;page++){
  const {result:rows,result_info:info}=await get('/deployments?per_page=10&page='+page);
  if(!Array.isArray(rows)||rows.length>10)fail('Invalid deployment list');
  total+=rows.length;
  if(rows.some(pending))fail('An existing Pages deployment is queued, active or unresolved. Review it in Cloudflare before direct promotion.');
  if(rows.length<10||(Number.isSafeInteger(info?.total_pages)&&page>=info.total_pages)){finished=true;break;}
 }
 if(!finished)fail('Deployment history exceeds verification bound');
 return {project:PROJECT,origin:PRODUCTION_ORIGIN,source:REPOSITORY,productionBranch:'main',
  automaticDeploymentsDisabled:true,deploymentsChecked:total,noPendingDeploymentsObserved:true,readOnly:true,uploadPerformed:false};
}
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
 try{
  if(process.argv.length!==2)fail('Use the configured GitHub secrets; no command-line credentials.');
  console.log(JSON.stringify(await checkPages({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN}),null,2));
 }catch(e){console.error(e instanceof Error?e.message:'Pages preflight failed');process.exitCode=1;}
}
