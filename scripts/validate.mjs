import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
export function validate(entries,read,actual){
 const errors=[],names=new Set();
 for(const s of entries){
  if(!/^kr-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s.name)||s.name.length>64)errors.push(`Invalid name: ${s.name}`);
  if(names.has(s.name))errors.push(`Duplicate: ${s.name}`);names.add(s.name);
  const md=read(s.name);
  if(typeof md!=="string"){errors.push(`Missing: ${s.name}`);continue;}
  const m=/^---\n([\s\S]*?)\n---\n/.exec(md);
  if(!m||!m[1].split("\n").includes(`name: ${s.name}`))errors.push(`Invalid frontmatter: ${s.name}`);
  const line=m?.[1].split("\n").find(x=>x.startsWith("description: "));
  try{const d=JSON.parse(line?.slice(13));if(d!==s.description||!d||d.length>1024)throw new Error("description");}catch{errors.push(`Invalid description: ${s.name}`);}
  for(const h of ["입력","수행 절차","공식 확인 시작점","결과물","검증 및 예외"])if(!md.includes(`## ${h}\n`))errors.push(`Missing ${h}: ${s.name}`);
  if(!Array.isArray(s.sources)||s.sources.length===0||s.sources.some(x=>!x.startsWith("https://")))errors.push(`Invalid sources: ${s.name}`);
  if(md.split("\n").length>500)errors.push(`Too long: ${s.name}`);
 }
 for(const name of actual)if(!names.has(name))errors.push(`Unlisted skill: ${name}`);
 for(const name of names)if(!actual.includes(name))errors.push(`Missing folder: ${name}`);
 return errors;
}
const catalog=JSON.parse(readFileSync(join(root,'catalog.json'),'utf8'));
const folders=readdirSync(join(root,'skills'),{withFileTypes:true}).filter(x=>x.isDirectory()).map(x=>x.name);
const errors=validate(catalog.skills,name=>{const p=join(root,'skills',name,'SKILL.md');return existsSync(p)?readFileSync(p,'utf8'):null;},folders);
if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else{console.log('Validated '+catalog.skills.length+' skills.');}
