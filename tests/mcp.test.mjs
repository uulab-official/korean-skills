import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {toolDefinitions,invoke,version} from '../scripts/mcp-tools.mjs';
import {skillSchemas,workflowSchemas,matches} from '../scripts/mcp-schemas.mjs';
const root=new URL('../',import.meta.url);
const json=p=>JSON.parse(readFileSync(new URL(p,root),'utf8'));
const catalog=json('catalog.json');
const fixtures=['helpers','v02','v03','v07','v12'].flatMap(n=>json('tests/fixtures/'+n+'.json'));
const mcp=fileURLToPath(new URL('scripts/mcp.mjs',root));
const req=(id,method,params={})=>({jsonrpc:'2.0',id,method,params});
const initialized={jsonrpc:'2.0',method:'notifications/initialized'};
const init=(v='2025-11-25')=>req(1,'initialize',{protocolVersion:v,capabilities:{},clientInfo:{name:'test',version:'1.0.0'}});
const prefix='io.modelcontextprotocol/';
const metadata=v=>({[prefix+'protocolVersion']:v,[prefix+'clientCapabilities']:{},[prefix+'clientInfo']:{name:'test',version:'1.0.0'}});
const modern=(id,method,params={},v='2026-07-28')=>req(id,method,{...params,_meta:metadata(v)});
const call=(id,name,args)=>req(id,'tools/call',{name,arguments:args});
function exchange(messages,{raw=false}={}){
 const input=raw?messages:messages.map(x=>JSON.stringify(x)).join('\n')+'\n';
 const p=spawnSync(process.execPath,[mcp],{input,encoding:'utf8',maxBuffer:12*1024*1024,timeout:30000});
 assert.equal(p.status,0,p.stderr||String(p.error));assert.equal(p.stderr,'');
 return p.stdout.split('\n').filter(Boolean).map(s=>JSON.parse(s));
}
test('all shipped helpers and workflows have explicit schemas and unique MCP names',()=>{
 const helpers=catalog.skills.filter(s=>s.status==='helper-preview').map(s=>s.name).sort();
 assert.deepEqual(Object.keys(skillSchemas).sort(),helpers);
 assert.equal(toolDefinitions.length,helpers.length+Object.keys(workflowSchemas).length+7);
 assert.equal(new Set(toolDefinitions.map(t=>t.name)).size,toolDefinitions.length);
 assert.equal(version,catalog.version);
 for(const t of toolDefinitions){assert.equal(t.inputSchema.type,'object');assert.equal(t.inputSchema.additionalProperties,false);assert.equal(t.annotations.readOnlyHint,true);assert.equal(t.annotations.openWorldHint,false);}
});
test('every existing helper fixture matches its schema and reproduces the CLI result',()=>{
 for(const f of fixtures){
  const name=f.skill.replaceAll('-','_');
  assert.ok(matches(skillSchemas[f.skill],f.input),'Schema mismatch: '+f.skill);
  assert.deepEqual(invoke(name,f.input),f.expected,f.skill);
  assert.throws(()=>invoke(name,f.invalid),undefined,f.skill+' invalid input');
 }
});
test('all registered helpers execute through actual stdio tool calls with structured results',()=>{
 const r=exchange([init(),initialized,req(2,'tools/list'),...fixtures.map((f,i)=>call(100+i,f.skill.replaceAll('-','_'),f.input))]);
 assert.equal(r[0].result.protocolVersion,'2025-11-25');
 assert.equal(r[1].result.tools.length,toolDefinitions.length);
 assert.equal(r.length,fixtures.length+2);
 for(const [i,f] of fixtures.entries()){
  const res=r[i+2];assert.equal(res.id,100+i);assert.equal(res.result.isError,false,f.skill);
  assert.deepEqual(res.result.structuredContent,f.expected,f.skill);
  assert.deepEqual(JSON.parse(res.result.content[0].text),f.expected,f.skill);
 }
});
test('modern stateless requests support discover, list and call without initialize',()=>{
 const r=exchange([modern(1,'server/discover'),modern(2,'tools/list'),modern('money','tools/call',{name:'kr_korean_currency',arguments:{won:123456789}})]);
 assert.equal(r[0].result.resultType,'complete');
 assert.ok(r[0].result.supportedVersions.includes('2026-07-28'));
 assert.equal(r[0].result._meta[prefix+'serverInfo'].version,version);
 assert.equal(r[1].result.tools.length,toolDefinitions.length);assert.equal(r[1].result.cacheScope,'public');
 assert.equal(r[2].id,'money');assert.equal(r[2].result.structuredContent.koreanUnits,'1억 2345만 6789원');
});
test('protocol negotiation and error semantics',()=>{
 const r=exchange([req(10,'tools/list'),modern(11,'server/discover',{},'2099-01-01'),req(12,'server/discover'),init('2099-01-01'),initialized,req(13,'not/a/method'),req(14,'tools/list',{cursor:'bogus'}),call(15,'../../etc/passwd',{}),call(16,'kr_korean_currency',{won:1.25}),call(17,'kr_korean_currency',{won:1,extra:'not allowed'}),req(18,'ping')]);
 assert.equal(r.find(x=>x.id===10).error.code,-32602);
 const unsupported=r.find(x=>x.id===11);assert.equal(unsupported.error.code,-32022);assert.ok(unsupported.error.data.supported.includes('2026-07-28'));
 assert.equal(r.find(x=>x.id===12).error.code,-32602);
 assert.equal(r.find(x=>x.id===1).result.protocolVersion,'2025-11-25');
 assert.equal(r.find(x=>x.id===13).error.code,-32601);
 assert.equal(r.find(x=>x.id===14).error.code,-32602);
 assert.equal(r.find(x=>x.id===15).error.code,-32602);
 for(const id of [16,17])assert.equal(r.find(x=>x.id===id).result.isError,true);
 assert.deepEqual(r.find(x=>x.id===18).result,{});
});
test('older protocol provides text content, and pre-initialized tools are blocked',()=>{
 const r=exchange([init('2025-03-26'),req(2,'tools/list'),initialized,call(3,'kr_korean_currency',{won:10000})]);
 assert.equal(r[0].result.protocolVersion,'2025-03-26');assert.equal(r[1].error.code,-32602);
 assert.equal(r[2].result.structuredContent,undefined);assert.equal(JSON.parse(r[2].result.content[0].text).koreanUnits,'1만원');
});
test('workflow calls, catalog search, guides and packs are local only',()=>{
 const r=exchange([init(),initialized,
  call(2,'kr_workflow_seller_review',json('examples/workflows/seller-review.json')),
  call(3,'kr_workflow_launch_review',json('examples/workflows/launch-review.json')),
  call(4,'kr_search_skills',{query:'ㄱㅇㅈㅂ',limit:30}),
  call(5,'kr_get_skill',{name:'kr-seller-profit'}),call(6,'kr_list_packs',{})]);
 assert.equal(r[1].result.structuredContent.products[0].scenario.profitBeforeTaxWon,75000);
 assert.equal(r[2].result.structuredContent.legalApproval,false);
 assert.ok(r[3].result.structuredContent.skills.some(s=>s.name==='kr-privacy-audit'));
 assert.equal(r[4].result.structuredContent.toolName,'kr_seller_profit');
 assert.ok(r[4].result.structuredContent.guide.includes('SKILL')||r[4].result.structuredContent.guide.includes('판매 마진'));
 assert.equal(r[5].result.structuredContent.packs.length,7);
 const names=toolDefinitions.map(x=>x.name);
 for(const forbidden of ['kr_business_status','kr_law_search','kr_public_holidays','kr_hwpx_document','audit_project','install','run_shell'])assert.ok(!names.includes(forbidden));
});
test('malformed, oversized, deeply nested, and prototype-key inputs fail without killing process',()=>{
 const deep='['.repeat(40)+'0'+']'.repeat(40);
 const initLine=JSON.stringify(init())+'\n'+JSON.stringify(initialized)+'\n';
 const raw=initLine+'{bad\n'+'x'.repeat(2*1024*1024+1)+'\n'+
 '{"jsonrpc":"2.0","id":30,"method":"tools/call","params":{"name":"kr_korean_currency","arguments":{"__proto__":{"polluted":true}}}}\n'+
 '{"jsonrpc":"2.0","id":31,"method":"tools/call","params":{"name":"kr_korean_currency","arguments":{"won":'+deep+'}}}\n'+
 JSON.stringify(call(32,'kr_korean_currency',{won:1000}))+'\n';
 const r=exchange(raw,{raw:true});
 assert.equal(r[1].error.code,-32700);assert.equal(r[2].error.code,-32600);
 assert.equal(r[3].error.code,-32600);assert.equal(r[4].error.code,-32600);assert.equal(r[5].result.isError,false);
});
test('tool error does not disclose supplied secret marker or raw exception',()=>{
 const r=exchange([init(),initialized,call(2,'kr_privacy_audit',{files:[{path:'../PRIVATE_MARKER',content:'SYNTHETIC_SECRET'}]})]);
 assert.equal(r[1].result.isError,true);assert.ok(!JSON.stringify(r[1]).includes('PRIVATE_MARKER'));assert.ok(!JSON.stringify(r[1]).includes('SYNTHETIC_SECRET'));
});
