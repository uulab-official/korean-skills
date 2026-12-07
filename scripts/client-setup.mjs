#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Generate local client configuration snippets; do not read/write client configs.
import {realpathSync,lstatSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve,isAbsolute} from 'node:path';
import {spawnSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import {profileFor,profileList,version} from './mcp-tools.mjs';
const root=new URL('../',import.meta.url);
const CLIENTS=Object.freeze({
 'codex':{format:'toml',location:'config.toml',docs:'https://developers.openai.com/codex/mcp'},
 'claude-code':{format:'json',location:'.mcp.json',docs:'https://code.claude.com/docs/en/mcp'},
 'cursor':{format:'json',location:'.cursor/mcp.json',docs:'https://cursor.com/docs/mcp'},
 'generic':{format:'json',location:'Client-specific MCP configuration',docs:null}
});
function fail(message){throw new Error(message);}
function actualPath(path){
 const p=realpathSync(path);
 if(!isAbsolute(p)||/[\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(p)||!lstatSync(p).isFile())fail('Use a regular executable or script path without control characters');
 return p;
}
function launch(packId){
 if(Number(process.versions.node.split('.')[0])<22)fail('Node.js 22 or newer required');
 const profile=profileFor(packId);
 const command=actualPath(process.execPath),entry=actualPath(fileURLToPath(new URL('scripts/mcp.mjs',root)));
 const args=[entry,...(packId===null?[]:['--pack',packId])];
 return {profile,command,args};
}
export function configuration(client,packId=null){
 if(!Object.hasOwn(CLIENTS,client))fail('Unknown client');
 const {profile,command,args}=launch(packId),meta=CLIENTS[client];
 const config=meta.format==='toml'
  ? '[mcp_servers.'+profile.name+']\ncommand = '+JSON.stringify(command)+'\nargs = '+JSON.stringify(args)+'\n'
  : JSON.stringify({mcpServers:{[profile.name]:{...(client==='claude-code'?{type:'stdio'}:{}),command,args}}},null,2)+'\n';
 return {schemaVersion:1,version,client,profile:profile.id,serverName:profile.name,skillCount:profile.skills.length,toolCount:profile.toolDefinitions.length,configurationFormat:meta.format,configurationLocationHint:meta.location,officialDocumentation:meta.docs,configuration:config,clientConfigRead:false,clientConfigWritten:false,clientInvoked:false,networkCalled:false,clientCompatibilityVerified:false,notice:'Merge the reviewed entry into the client configuration yourself. Never replace unrelated entries or commit machine-specific paths. This is a local server setup plan, not verified client interoperability.'};
}
const req=(id,method,params={})=>({jsonrpc:'2.0',id,method,params});
const note={jsonrpc:'2.0',method:'notifications/initialized'};
const prefix='io.modelcontextprotocol/';
const meta={[prefix+'protocolVersion']:'2026-07-28',[prefix+'clientCapabilities']:{},[prefix+'clientInfo']:{name:'korean-skills-local-check',version}};
function callParams(name,args){return {name,arguments:args};}
function exchange(command,args,messages){
 const p=spawnSync(command,args,{cwd:fileURLToPath(root),input:messages.map(m=>JSON.stringify(m)).join('\n')+'\n',encoding:'utf8',timeout:15000,maxBuffer:8*1024*1024,shell:false,windowsHide:true});
 if(p.error||p.status!==0||p.signal||p.stderr)fail('Local MCP subprocess failed. Check the verified installation and Node.js runtime.');
 let rows;try{rows=p.stdout.trim().split('\n').filter(Boolean).map(s=>JSON.parse(s));}catch{fail('Unexpected stdout from MCP subprocess');}
 if(rows.some(r=>r.jsonrpc!=='2.0'||(!r.result&&!r.error))||new Set(rows.map(r=>r.id)).size!==rows.length)fail('Unexpected MCP responses');
 return new Map(rows.map(r=>[r.id,r]));
}
function requireResult(rows,id){
 const r=rows.get(id);if(!r||r.error||!r.result)fail('Missing or failed MCP check: '+id);return r.result;
}
function toolResult(rows,id,protocol){
 const r=requireResult(rows,id);if(r.isError||!Array.isArray(r.content)||r.content.length!==1||r.content[0].type!=='text')fail('MCP check did not return data: '+id);
 const text=JSON.parse(r.content[0].text);
 if(protocol==='2025-03-26'){
  if(Object.hasOwn(r,'structuredContent'))fail('Unexpected structured output on legacy protocol');
 }else if(!isDeepStrictEqual(r.structuredContent,text))fail('MCP structured/text result mismatch');
 return text;
}
export function checkLocal(packId=null){
 const {profile,command,args}=launch(packId),expected=profile.toolDefinitions.map(t=>t.name).sort();
 const protocols=['2026-07-28','2025-11-25','2025-06-18','2025-03-26'];
 const scoped=packId!==null,inside=profile.skills[0],outside=profileFor().skills.find(n=>!profile.skills.includes(n));
 const outsideTool=profileFor().toolDefinitions.find(t=>!expected.includes(t.name))?.name;
 const checks=[];
 for(const protocol of protocols){
  const modern=protocol===protocols[0];
  const make=(id,method,params={})=>req(id,method,modern?{...params,_meta:meta}:params);
  const messages=modern?[make(1,'server/discover')]:[req(1,'initialize',{protocolVersion:protocol,capabilities:{},clientInfo:{name:'korean-skills-local-check',version}}),note];
  messages.push(make(2,'tools/list'),make(3,'ping'),make(4,'tools/call',callParams('kr_get_skill',{name:inside})),make(5,'tools/call',callParams('kr_list_packs',{})),make(6,'tools/call',callParams('kr_search_skills',{query:inside})),make(7,'tools/call',callParams('kr_route_task',{query:inside})));
  if(scoped)messages.push(make(8,'tools/call',callParams('kr_get_skill',{name:outside})),make(9,'tools/call',callParams(outsideTool,{})),make(10,'tools/call',callParams('kr_search_skills',{query:outside})),make(11,'tools/call',callParams('kr_route_task',{query:outside})));
  messages.push(make(12,'tools/call',callParams('kr_skill_contract',{target:inside})),
    make(13,'tools/call',callParams('kr_validate_input',{target:inside,input:{}})));
  if(scoped)messages.push(make(14,'tools/call',callParams('kr_skill_contract',{target:outside})),
    make(15,'tools/call',callParams('kr_validate_input',{target:outside,input:{}})));
  messages.push(make(16,'tools/call',callParams('kr_plan_workflow',{steps:[{id:'check',target:inside}]})));
  if(scoped)messages.push(make(17,'tools/call',callParams('kr_plan_workflow',{steps:[{id:'check',target:outside}]})));
  const rows=exchange(command,args,messages);
  if(rows.size!==(scoped?17:10))fail('Unexpected MCP response count');
  const hello=requireResult(rows,1),identity=modern?hello._meta?.[prefix+'serverInfo']:hello.serverInfo;
  if(identity?.name!==profile.name||identity?.version!==version||(!modern&&hello.protocolVersion!==protocol)||(modern&&!hello.supportedVersions?.includes(protocol)))fail('MCP identity or protocol mismatch');
  const listed=requireResult(rows,2).tools;
  if(!Array.isArray(listed)||!isDeepStrictEqual(listed.map(t=>t.name).sort(),expected))fail('MCP advertised tool scope differs');
  requireResult(rows,3);
  const guide=toolResult(rows,4,protocol);if(guide.skill?.name!==inside||typeof guide.guide!=='string')fail('MCP guide check failed');
  const packResult=toolResult(rows,5,protocol);
  if(scoped&&(!Array.isArray(packResult.packs)||packResult.packs.length!==1||packResult.packs[0].id!==packId))fail('MCP pack scope differs');
  const search=toolResult(rows,6,protocol),route=toolResult(rows,7,protocol);
  if(search.skills?.[0]?.name!==inside||route.suggestions?.[0]?.skill!==inside)fail('MCP discovery check failed');
  const contract=toolResult(rows,12,protocol),validated=toolResult(rows,13,protocol);
  if(contract.target!==inside||validated.target!==inside||validated.executionPerformed!==false||
     contract.profile!==profile.id||validated.profile!==profile.id)fail('MCP input contract check failed');
  const planned=toolResult(rows,16,protocol);
  if(planned.steps?.[0]?.target!==inside||planned.profile!==profile.id||planned.executionPerformed!==false)fail('MCP workflow planning check failed');
  if(scoped){
   if(requireResult(rows,17).isError!==true)fail('Hidden MCP workflow plan accessible');
   if(requireResult(rows,14).isError!==true||requireResult(rows,15).isError!==true)fail('Hidden MCP contract accessible');
   if(requireResult(rows,8).isError!==true||rows.get(9)?.error?.code!==-32602)fail('Hidden MCP capability accessible');
   if(toolResult(rows,10,protocol).skills.some(s=>!profile.skills.includes(s.name))||toolResult(rows,11,protocol).suggestions.some(s=>!profile.skills.includes(s.skill)))fail('MCP discovery scope leak');
  }
  checks.push({protocol,advertisedTools:listed.length,subprocessPassed:true,scopeChecked:scoped});
 }
 return {schemaVersion:1,version,profile:profile.id,skillCount:profile.skills.length,toolCount:expected.length,checks,localMcpVerified:true,clientConfigRead:false,clientConfigWritten:false,clientInvoked:false,modelEvaluationsExecuted:false,networkCalled:false,clientCompatibilityVerified:false};
}
function main(){
 const [action,...args]=process.argv.slice(2);
 if(action==='profiles'&&!args.length){console.log(JSON.stringify(profileList(),null,2));return;}
 if(action==='plan'||action==='check'){
  let packId=null,client=null;
  for(let i=0;i<args.length;i+=2){
   const key=args[i],value=args[i+1];if(!value)fail('Missing option value');
   if(key==='--pack'&&packId===null)packId=value;
   else if(action==='plan'&&key==='--client'&&client===null)client=value;
   else fail('Invalid or duplicate option');
  }
  const result=action==='plan'?configuration(client??'generic',packId):checkLocal(packId);
  console.log(JSON.stringify(result,null,2));return;
 }
 fail('Usage: client-setup.mjs profiles | plan [--client codex|claude-code|cursor|generic] [--pack ID] | check [--pack ID]');
}
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
 try{main();}catch{console.error('Korean Skills setup failed. Check the client/profile options and trusted local installation.');process.exitCode=1;}
}
