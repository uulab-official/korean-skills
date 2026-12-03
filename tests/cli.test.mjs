import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const path=fileURLToPath(new URL('scripts/ks.mjs',root));
const catalog=JSON.parse(readFileSync(new URL('catalog.json',root),'utf8'));
function cli(args,input){return spawnSync(process.execPath,[path,...args],{input,encoding:'utf8',maxBuffer:4*1024*1024});}
test('list helper filter matches catalog',()=>{const r=cli(['list','--helpers','--json']);assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).length,catalog.skills.filter(s=>s.status==='helper-preview').length);});
test('Korean search finds consent skill',()=>{const r=cli(['search','동의 이력','--json']);assert.equal(r.status,0,r.stderr);assert.ok(JSON.parse(r.stdout).some(s=>s.name==='kr-consent-history'));});
test('install command is text only',()=>{const r=cli(['install-command','kr-service-launch']);assert.equal(r.status,0);assert.equal(r.stdout.trim(),'npx skills add uulab-official/korean-skills --skill kr-service-launch');});
test('unknown skill and path traversal rejected',()=>{for(const name of ['../../package.json','not-a-skill'])assert.notEqual(cli(['run',name],'{}').status,0);});
test('workflow-only skill cannot execute',()=>{assert.notEqual(cli(['run','kr-contract-review'],'{}').status,0);});
test('example can execute through CLI',()=>{const ex=cli(['example','kr-korean-currency']);assert.equal(ex.status,0);const result=cli(['run','kr-korean-currency'],ex.stdout);assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).koreanUnits,'1억 2345만 6789원');});
test('invalid input returns nonzero without stdout',()=>{const r=cli(['run','kr-korean-currency'],'{"won":0.1}');assert.notEqual(r.status,0);assert.equal(r.stdout,'');});
test('unknown CLI option rejected',()=>assert.notEqual(cli(['list','--unknown']).status,0));
test('generated catalog and site are synchronized',()=>{const r=spawnSync(process.execPath,[fileURLToPath(new URL('scripts/generate-catalog.mjs',root)),'--check'],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);});
