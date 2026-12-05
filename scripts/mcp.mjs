#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Bounded local stdio MCP subset: no HTTP, network, shell, file-write tools,
// subscriptions, task queue or arbitrary filesystem access.
import {once} from 'node:events';
import {safeJsonTree} from './json-boundary.mjs';
import {profileFor,profileArguments,version} from './mcp-tools.mjs';
let profile;
try{profile=profileFor(profileArguments(process.argv.slice(2)));}catch{process.stderr.write('Korean Skills MCP: invalid startup profile. Use --pack <pack-id>.\n');process.exit(1);}
const {toolDefinitions,hasTool,invoke}=profile;

const MODERN='2026-07-28';
const LEGACY=['2025-11-25','2025-06-18','2025-03-26'];
const VERSIONS=[MODERN,...LEGACY];
const INFO={name:profile.name,version};
const CAP={tools:{listChanged:false}};
const INSTRUCTIONS='Korean Skills supplies local, deterministic preview tools and skill guides. Use sanitized inputs and verified rates or source material. No live API, system changes, legal approval or external writes are exposed. Verify applicable policies separately.'+(profile.id==='all'?'':' Active pack: '+profile.id+'. Only its helpers and scoped discovery are available; composite workflows are disabled.');
const PREFIX='io.modelcontextprotocol/';
const MAX_FRAME=2*1024*1024,MAX_RESULT=1024*1024;
let legacyVersion=null,legacyReady=false;
const own=(o,k)=>Object.hasOwn(o,k);
const object=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const validId=id=>typeof id==='string'&&id.length<=128||Number.isSafeInteger(id);
function error(id,code,message,data){return {jsonrpc:'2.0',...(validId(id)?{id}:{}),error:{code,message,...(data===undefined?{}:{data})}};}
function result(id,value,modern=false){return {jsonrpc:'2.0',id,result:modern?{resultType:'complete',...value,_meta:{[PREFIX+'serverInfo']:INFO}}:value};}
function checkTree(value){return safeJsonTree(value);}
function execute(request){
 if(!object(request)||request.jsonrpc!=='2.0'||typeof request.method!=='string'||!checkTree(request)){
  return error(object(request)?request.id:undefined,-32600,'Invalid request');
 }
 const notify=!own(request,'id');
 const id=request.id;
 if(!notify&&!validId(id))return error(undefined,-32600,'Invalid request ID');
 const params=request.params===undefined?{}:request.params;
 if(!object(params))return notify?null:error(id,-32602,'Invalid params');
 const method=request.method,meta=params._meta;
 // The modern protocol is stateless. Legacy initialization is tracked only
 // for legacy clients; an explicit modern request does not depend on it.
 const explicitVersion=object(meta)?meta[PREFIX+'protocolVersion']:undefined;
 const modern=method==='server/discover'||explicitVersion!==undefined;
 if(notify){
  if(method==='notifications/initialized'&&legacyVersion&&!modern)legacyReady=true;
  // All operations are immediate and read-only; no cancellable jobs are queued.
  return null;
 }
 if(modern){
  if(typeof explicitVersion!=='string'||!object(meta?.[PREFIX+'clientCapabilities']))return error(id,-32602,'Missing required protocol metadata');
  if(explicitVersion!==MODERN)return error(id,-32022,'Unsupported protocol version',{supported:VERSIONS,requested:explicitVersion});
 }else if(method==='initialize'){
  if(legacyVersion||typeof params.protocolVersion!=='string'||!object(params.capabilities)||!object(params.clientInfo)||typeof params.clientInfo.name!=='string'||typeof params.clientInfo.version!=='string')return error(id,-32602,'Invalid initialization');
  legacyVersion=LEGACY.includes(params.protocolVersion)?params.protocolVersion:LEGACY[0];
  return result(id,{protocolVersion:legacyVersion,capabilities:CAP,serverInfo:INFO,instructions:INSTRUCTIONS});
 }else if(method!=='ping'&&!legacyReady){
  // A modern client missing all metadata cannot accidentally execute tools.
  return error(id,-32602,'Initialize legacy session or provide modern request metadata');
 }
 if(method==='ping')return result(id,{},modern);
 if(method==='server/discover'&&modern)return result(id,{supportedVersions:VERSIONS,capabilities:CAP,instructions:INSTRUCTIONS,ttlMs:0,cacheScope:'public'},true);
 if(method==='tools/list'){
  if(params.cursor!==undefined)return error(id,-32602,'Invalid cursor; tool list has one page');
  return result(id,{tools:toolDefinitions,...(modern?{ttlMs:0,cacheScope:'public'}:{})},modern);
 }
 if(method==='tools/call'){
  const name=params.name,args=params.arguments===undefined?{}:params.arguments;
  if(typeof name!=='string'||!hasTool(name)||!object(args))return error(id,-32602,'Unknown tool or invalid arguments');
  try{
   const data=invoke(name,args);
   if(!object(data))throw new Error('Invalid result');
   const text=JSON.stringify(data);
   if(Buffer.byteLength(text,'utf8')>MAX_RESULT)throw new Error('Result too large');
   // Include text for older clients. Structured output was introduced in
   // 2025-06-18; avoid it for the March revision.
   return result(id,{content:[{type:'text',text}],isError:false,...(modern||legacyVersion!=='2025-03-26'?{structuredContent:data}:{})},modern);
  }catch{
   // Do not relay arbitrary exception messages, source text or input values.
   return result(id,{content:[{type:'text',text:'Tool could not process the input. Check its schema, skill guide, required fields, and size limits.'}],isError:true},modern);
  }
 }
 return error(id,-32601,'Method not found');
}
async function write(message){
 if(!message)return;
 const line=JSON.stringify(message)+'\n';
 // Response contains at most bounded tool result plus its text representation.
 if(!process.stdout.write(line))await once(process.stdout,'drain');
}
async function handle(bytes){
 let message;
 try{message=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
 catch{await write(error(undefined,-32700,'Parse error'));return;}
 let response;
 try{response=execute(message);}catch{response=error(object(message)?message.id:undefined,-32603,'Internal error');}
 await write(response);
}
async function serve(){
 // Incremental byte framing avoids buffering an unbounded input line. A bad
 // oversized frame is dropped through the next newline, then service resumes.
 let parts=[],size=0,discard=false;
 for await(const chunk of process.stdin){
  const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
  let start=0;
  while(start<bytes.length){
   const newline=bytes.indexOf(10,start),end=newline<0?bytes.length:newline;
   const piece=bytes.subarray(start,end);
   if(!discard){
    if(size+piece.length>MAX_FRAME){parts=[];size=0;discard=true;}
    else if(piece.length){parts.push(Buffer.from(piece));size+=piece.length;}
   }
   if(newline>=0){
    if(discard)await write(error(undefined,-32600,'Request exceeds frame limit'));
    else await handle(Buffer.concat(parts,size));
    parts=[];size=0;discard=false;
   }
   start=newline<0?bytes.length:newline+1;
  }
 }
 // A newline-delimited transport must not treat an unterminated fragment as a request.
}
try{await serve();}catch{process.stderr.write('Korean Skills MCP transport stopped.\n');process.exitCode=1;}
