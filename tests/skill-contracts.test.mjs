import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {skillContract,validateSkillInput} from '../scripts/skill-contracts.mjs';
import {skillSchemas,workflowSchemas,matches} from '../scripts/mcp-schemas.mjs';
import {invoke,profileFor} from '../scripts/mcp-tools.mjs';

const root=new URL('../',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const catalog=read('catalog.json'),packs=read('packs.json').packs;
const cli=fileURLToPath(new URL('scripts/ks.mjs',root)),mcp=fileURLToPath(new URL('scripts/mcp.mjs',root));
const run=(path,args,input)=>spawnSync(process.execPath,[path,...args],{input,encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024});
test('every shipped skill and workflow has a truthful, scoped capability contract',()=>{
 for(const s of catalog.skills){
  const c=skillContract(s.name);
  assert.equal(c.target,s.name);assert.equal(c.executionPerformed,false);
  assert.ok(existsSync(new URL(c.guidePath,root)));
  assert.deepEqual(c.inputSchema,skillSchemas[s.name]??null);
  assert.equal(c.mcpTool,s.status==='helper-preview'?s.name.replaceAll('-','_'):null);
  assert.equal(c.liveApprovalRequired,!!s.adapter);
  assert.equal(c.fileWritesExposedByMcp,false);
  if(c.examplePath)assert.ok(existsSync(new URL(c.examplePath,root)));
  assert.deepEqual(invoke('kr_skill_contract',{target:s.name}),c);
 }
 for(const id of Object.keys(workflowSchemas)){
  const target='workflow:'+id,c=skillContract(target);
  assert.equal(c.capability,'local-workflow');assert.deepEqual(c.inputSchema,workflowSchemas[id]);
  assert.ok(existsSync(new URL(c.examplePath,root)));
  assert.equal(validateSkillInput(target,read(c.examplePath)).schemaMatches,true);
 }
 const helper=skillContract('kr-quotation');helper.inputSchema.required.length=0;
 assert.ok(skillContract('kr-quotation').inputSchema.required.length>0);
 for(const target of ['../secret','constructor','kr-unknown','workflow:unknown'])assert.throws(()=>skillContract(target));
});
test('all helper examples and existing regression fixtures agree with dispatch schemas',()=>{
 const fixtures=['helpers','v02','v03','v07','v12'].flatMap(n=>read('tests/fixtures/'+n+'.json'));
 for(const [name,schema] of Object.entries(skillSchemas)){
  const input=read(skillContract(name).examplePath);
  assert.equal(validateSkillInput(name,input).schemaMatches,matches(schema,input));
  assert.equal(validateSkillInput(name,input).schemaMatches,true);
 }
 for(const f of fixtures)for(const input of [f.input,f.invalid]){
  if(!input||typeof input!=='object'||Array.isArray(input))continue;
  const result=validateSkillInput(f.skill,input);
  assert.equal(result.schemaMatches,matches(skillSchemas[f.skill],input),f.skill);
  assert.equal(result.businessRulesChecked,false);
  assert.equal(result.executionPerformed,false);
 }
});
test('diagnostics identify nested missing/type/range/unknown fields without echoing secrets',()=>{
 const input={rounding:'SECRET-ENUM',lines:[{kind:'sale',quantity:0,unitPrice:'SECRET-VALUE','SECRET-KEY':'x'}]};
 const r=validateSkillInput('kr-quotation',input);
 assert.equal(r.schemaMatches,false);assert.equal(r.state,'schema-mismatch');
 assert.deepEqual(r.issues,[
  {path:['rounding'],code:'invalid-enum'},
  {path:['lines',0,'taxRateBps'],code:'required-field'},
  {path:['lines',0],code:'unknown-fields',count:1},
  {path:['lines',0,'quantity'],code:'integer-range'},
  {path:['lines',0,'unitPrice'],code:'invalid-type',expected:'safe-integer'}
 ]);
 assert.ok(!JSON.stringify(r).includes('SECRET'));
 const many=validateSkillInput('kr-quotation',{rounding:'floor',lines:Array.from({length:60},()=>({}))});
 assert.equal(many.issueCount,240);assert.equal(many.issues.length,50);assert.equal(many.issuesTruncated,true);
 const unavailable=validateSkillInput('kr-hwpx-document',{});
 assert.equal(unavailable.state,'schema-unavailable');assert.equal(unavailable.schemaMatches,null);
 assert.throws(()=>validateSkillInput('kr-quotation',JSON.parse('{"__proto__":{}}')));
 assert.throws(()=>validateSkillInput('kr-korean-csv',{text:'한'.repeat(333334)}));
 assert.throws(()=>validateSkillInput('kr-quotation',{x:{y:Infinity}}));
});
test('all pack profiles isolate contracts, validation and composite workflows',()=>{
 for(const p of packs){
  const profile=profileFor(p.id);
  for(const target of p.skills){
   const c=profile.invoke('kr_skill_contract',{target});
   assert.equal(c.profile,p.id);assert.deepEqual(c.packIds,[p.id]);assert.deepEqual(c.relatedWorkflows,[]);
   const r=profile.invoke('kr_validate_input',{target,input:{}});
   assert.equal(r.profile,p.id);assert.equal(r.executionPerformed,false);
  }
  const outside=catalog.skills.find(s=>!p.skills.includes(s.name)).name;
  for(const target of [outside,...Object.keys(workflowSchemas).map(id=>'workflow:'+id)]){
   assert.throws(()=>profile.invoke('kr_skill_contract',{target}));
   assert.throws(()=>profile.invoke('kr_validate_input',{target,input:{}}));
  }
 }
});
test('CLI and actual stdio MCP validate without executing and preserve exit status',()=>{
 const target='kr-korean-currency';
 const contract=run(cli,['contract',target]);assert.equal(contract.status,0,contract.stderr);
 assert.deepEqual(JSON.parse(contract.stdout),skillContract(target));
 for(const input of [{won:1000},{won:'bad',PRIVATE:'hidden'}]){
  const result=validateSkillInput(target,input);
  const checked=run(cli,['check-input',target],JSON.stringify(input));
  assert.equal(checked.status,result.schemaMatches?0:1,checked.stderr);
  assert.deepEqual(JSON.parse(checked.stdout),result);
 }
 const meta={'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}};
 const requests=[
  {jsonrpc:'2.0',id:1,method:'tools/call',params:{_meta:meta,name:'kr_skill_contract',arguments:{target}}},
  {jsonrpc:'2.0',id:2,method:'tools/call',params:{_meta:meta,name:'kr_validate_input',arguments:{target,input:{won:1}}}},
  {jsonrpc:'2.0',id:3,method:'tools/call',params:{_meta:meta,name:'kr_validate_input',arguments:{target,input:{won:'bad'}}}},
 ];
 const result=run(mcp,[],requests.map(x=>JSON.stringify(x)).join('\n')+'\n');
 assert.equal(result.status,0,result.stderr);
 const rows=result.stdout.trim().split('\n').map(JSON.parse);
 assert.equal(rows.length,3);
 assert.deepEqual(rows[0].result.structuredContent,skillContract(target));
 assert.equal(rows[1].result.structuredContent.schemaMatches,true);
 assert.equal(rows[2].result.structuredContent.schemaMatches,false);
 assert.equal(rows[2].result.isError,false);
});
