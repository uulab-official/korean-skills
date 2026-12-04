// SPDX-License-Identifier: Apache-2.0
// Read-only lexical evidence collection for a user-selected, trusted local project.
import {readdirSync,lstatSync,realpathSync,openSync,readSync,closeSync,fstatSync,constants} from 'node:fs';
import {resolve,relative,join,extname,sep,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {run as audit} from './run.mjs';

const LIMITS=Object.freeze({files:200,fileBytes:160000,totalBytes:800000,entries:10000,depth:12});
const SKIP_DIR=new Set(['node_modules','vendor','dist','build','coverage','out','Pods','DerivedData','__pycache__','fixtures','secrets','credentials','private','uploads','logs','backups','certs','certificates']);
const EXT=new Set(['.ts','.tsx','.js','.jsx','.mjs','.cjs','.vue','.svelte','.swift','.kt','.java','.py','.go','.rs','.php','.sql','.prisma','.graphql']);
const CONFIG=new Set(['package.json','app.json','AndroidManifest.xml','Info.plist']);
const LAUNCH_RULES=[
 ['privacy-notice',/\bprivacy[-_ ]?(?:policy|notice)\b|개인정보처리방침/i],
 ['terms',/\bterms[-_ ]?(?:of[-_ ]?service|of[-_ ]?use|and[-_ ]?conditions)\b|이용약관/i],
 ['consent',/\b(?:consent|optIn|optOut|withdrawConsent)\b|동의철회|개인정보\s*동의/i],
 ['account-deletion',/\b(?:deleteAccount|deleteUser|accountDeletion|removeAccount)\b|회원탈퇴/i],
 ['retention',/\b(?:retentionPeriod|retentionDays|expiresAt|purgeExpired)\b|보유기간|파기/i],
 ['payment-refund',/\b(?:refund|RevenueCat|react-native-purchases|paymentIntent|TossPayments|PortOne|in-app-purchase)\b|환불/i],
 ['accessibility',/\b(?:accessibilityLabel|accessibilityRole|aria-label|aria-describedby|accessibilityHint)\b/i],
 ['security',/\b(?:authorize|authorization|permission|csrf|rateLimit|verifyToken)\b/i],
 ['store-review',/\b(?:expo-tracking-transparency|requestTrackingPermissionsAsync|app-store|play-store)\b/i]
];
function inside(base,target){const rel=relative(base,target);return rel!==''&&!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep);}
function safeSegment(name){return /^[A-Za-z0-9_.-]+$/.test(name)&&!name.startsWith('.')&&name!=='.'&&name!=='..';}
function sensitiveName(name){return /(?:^|[._-])(?:secret|secrets|credential|credentials|password|passwd|token|tokens|private[-_]?key|keystore|service[-_]?account)(?:[._-]|$)/i.test(name);}
function eligible(name){return !sensitiveName(name)&&(EXT.has(extname(name).toLowerCase())||CONFIG.has(name));}
function readBounded(path,root,budget){
 const real=realpathSync(path);if(!inside(root,real)||real!==path)return {skip:'symlinkOrUnsafe'};
 let fd;try{
  fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
  const stat=fstatSync(fd);if(!stat.isFile())return {skip:'symlinkOrUnsafe'};
  const current=lstatSync(path);if(current.isSymbolicLink()||!current.isFile()||current.dev!==stat.dev||current.ino!==stat.ino||realpathSync(path)!==real)return {skip:'symlinkOrUnsafe'};
  if(stat.size>LIMITS.fileBytes)return {skip:'oversized'};
  if(stat.size>budget)return {skip:'budget'};
  const cap=Math.min(LIMITS.fileBytes,budget),buf=Buffer.alloc(cap+1);let used=0;
  while(used<buf.length){const n=readSync(fd,buf,used,buf.length-used,null);if(n===0)break;used+=n;}
  if(used>cap)return {skip:'budget'};
  const bytes=buf.subarray(0,used);if(bytes.includes(0))return {skip:'nonText'};
  let content;try{content=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return {skip:'nonText'};}
  return {content,bytes:used};
 }finally{if(fd!==undefined)closeSync(fd);}
}

