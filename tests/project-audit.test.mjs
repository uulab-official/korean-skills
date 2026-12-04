import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {inspectProject,markdownReport} from '../skills/kr-privacy-audit/scripts/inspect-project.mjs';

function project(t){const dir=mkdtempSync(join(tmpdir(),'ks-audit-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return dir;}
test('project scan collects code evidence without echoing contents or reading skipped files',t=>{
 const p=project(t);mkdirSync(join(p,'src'));mkdirSync(join(p,'node_modules'));mkdirSync(join(p,'.git'));
 writeFileSync(join(p,'src','profile.ts'),'const email="SYNTHETIC_PRIVATE_VALUE";\nconsole.log(email);\nconst deleteAccount = () => true;\n');
 writeFileSync(join(p,'package.json'),'{"dependencies":{"posthog":"0.0.0"}}');
 writeFileSync(join(p,'.env'),'email=HIDDEN_ENV');
 writeFileSync(join(p,'node_modules','x.js'),'email=HIDDEN_MODULE');
 writeFileSync(join(p,'src','service-account.json'),'email=HIDDEN_KEY');
 writeFileSync(join(p,'src','big.ts'),'x'.repeat(160001));
 const a=inspectProject(p);
 assert.equal(a.coverage.filesScanned,2);
 assert.equal(a.coverage.skipped.oversized,1);
 assert.ok(a.coverage.skipped.excluded>=4);
 assert.ok(a.privacy.findings.some(f=>f.rule==='tracking-sdk'));
 assert.ok(a.areas.find(x=>x.key==='account-deletion').hints.length);
 assert.equal(a.areas.length,10);assert.ok(a.areas.every(x=>x.status==='unknown'));
 assert.equal(a.legalApproval,false);assert.equal(a.networkCalled,false);
 assert.ok(!JSON.stringify(a).includes('SYNTHETIC_PRIVATE_VALUE'));
 assert.ok(!JSON.stringify(a).includes('HIDDEN_'));
 assert.ok(!JSON.stringify(a).includes(p));
 const md=markdownReport(a);assert.ok(md.includes('자동 준법 판정이 아닙니다'));assert.ok(md.includes('src/profile.ts'));
 assert.equal(readFileSync(join(p,'src','profile.ts'),'utf8').includes('SYNTHETIC_PRIVATE_VALUE'),true);
});
test('empty projects remain review-required',t=>{
 const p=project(t);const a=inspectProject(p);assert.equal(a.coverage.filesScanned,0);assert.equal(a.state,'review-required');assert.equal(a.legalApproval,false);
});
test('file limit is explicit',t=>{
 const p=project(t);for(let i=0;i<201;i++)writeFileSync(join(p,'f'+String(i).padStart(3,'0')+'.js'),'const email=1;');
 const a=inspectProject(p);assert.equal(a.coverage.filesScanned,200);assert.equal(a.coverage.limited,true);
});
test('symlink and unsupported files excluded',t=>{
 const p=project(t);const outside=project(t);writeFileSync(join(outside,'target.js'),'const email=1;');
 writeFileSync(join(p,'binary.js'),Buffer.from([0,1,2]));
 try{symlinkSync(join(outside,'target.js'),join(p,'link.js'),'file');}catch(e){if(process.platform!=='win32')throw e;}
 const a=inspectProject(p);assert.equal(a.coverage.filesScanned,0);assert.equal(a.coverage.skipped.nonText,1);if(process.platform!=='win32')assert.equal(a.coverage.skipped.symlinkOrUnsafe,1);
});
test('CLI audit-project forwards result and supports Markdown',t=>{
 const p=project(t);writeFileSync(join(p,'app.ts'),'const email=1;');
 const cli=fileURLToPath(new URL('../scripts/ks.mjs',import.meta.url));const r=spawnSync(process.execPath,[cli,'audit-project',p],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).coverage.filesScanned,1);
 const md=spawnSync(process.execPath,[cli,'audit-project',p,'--markdown'],{encoding:'utf8'});assert.equal(md.status,0,md.stderr);assert.ok(md.stdout.startsWith('# 한국 서비스 출시'));
});
