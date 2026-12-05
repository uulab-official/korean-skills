// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {run} from '../skills/kr-korean-csv/scripts/run.mjs';
import {csv} from '../scripts/reports.mjs';
import {invoke} from '../scripts/mcp-tools.mjs';
const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const quote=v=>'"'+v.replace(/"/g,'""')+'"';
const danger=['=1+1','+1','-1','@SUM(1)','＝1','＋1','－1','＠SUM(1)','﹣1','⁺1',' \ttext',' \rtext','\uFEFF\ntext','\u200B=1','\u2060＋1','　＠SUM(1)'];
const safe=['한글 상품','상품 001','A-1','1+1',"'=1+1",'😀','일반\n줄바꿈',''];
const text='value\r\n'+[...danger,...safe].map(quote).join('\r\n')+'\r\n';
const expectedRisk=danger.map((_,i)=>({row:i+2,column:1}));
test('CSV flags conservative Unicode formula candidates while preserving every source cell',()=>{
 const r=run({text});
 assert.deepEqual(r.rows,[...danger,...safe].map(v=>[v]));
 assert.deepEqual(r.formulaRisk,expectedRisk);
 assert.equal(r.valuesEvaluated,false);
 assert.deepEqual(run({text:'＝헤더,안전\r\n"첫줄\r\n둘째줄",\u200B@x'}).formulaRisk,[{row:1,column:1},{row:2,column:2}]);
});
test('standalone CLI and MCP produce exactly the same CSV risk coordinates',()=>{
 const p=spawnSync(process.execPath,[fileURLToPath(new URL('skills/kr-korean-csv/scripts/run.mjs',root))],{input:JSON.stringify({text}),encoding:'utf8',timeout:10000});
 assert.equal(p.status,0,p.stderr);
 assert.deepEqual(JSON.parse(p.stdout),run({text}));
 assert.deepEqual(invoke('kr_korean_csv',{text}),run({text}));
});
test('CSV rejects NUL, lone surrogates, unknown fields and duplicate normalized headers',()=>{
 for(const input of [{text:'a\nx\u0000'},{text:'a\n\uD800'},{text:'a\n\uDC00'},{text:'a\nx',extra:true},{text:'가,가\nx,y'}]){
  assert.throws(()=>run(input));
  const p=spawnSync(process.execPath,[fileURLToPath(new URL('skills/kr-korean-csv/scripts/run.mjs',root))],{input:JSON.stringify(input),encoding:'utf8',timeout:10000});
  assert.notEqual(p.status,0);assert.equal(p.stdout,'');
 }
 assert.deepEqual(run({text:'a\n😀'}).rows,[['😀']]);
});
test('standalone, report and browser use the same formula-risk predicate',()=>{
 const paths=['skills/kr-korean-csv/scripts/run.mjs','scripts/reports.mjs','apps/website/tools-ui.js'];
 const source=paths.map(read);
 const extract=s=>s.match(/function csvFormulaRisk\(value\)\{[\s\S]*?\n\s*\}/)[0].split('\n').map(x=>x.trim()).join('\n');
 assert.equal(extract(source[0]),extract(source[1]));assert.equal(extract(source[0]),extract(source[2]));
 // Execute the browser's shipped pure serializer without DOM or downloads.
 const start=source[2].indexOf(' function csvFormulaRisk('),end=source[2].indexOf(' function csvHeader(',start);
 assert.ok(start>=0&&end>start);
 const browserCell=vm.runInNewContext(source[2].slice(start,end)+'\ncsvCell;');
 for(const v of danger){const expected=quote("'"+v);assert.equal(browserCell(v),expected);assert.equal(csv([[v]]),'\uFEFF'+expected+'\r\n');}
 for(const v of safe){assert.equal(browserCell(v),quote(v));assert.equal(csv([[v]]),'\uFEFF'+quote(v)+'\r\n');}
 for(const v of [-100,0,1234,null]){const expected=quote(v===null?'':String(v));assert.equal(browserCell(v),expected);assert.equal(csv([[v]]),'\uFEFF'+expected+'\r\n');}
});
