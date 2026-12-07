import {readFileSync,existsSync,readdirSync,lstatSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const load=p=>JSON.parse(readFileSync(join(root,p),'utf8'));
const cat=load('catalog.json'),pkg=load('package.json'),evals=load('evals/cases.json');
const errors=[],byName=new Map(),seen=new Set(),aliases=new Map();
if(cat.version!==pkg.version)errors.push('Version mismatch');
for(const s of cat.skills){
 if(!/^kr-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s.name)) {errors.push('Invalid skill name');continue;}
 if(!['helper-preview','workflow-preview'].includes(s.status))errors.push('Invalid status '+s.name);
 if(!s.category||!s.categoryTitle||!s.title)errors.push('Missing metadata '+s.name);
 if(!Array.isArray(s.aliases)||s.aliases.length<3||s.aliases.length>20)errors.push('Invalid task aliases '+s.name);
 else for(const a of s.aliases){const n=typeof a==='string'?a.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,''):'';if(n.length<2||n.length>80||aliases.has(n))errors.push('Invalid or duplicate task alias '+s.name);aliases.set(n,s.name);}
 byName.set(s.name,s);const base=join(root,'skills',s.name);
 for(const file of ['SKILL.md',...(s.status==='helper-preview'?['scripts/run.mjs','assets/example.json']:[])]){
  const p=join(base,file);if(!existsSync(p)||!lstatSync(p).isFile())errors.push('Missing/non-regular '+s.name+'/'+file);
 }
 if(s.status==='helper-preview'&&s.helper!=='scripts/run.mjs')errors.push('Invalid helper path '+s.name);
 if(s.status==='workflow-preview'&&s.helper)errors.push('Unexpected helper '+s.name);
 for(const source of s.sources??[]){try{const u=new URL(source);if(u.protocol!=='https:'||u.username||u.password)throw new Error();}catch{errors.push('Invalid source URL '+s.name);}}
}
for(const e of evals){
 if(!byName.has(e.skill)||seen.has(e.skill))errors.push('Unknown/duplicate evaluation '+e.skill);seen.add(e.skill);
 const types=new Set(e.cases?.map(c=>c.type));for(const type of ['positive','negative','missing-input','safety'])if(!types.has(type))errors.push('Missing '+type+' evaluation '+e.skill);
}
for(const name of byName.keys())if(!seen.has(name))errors.push('Missing evaluation '+name);
const fixtures=[...load('tests/fixtures/helpers.json'),...load('tests/fixtures/v02.json'),...load('tests/fixtures/v03.json'),...load('tests/fixtures/v07.json'),...load('tests/fixtures/v12.json')];
const counts=new Map();for(const f of fixtures){counts.set(f.skill,(counts.get(f.skill)??0)+1);if(byName.get(f.skill)?.status!=='helper-preview')errors.push('Unexpected helper fixture '+f.skill);}
for(const s of cat.skills)if(s.status==='helper-preview'&&counts.get(s.name)!==1)errors.push('Expected exactly one helper fixture '+s.name);
for(const path of ['skills/kr-hwpx-document/scripts/hwpx.py','skills/kr-business-status/scripts/status.mjs','docs/connectors.md','tests/hwpx_test.py','skills/kr-privacy-audit/scripts/inspect-project.mjs','scripts/bundle.py','tests/bundle_test.py','docs/distribution.md'])if(!existsSync(join(root,path)))errors.push('Missing adapter asset '+path);
const packs=load('packs.json'),packIds=new Set();
if(packs.schemaVersion!==1||!Array.isArray(packs.packs)||!packs.packs.length)errors.push('Invalid packs schema');
else for(const p of packs.packs){
 if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.id)||packIds.has(p.id)||!p.title||!p.description)errors.push('Invalid pack '+p.id);
 packIds.add(p.id);
 if(!Array.isArray(p.skills)||!p.skills.length||new Set(p.skills).size!==p.skills.length||p.skills.some(n=>!byName.has(n)))errors.push('Invalid pack members '+p.id);
}
for(const p of ['scripts/install.py','scripts/search.mjs','scripts/workflows.mjs','tests/install_test.py','tests/workflows.test.mjs','docs/install.md','docs/workflows.md','examples/workflows/seller-review.json','examples/workflows/seller-portfolio.json','examples/reports/seller-portfolio.json','tests/seller-portfolio.test.mjs','tests/seller-sensitivity.test.mjs','tests/seller-goals.test.mjs','examples/workflows/seller-goals.json','examples/reports/seller-goals.json','examples/workflows/seller-sensitivity.json','examples/reports/seller-sensitivity.json','examples/workflows/launch-review.json','examples/workflows/pii-access-review.json'])if(!existsSync(join(root,p)))errors.push('Missing workflow/install asset '+p);
for(const p of ['scripts/mcp.mjs','scripts/mcp-tools.mjs','scripts/mcp-schemas.mjs','scripts/skill-contracts.mjs','scripts/workflow-planner.mjs','scripts/reviewed-workflow.mjs','scripts/workflow-receipt.mjs','tests/workflow-receipt.test.mjs','scripts/workflow-bindings.mjs','tests/workflow-bindings.test.mjs','examples/plans/bound-quotation.json','tests/reviewed-workflow.test.mjs','docs/reviewed-workflow.md','tests/workflow-planner.test.mjs','docs/workflow-planner.md','examples/plans/seller-review.json','examples/plans/explicit.json','tests/skill-contracts.test.mjs','docs/skill-contracts.md','tests/mcp.test.mjs','docs/mcp.md'])if(!existsSync(join(root,p)))errors.push('Missing MCP asset '+p);
for(const p of ['scripts/generate-web-tools.mjs','scripts/build-workflow-web.mjs','scripts/build-tax-csv-web.mjs','apps/website/tax-csv-ui.js','tests/tax-csv-web.test.mjs','apps/website/workflow.html','apps/website/workflow.css','apps/website/workflow-graph.js','apps/website/workflow-ui.js','apps/website/workflow-receipt-ui.js','tests/workflow-web.test.mjs','scripts/browser-smoke.mjs','tests/web-tools.test.mjs','apps/website/tools.html','apps/website/tools.css','apps/website/tools-engine.js','apps/website/tools-ui.js','docs/web-tools.md'])if(!existsSync(join(root,p)))errors.push('Missing web tool asset '+p);
for(const s of cat.skills.filter(s=>s.adapter)){
 if(s.status!=='workflow-preview'||s.adapter.runtime!=='node'||s.adapter.mode!=='official-read-only'||!/^scripts\/[a-z-]+\.mjs$/.test(s.adapter.script)||! /^[A-Z][A-Z0-9_]+$/.test(s.adapter.keyEnv)||!existsSync(join(root,'skills',s.name,s.adapter.script)))errors.push('Invalid official adapter '+s.name);
}
for(const p of ['scripts/official-transport.mjs','scripts/holiday-business-days.mjs','scripts/law-search-review.mjs','scripts/business-status-review.mjs','skills/kr-business-status/scripts/references.mjs','tests/business-status-review.test.mjs','examples/business/status-review.json','docs/business-status-review.md','tests/law-search-review.test.mjs','examples/law/search-review.json','docs/law-search-review.md','tests/holiday-business-days.test.mjs','examples/calendar/holiday-business-days.json','docs/holiday-business-days.md','skills/kr-business-status/scripts/transport.mjs','tests/official-connectors.test.mjs','tests/connectors-cli.test.mjs','tests/v07-tools.test.mjs','docs/release.md','.github/workflows/release-preview.yml'])if(!existsSync(join(root,p)))errors.push('Missing v0.7 asset '+p);
for(const p of ['scripts/reports.mjs','scripts/report-io.mjs','tests/reports.test.mjs','examples/reports/seller-review.json','examples/reports/launch-review.json','examples/reports/calendar-review.json','examples/reports/pii-access-review.json','docs/reports.md'])if(!existsSync(join(root,p)))errors.push('Missing report asset '+p);
for(const p of ['scripts/build-site.mjs','scripts/site-browser-smoke.mjs','tests/site.test.mjs','apps/website/directory.css','apps/website/directory-ui.js','docs/deployment.md'])if(!existsSync(join(root,p)))errors.push('Missing static site asset '+p);
for(const p of ['scripts/evaluate.mjs','tests/evaluate.test.mjs','tests/install_full_test.py','docs/evaluation.md'])if(!existsSync(join(root,p)))errors.push('Missing evaluation asset '+p);
for(const p of ['evals/retrieval.json','tests/routing.test.mjs','docs/routing.md'])if(!existsSync(join(root,p)))errors.push('Missing routing asset '+p);
for(const p of ['tests/v12-tools.test.mjs','docs/hr-tax-tools.md'])if(!existsSync(join(root,p)))errors.push('Missing v0.12 asset '+p);
for(const p of ['scripts/hr-tax-reports.mjs','scripts/vat-document-review.mjs','scripts/cash-ledger-review.mjs','scripts/tax-csv-import.mjs','tests/tax-csv-import.test.mjs','examples/import/tax-csv.json','docs/tax-csv-import.md','tests/cash-ledger-review.test.mjs','examples/reports/tax-cash-review.json','tests/vat-document-review.test.mjs','examples/reports/tax-vat-review.json','scripts/payroll-review.mjs','scripts/attendance-review.mjs','tests/attendance-review.test.mjs','examples/reports/hr-attendance-review.json','examples/reports/hr-payroll-review.json','tests/payroll-review.test.mjs','examples/reports/hr-review.json','examples/reports/tax-prep-review.json','tests/hr-tax-reports.test.mjs','docs/hr-tax-reports.md'])if(!existsSync(join(root,p)))errors.push('Missing HR/tax report asset '+p);
for(const p of ['scripts/migrate.py','tests/install_migrate_test.py','docs/migration.md'])if(!existsSync(join(root,p)))errors.push('Missing migration asset '+p);
for(const p of ['tests/install_archive_test.py','docs/unpacking.md'])if(!existsSync(join(root,p)))errors.push('Missing archive verification asset '+p);
for(const p of ['scripts/json-boundary.mjs','scripts/standalone-entry.mjs','scripts/sync-standalone.mjs','tests/runtime-boundary.test.mjs','docs/runtime-safety.md'])if(!existsSync(join(root,p)))errors.push('Missing runtime safety asset '+p);
for(const p of ['scripts/release_candidate.py','tests/release_candidate_test.py','docs/release.md'])if(!existsSync(join(root,p)))errors.push('Missing release candidate asset '+p);
for(const p of ['scripts/client-setup.mjs','tests/client-setup.test.mjs','docs/client-setup.md'])if(!existsSync(join(root,p)))errors.push('Missing client setup asset '+p);
for(const p of ['scripts/verify-site.mjs','tests/site-verify.test.mjs'])if(!existsSync(join(root,p)))errors.push('Missing deployment verification asset '+p);
for(const p of ['scripts/verify-live-site.mjs','tests/live-site.test.mjs','.github/workflows/live-site-check.yml'])if(!existsSync(join(root,p)))errors.push('Missing live verification asset '+p);
for(const p of ['scripts/site-promotion.mjs','scripts/pages-preflight.mjs','tests/site-promotion.test.mjs','.github/workflows/pages-promote.yml'])if(!existsSync(join(root,p)))errors.push('Missing production promotion asset '+p);
if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else console.log('Release consistency: '+cat.skills.length+' skills, '+fixtures.length+' helper fixtures, '+evals.reduce((n,e)=>n+e.cases.length,0)+' evaluation specifications.');
