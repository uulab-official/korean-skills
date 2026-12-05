import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createSite,writeSite} from '../scripts/build-site.mjs';
import {verifySite} from '../scripts/verify-site.mjs';
const base='https://example.com/korean-skills/';
function setup(t,baseUrl){
 const tmp=mkdtempSync(join(tmpdir(),'ks-site-verify-'));t.after(()=>rmSync(tmp,{recursive:true,force:true}));
 const dir=join(tmp,'site');writeSite(dir,createSite({baseUrl}));return dir;
}
test('preview and explicit production builds match trusted source byte for byte',t=>{
 const a=setup(t),b=setup(t,base);
 const x=verifySite(a),y=verifySite(b,{expectedBase:base});
 assert.equal(x.pages,91);assert.equal(x.indexingEnabled,false);assert.equal(y.indexingEnabled,true);assert.equal(y.rebuildMatched,true);assert.equal(y.liveDeploymentVerified,false);
 assert.throws(()=>verifySite(a,{expectedBase:base}));
});
test('extra, missing and tampered files are rejected',t=>{
 const dir=setup(t),path=join(dir,'index.html'),original=readFileSync(path);
 writeFileSync(path,'changed');assert.throws(()=>verifySite(dir));writeFileSync(path,original);
 writeFileSync(join(dir,'unexpected.txt'),'x');assert.throws(()=>verifySite(dir));rmSync(join(dir,'unexpected.txt'));
 rmSync(path);assert.throws(()=>verifySite(dir));
});
test('rewritten unsigned manifest is not sufficient for source rebuild match',t=>{
 const dir=setup(t,base),file=join(dir,'index.html'),m=join(dir,'site-manifest.json');
 const modified=Buffer.from('changed');writeFileSync(file,modified);
 const manifest=JSON.parse(readFileSync(m,'utf8')),row=manifest.files.find(x=>x.path==='index.html');
 row.bytes=modified.length;row.sha256=createHash('sha256').update(modified).digest('hex');
 writeFileSync(m,JSON.stringify(manifest));
 assert.equal(verifySite(dir,{rebuild:false}).integrityVerified,true);
 assert.throws(()=>verifySite(dir),/rebuild differs/);
});
test('invalid manifest paths, duplicates and unsafe names are rejected',t=>{
 const dir=setup(t),path=join(dir,'site-manifest.json'),original=JSON.parse(readFileSync(path,'utf8'));
 for(const name of ['../secret','/absolute','assets/CON.txt','x\\y','index.html']){
  const m=structuredClone(original);m.files.push({...m.files[0],path:name});
  writeFileSync(path,JSON.stringify(m));assert.throws(()=>verifySite(dir));
 }
});