export function inspectProject(input){
 if(typeof input!=='string'||!input.trim())throw new Error('Explicit project directory required');
 const root=realpathSync(resolve(input));if(!lstatSync(root).isDirectory())throw new Error('Project directory required');
 // Avoid accidental whole-drive scans.
 if(root===resolve(root, '..'))throw new Error('Filesystem root is not a project');
 const files=[],launch=new Map(LAUNCH_RULES.map(([k])=>[k,[]]));
 const skipped={excluded:0,symlinkOrUnsafe:0,unsupportedPath:0,oversized:0,nonText:0,unreadable:0,budget:0,depth:0};
 let entries=0,totalBytes=0,limited=false;
 function walk(dir,depth){
  if(depth>LIMITS.depth){skipped.depth++;limited=true;return;}
  let names;
  try{names=readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);}catch{skipped.unreadable++;return;}
  for(const entry of names){
   if(entries>=LIMITS.entries||files.length>=LIMITS.files||totalBytes>=LIMITS.totalBytes){limited=true;return;}
   entries++;
   const name=entry.name,path=join(dir,name);
   if(!safeSegment(name)){if(name.startsWith('.'))skipped.excluded++;else skipped.unsupportedPath++;continue;}
   if(entry.isSymbolicLink()){skipped.symlinkOrUnsafe++;continue;}
   if(entry.isDirectory()){
    if(SKIP_DIR.has(name)||sensitiveName(name)){skipped.excluded++;continue;}
    try{if(realpathSync(path)!==path||!inside(root,path)){skipped.symlinkOrUnsafe++;continue;}}catch{skipped.unreadable++;continue;}
    walk(path,depth+1);continue;
   }
   if(!entry.isFile()){skipped.symlinkOrUnsafe++;continue;}
   if(!eligible(name)){skipped.excluded++;continue;}
   const label=relative(root,path).split(sep).join('/');
   if(label.length>200){skipped.unsupportedPath++;continue;}
   try{
    const result=readBounded(path,root,LIMITS.totalBytes-totalBytes);
    if(result.skip){skipped[result.skip]++;if(result.skip==='budget')limited=true;continue;}
    totalBytes+=result.bytes;files.push({path:label,content:result.content});
    const lines=result.content.split(/\r\n|\n|\r/);
    for(let i=0;i<lines.length;i++)for(const [rule,pattern] of LAUNCH_RULES){
     const found=launch.get(rule);if(found.length<30&&pattern.test(lines[i]))found.push({path:label,line:i+1});
    }
   }catch{skipped.unreadable++;}
  }
 }
 walk(root,0);
 const privacy=files.length?audit({files}):{mode:'lexical-hints-only',filesScanned:0,scannedLines:0,matchedHints:0,truncated:false,findings:[],reviewRequired:true};
 const areas=[{key:'data-inventory',status:'unknown',hints:privacy.findings.filter(f=>['contact-field','sensitive-identifier-field','tracking-sdk','external-transfer-hint','storage-hint'].includes(f.rule)).slice(0,30).map(({path,line,rule})=>({path,line,rule}))},
 ...[...launch].map(([key,hints])=>({key,status:'unknown',hints}))];
 return {schemaVersion:1,mode:'local-project-evidence-preview',state:'review-required',coverage:{filesScanned:files.length,bytesScanned:totalBytes,entriesVisited:entries,limited,skipped},privacy,areas,legalApproval:false,networkCalled:false};
}
export function markdownReport(report){
 const lines=['# 한국 서비스 출시 · 개인정보 점검 자료','','**검토 필요 — 자동 준법 판정이 아닙니다.**','','- 검사한 파일: '+report.coverage.filesScanned,'- 발견한 개인정보 관련 단서: '+report.privacy.matchedHints,'- 한도 도달: '+(report.coverage.limited?'예':'아니요'),'','## 영역별 검토 단서','','| 검토 영역 | 상태 | 표시한 단서 |','|---|---|---:|'];
 for(const a of report.areas)lines.push('| '+a.key+' | 검토 필요 | '+a.hints.length+' |');
 lines.push('','## 개인정보 코드 단서','','| 파일 | 줄 | 분류 |','|---|---:|---|');
 for(const f of report.privacy.findings)lines.push('| '+f.path+' | '+f.line+' | '+f.rule+' |');
 lines.push('','## 영역별 위치','');
 for(const a of report.areas){lines.push('### '+a.key,'');for(const h of a.hints)lines.push('- '+h.path+':'+h.line);if(!a.hints.length)lines.push('- 수집된 단서 없음 (부재 증명 아님).');lines.push('');}
 lines.push('## 제외 및 한계','',...Object.entries(report.coverage.skipped).map(([key,value])=>'- '+key+': '+value),'','정적 문자열 탐색만 수행합니다. 실제 데이터 흐름, 코드 실행, 권한 집행, 공식 원문, 스토어 심사, 외부 SDK 설정 및 법적 적합성은 별도로 검토해야 합니다. 파일 경로에도 기밀이 포함될 수 있으므로 보고서 공유 전에 확인하세요.','');
 return lines.join('\n');
}
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
 const args=process.argv.slice(2);
 if(args.length===1&&args[0]==='--help'){console.log('Usage: node inspect-project.mjs <trusted-project-directory> [--markdown]');}
 else if(args.length<1||args.length>2||(args.length===2&&args[1]!=='--markdown')||args[0].startsWith('-')){console.error('Usage: node inspect-project.mjs <trusted-project-directory> [--markdown]');process.exitCode=1;}
 else try{const r=inspectProject(args[0]);process.stdout.write(args[1]==='--markdown'?markdownReport(r):JSON.stringify(r,null,2)+'\n');}catch{console.error('Unable to inspect the supplied project directory.');process.exitCode=1;}
}
