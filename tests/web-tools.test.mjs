import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {generateFromRepository,browserConfigs} from '../scripts/generate-web-tools.mjs';
const root=new URL('../',import.meta.url),read=p=>readFileSync(new URL(p,root),'utf8'),json=p=>JSON.parse(read(p));
const source=read('apps/website/tools-engine.js'),context=vm.createContext({});
vm.runInContext(source,context,{timeout:3000});
const engine=context.KoreanSkillsWeb,plain=v=>JSON.parse(JSON.stringify(v));
const fixtures=['helpers','v02','v07','v12'].flatMap(n=>json('tests/fixtures/'+n+'.json'));
const catalog=json('catalog.json');
test('generated web engine is synchronized with original CLI and schemas',()=>{
 assert.equal(source.replace(/\r\n/g,'\n'),generateFromRepository());
 assert.equal(engine.version,catalog.version);
 assert.equal(engine.listTools().length,16);
 assert.equal(engine.listPacks().length,7);
});
test('every browser calculator reproduces the existing golden fixture',()=>{
 for(const config of browserConfigs){
  const f=fixtures.find(x=>x.skill===config.name);assert.ok(f,config.name);
  assert.deepEqual(plain(engine.execute(config.name,f.input)),f.expected,config.name);
  assert.throws(()=>engine.execute(config.name,f.invalid),undefined,config.name+' invalid');
  assert.throws(()=>engine.execute(config.name,{...f.input,unexpected:1}),undefined,config.name+' unknown field');
  for(const [key] of config.results)assert.ok(Object.hasOwn(f.expected,key),config.name+' result key '+key);
 }
});
test('tool lookup has no arbitrary execution and returned metadata is isolated',()=>{
 assert.throws(()=>engine.execute('__proto__',{}));
 assert.throws(()=>engine.execute('kr-business-status',{}));
 assert.throws(()=>engine.execute('kr-privacy-audit',{}));
 const a=engine.listTools();a[0].example.price=0;a[0].name='bad';assert.notEqual(engine.listTools()[0].name,'bad');assert.notEqual(engine.listTools()[0].example.price,0);
 assert.equal(vm.runInContext('typeof fetch',context),'undefined');
 assert.equal(vm.runInContext('typeof process',context),'undefined');
});
test('static page loads local assets, has CSP and no external scripts',()=>{
 const page=read('apps/website/tools.html');
 assert.ok(page.includes("connect-src 'none'"));assert.ok(page.includes("form-action 'none'"));
 assert.ok(page.includes('src="tools-engine.js"'));assert.ok(page.includes('src="tools-ui.js"'));
 assert.ok(!/<script[^>]+src=["']https?:/i.test(page));
 assert.ok(read('apps/website/index.html').includes('href="tools.html"'));
 assert.ok(!/\b(?:fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|innerHTML)\b/.test(read('apps/website/tools-ui.js')));
});

test('browser JSON boundary uses byte limits, shared tree limits and safe fixed diagnostics',()=>{
 assert.deepEqual(plain(engine.parseInput('{"won":10000}')),{won:10000});
 const valid='{"won":10000}';
 assert.deepEqual(plain(engine.parseInput(valid+' '.repeat(1000000-valid.length))),{won:10000});
 assert.throws(()=>engine.parseInput(valid+' '.repeat(1000001-valid.length)),/1,000,000/);
 assert.throws(()=>engine.parseInput('{"text":"'+'한'.repeat(333334)+'"}'),/1,000,000/);
 assert.throws(()=>engine.parseInput('{"text":"'+'😀'.repeat(250001)+'"}'),/1,000,000/);
 for(const value of ['[]','null','42','{"won":1e999}','{"__proto__":{"sentinel":true}}','{"x":{"constructor":true}}','{"x":'+'['.repeat(30)+'0'+']'.repeat(30)+'}']){
  assert.throws(()=>engine.parseInput(value),undefined,value.slice(0,80));
 }
 assert.throws(()=>engine.parseInput('{"PRIVATE-SENTINEL":'),e=>!e.message.includes('PRIVATE-SENTINEL'));
 assert.throws(()=>engine.execute('kr-korean-currency',{won:10000,extra:'한'.repeat(333334)}),/1,000,000/);
 assert.throws(()=>engine.execute('kr-korean-currency',JSON.parse('{"won":10000,"__proto__":{}}')));
 assert.throws(()=>engine.validateInput({x:Array(100000).fill(0)}));
});
test('form field representation accepts only schema-compatible supplied values',()=>{
 assert.equal(engine.editableField('kr-household-budget','savings',[]),true);
 assert.equal(engine.editableField('kr-household-budget','savings',null),false);
 assert.equal(engine.editableField('kr-household-budget','savings',[1.25]),false);
 assert.equal(engine.editableField('kr-seller-profit','rounding','half-up'),true);
 assert.equal(engine.editableField('kr-seller-profit','rounding','auto'),false);
 assert.equal(engine.editableField('kr-seller-profit','fixedCost',0),true);
 assert.equal(engine.editableField('kr-seller-profit','unknown',0),false);
 assert.equal(engine.editableField('kr-quotation','lines',[{kind:'sale',quantity:1,unitPrice:100,taxRateBps:1000,unknown:1}]),false);
});

test('HR and tax browser scenarios preserve legal and evidence limitations',()=>{
 const a=fixtures.find(f=>f.skill==='kr-annual-leave');
 const s=fixtures.find(f=>f.skill==='kr-severance-estimate');
 const t=fixtures.find(f=>f.skill==='kr-income-tax-prep');
 assert.equal(engine.execute(a.skill,a.input).balanceMinutes,6960);
 assert.equal(engine.execute(a.skill,a.input).statutoryEntitlementDetermined,false);
 for(const eligibility of ['unconfirmed','not-applicable']){
  const r=engine.execute(s.skill,{...s.input,eligibility});
  assert.equal(r.estimateBeforeTaxWon,null);assert.equal(r.legalEligibilityVerified,false);
 }
 const result=engine.execute(t.skill,t.input);
 assert.equal(result.businessRecordedNetWon,650000);assert.equal(result.taxableIncomeDetermined,false);
 assert.equal(result.filingPerformed,false);assert.equal(result.repeatedEvidence.length,1);
 assert.equal(engine.editableField(s.skill,'asOf','2026-12-04'),true);
 assert.equal(engine.editableField(s.skill,'basisRef',' invalid'),false);
 assert.throws(()=>engine.execute(s.skill,{...s.input,asOf:'2026-02-30'}));
 for(const c of browserConfigs.filter(c=>c.tables)){
  const expected=fixtures.find(f=>f.skill===c.name).expected;
  for(const spec of c.tables){
   const rows=spec.entries?Object.entries(expected[spec.source]).map(([kind,v])=>({kind,...v})):expected[spec.source];
   assert.ok(Array.isArray(rows));
   for(const row of rows)for(const [key] of spec.columns)assert.ok(Object.hasOwn(row,key),c.name+' '+key);
  }
 }
});

test('settlement, business days and brokerage retain input distinctions and limitations',()=>{
 const r=plain(engine.execute('kr-settlement-reconcile',{expected:[{orderId:'A',won:0},{orderId:'B',won:0}],transactions:[{transactionId:'T1',orderId:'A',won:100},{transactionId:'T2',orderId:'A',won:-100}]}));
 assert.deepEqual(r.rows,[{orderId:'A',expectedWon:0,actualWon:0,deltaWon:0,state:'matched'},{orderId:'B',expectedWon:0,actualWon:null,deltaWon:0,state:'missing'}]);
 assert.equal(r.unmatchedCount,1);
 const d=fixtures.find(f=>f.skill==='kr-business-days'),days=engine.execute(d.skill,d.input);
 assert.equal(days.workingDays,4);assert.equal(days.excludedOnWeekend,1);assert.equal(days.calendarCoverageVerified,false);assert.equal(days.legalDeadlineDetermined,false);
 assert.throws(()=>engine.execute(d.skill,{...d.input,excludedDates:['2026-01-01','2026-01-01']}));
 assert.throws(()=>engine.execute(d.skill,{...d.input,weekendIsoDays:[6,6]}));
 const b=fixtures.find(f=>f.skill==='kr-brokerage-fee'),{cap,...base}=b.input;
 for(const value of [null,0,1000000])assert.equal(engine.editableField(b.skill,'cap',value),true);
 assert.equal(engine.editableField(b.skill,'cap','null'),false);
 assert.equal(engine.execute(b.skill,base).upperLimitBeforeVat,1200000);
 assert.equal(engine.execute(b.skill,{...base,cap:null}).upperLimitBeforeVat,1200000);
 assert.equal(engine.execute(b.skill,{...base,cap:0}).upperLimitBeforeVat,0);
});

test('structured row editor supports all seven simple object arrays and preserves null, zero and omission',()=>{
 const ui=read('apps/website/tools-ui.js'),a=ui.indexOf(' const MAX_EDITOR_ROWS='),b=ui.indexOf(' function rowEditorError(',a);
 assert.ok(a>=0&&b>a);
 const edit=vm.runInNewContext(ui.slice(a,b)+"\n({canEditRows,parseEditorCell,MAX_EDITOR_ROWS});",{integer:(raw,label)=>{if(!/^-?\d+$/.test(raw.trim())||!Number.isSafeInteger(Number(raw)))throw new Error(label);return Number(raw);}});
 assert.equal(edit.MAX_EDITOR_ROWS,100);
 let count=0;
 for(const tool of engine.listTools())for(const [key,s] of Object.entries(tool.schema.properties)){
  if(s.type!=='array'||s.items?.type!=='object')continue;
  assert.equal(edit.canEditRows(s),true,tool.name+' '+key);count++;
  for(const row of tool.example[key]){
   const next={};
   for(const [name,prop] of Object.entries(s.items.properties)){
    const value=row[name],state=value===undefined?'omit':value===null?'null':'value';
    const parsed=edit.parseEditorCell(prop,value==null?'':String(value),state,s.items.required.includes(name),name);
    if(parsed!==undefined)next[name]=parsed;
   }
   assert.deepEqual(plain(next),plain(row));
  }
 }
 assert.equal(count,7);
 const s=engine.listTools().find(t=>t.name==='kr-income-tax-prep').schema.properties.records.items.properties.evidenceRef;
 assert.equal(edit.parseEditorCell(s,'','omit',false,'ref'),undefined);
 assert.equal(edit.parseEditorCell(s,'','null',false,'ref'),null);
 assert.equal(edit.parseEditorCell(s,'null','value',false,'ref'),'null');
 assert.throws(()=>edit.parseEditorCell(s,'','value',false,'ref'));
 const p={type:'integer',minimum:0,maximum:100};
 assert.equal(edit.parseEditorCell(p,'0',undefined,false,'amount'),0);
 assert.equal(edit.parseEditorCell(p,'',undefined,false,'amount'),undefined);
 for(const value of ['','-1','101','1.5','1e2'])assert.throws(()=>edit.parseEditorCell(p,value,undefined,true,'amount'));
 assert.equal(edit.canEditRows({type:'array',items:{type:'object',properties:{unknown:{type:'string'}}}}),false);
});

test('spreadsheet paste validates headers, quotes, row limits and typed cells atomically',()=>{
 const ui=read('apps/website/tools-ui.js'),a=ui.indexOf(' const MAX_EDITOR_ROWS='),b=ui.indexOf(' function rowEditorError(',a);
 const edit=vm.runInNewContext(ui.slice(a,b)+"\n({parseDelimited,importEditorRows});",{
  integer:(raw,label)=>{if(!/^-?\d+$/.test(raw.trim())||!Number.isSafeInteger(Number(raw)))throw new Error(label);return Number(raw);},
  labelOf:v=>({sale:'판매',return:'반품',income:'수입',expense:'지출',business:'사업'}[v]??v)
 });
 const tools=engine.listTools(),schema=(name,key)=>tools.find(t=>t.name===name).schema.properties[key];
 const q=schema('kr-quotation','lines'),t=schema('kr-income-tax-prep','records');
 const rows=edit.importEditorRows(q,'\uFEFF단가 (원)\t구분\t세율 (bps)\t수량\r\n1000\t판매\t1000\t2\r\n500\t반품\t0\t1\r\n','\t',100);
 assert.deepEqual(plain(rows),[{unitPrice:1000,kind:'sale',taxRateBps:1000,quantity:2},{unitPrice:500,kind:'return',taxRateBps:0,quantity:1}]);
 assert.equal(engine.execute('kr-quotation',{rounding:'half-up',lines:rows}).total,1700);
 assert.deepEqual(plain(edit.parseDelimited('a,b\r\n"a,b","a""b"\r\n',',',1)),[['a','b'],['a,b','a"b']]);
 const records=edit.importEditorRows(t,'ref,date,kind,scope,amountWon,evidenceRef\nR1,2026-01-01,income,business,-100,null\nR2,2026-01-02,expense,business,0,\n',',',100);
 assert.equal(records[0].evidenceRef,'null');assert.equal(Object.hasOwn(records[1],'evidenceRef'),false);assert.equal(records[1].amountWon,0);
 const header='kind,quantity,unitPrice,taxRateBps';
 for(const bad of [
  '',header,header+'\n',header+'\nsale,1,1',header+'\nsale,1,1,0,extra',
  'kind,quantity,unitPrice,rate\nsale,1,1,0','kind,quantity,unitPrice,구분\nsale,1,1,sale',
  header+'\nsale,0,1,0',header+'\nsale,1,=1,0',header+'\nsale,1,1000,10%',
  header+'\nsale,1,"1"oops,0',header+'\nsale,1,"1,0',header+'\n,,,',
  header+'\nsale,1,1,0\n\n',header+'\nsale,1,1,0\nsale,1,1,0',
  header+'\nsale,1,1,0\u0000',header+'\n'+'x'.repeat(128001)
 ])assert.throws(()=>edit.importEditorRows(q,bad,',',1));
 assert.throws(()=>edit.importEditorRows(q,header+'\nsale,1,"1\n2",0',',',100));
 assert.throws(()=>edit.importEditorRows(q,header+'\nsale,1,1,0',',',0));
 assert.equal(edit.importEditorRows(q,header+'\n'+Array(100).fill('sale,1,1,0').join('\n'),',',100).length,100);
});

test('header-only editor templates round-trip all supported schemas without user data',()=>{
 const ui=read('apps/website/tools-ui.js'),a=ui.indexOf(' const MAX_EDITOR_ROWS='),b=ui.indexOf(' function rowEditorError(',a);
 const edit=vm.runInNewContext(ui.slice(a,b)+"\n({editorTemplate,parseDelimited});",{});
 let count=0;
 for(const tool of engine.listTools())for(const s of Object.values(tool.schema.properties)){
  if(s.type!=='array'||s.items?.type!=='object')continue;
  const keys=Object.keys(s.items.properties);
  const tsv=edit.editorTemplate(s,'\t'),csv=edit.editorTemplate(s,',');
  assert.equal(tsv,keys.join('\t'));assert.ok(csv.startsWith('\uFEFF')&&csv.endsWith('\r\n'));
  for(const [header,separator,joiner] of [[tsv,'\t','\n'],[csv,',','']]){
   const parsed=edit.parseDelimited(header+joiner+keys.map(()=> 'x').join(separator),separator,1);
   assert.deepEqual(plain(parsed[0]),keys);
   assert.equal(parsed.length,2);
  }
  assert.throws(()=>edit.parseDelimited(csv,',',100));
  count++;
 }
 assert.equal(count,7);
 assert.throws(()=>edit.editorTemplate({type:'string'},','));
 assert.throws(()=>edit.editorTemplate(engine.listTools().find(t=>t.name==='kr-quotation').schema.properties.lines,';'));
 const html=read('apps/website/tools.html');
 assert.match(html,/id="row-editor-download-template"/);
 assert.match(html,/id="row-editor-copy-header"/);
 assert.doesNotMatch(html,/<textarea id="row-editor-paste"[^>]*maxlength/i);
});

test('local CSV/TSV reader accepts strict UTF-8 and bounds both file bytes and decoded text',async()=>{
 const ui=read('apps/website/tools-ui.js'),a=ui.indexOf(' const MAX_EDITOR_ROWS='),b=ui.indexOf(' function rowEditorError(',a);
 const edit=vm.runInNewContext(ui.slice(a,b)+"\n({readEditorFile,MAX_EDITOR_FILE_BYTES,MAX_PASTE_CHARS,parseDelimited});",{TextDecoder});
 const file=(name,parts)=>new File(parts,name);
 assert.equal(edit.MAX_EDITOR_FILE_BYTES,384003);
 const csv=await edit.readEditorFile(file('sample.CSV',['\uFEFFref,date\r\n한글,2026-01-01\r\n']));
 assert.equal(csv.format,'csv');
 assert.equal(csv.text,'ref,date\r\n한글,2026-01-01\r\n');
 assert.deepEqual(plain(edit.parseDelimited(csv.text,',',1)),[['ref','date'],['한글','2026-01-01']]);
 const tsv=await edit.readEditorFile(file('sample.tsv',['a\tb\n1\t😀']));
 assert.equal(tsv.format,'tsv');assert.equal(tsv.text,'a\tb\n1\t😀');
 assert.equal((await edit.readEditorFile(file('max.csv',['한'.repeat(edit.MAX_PASTE_CHARS)]))).text.length,edit.MAX_PASTE_CHARS);
 for(const value of [
  file('no.xlsx',['a,b']),file('fake.csv.exe',['a,b']),file('empty.csv',[]),
  file('bom-only.csv',['\uFEFF']),file('invalid.csv',[new Uint8Array([0xc3,0x28])]),
  file('utf16.csv',[new Uint8Array([0xff,0xfe,0x61,0])]),file('nul.tsv',['a\0b']),
  file('too-many-chars.csv',['x'.repeat(edit.MAX_PASTE_CHARS+1)]),
  file('too-many-bytes.csv',[new Uint8Array(edit.MAX_EDITOR_FILE_BYTES+1)])
 ])await assert.rejects(()=>edit.readEditorFile(value));
 let fileReadAttempted=false;
 await assert.rejects(()=>edit.readEditorFile({name:'big.csv',size:edit.MAX_EDITOR_FILE_BYTES+1,arrayBuffer(){fileReadAttempted=true;throw new Error();}}));
 assert.equal(fileReadAttempted,false,'reject before reading');
 await assert.rejects(()=>edit.readEditorFile({name:'mismatch.csv',size:1,arrayBuffer:async()=>new Uint8Array([65,66]).buffer}));
 await assert.rejects(()=>edit.readEditorFile({name:'failed.csv',size:1,arrayBuffer:async()=>{throw new Error('private local path');}}),e=>!e.message.includes('private local path'));
 const html=read('apps/website/tools.html');
 assert.match(html,/type="file" id="row-editor-file"/);
 assert.match(html,/id="row-editor-file-load"[^>]*disabled/);
});
