// SPDX-License-Identifier: Apache-2.0
// Canonical standalone CLI entry generator. No dependencies in the emitted skill.
export const ENTRY_IMPORT="import {readSync,realpathSync} from 'node:fs';";
export const INPUT_BYTES=1000000;
export const ADAPTER_INPUT_BYTES=20000;
export const OUTPUT_BYTES=8*1024*1024;
export const TREE_DEPTH=28;
export const TREE_NODES=100000;
const ENVIRONMENTS=new Set(['NTS_SERVICE_KEY','LAW_API_OC','KASI_SERVICE_KEY']);

export function renderEntry({keyEnv=null}={}){
 if(keyEnv!==null&&!ENVIRONMENTS.has(keyEnv))throw new Error('Unapproved adapter environment');
 const limit=keyEnv?ADAPTER_INPUT_BYTES:INPUT_BYTES;
 const operation=keyEnv
  ? "const args=process.argv.slice(2);if(args.length!==1||!['--dry-run','--live'].includes(args[0]))stop('KS_USAGE','Use --dry-run or explicitly approved --live.');\n  const input=readInput();\n  const result=await lookup(input,{live:args[0]==='--live',key:process.env."+keyEnv+"});"
  : "if(process.argv.length!==2)stop('KS_USAGE','Provide a JSON object on stdin; see the skill guide.');\n  const result=run(readInput());";
 return "if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){\n"+
 " // Generated CLI boundary; do not hand-edit. See scripts/sync-standalone.mjs in the source checkout.\n"+
 " const errors=new WeakSet();\n"+
 " function stop(code,message){const e=new Error(code+': '+message);errors.add(e);throw e;}\n"+
 " function readInput(){\n"+
 "  const chunks=[],buf=Buffer.alloc(8192);let size=0;\n"+
 "  for(;;){let n;try{n=readSync(0,buf,0,Math.min(buf.length,"+(limit+1)+"-size),null);}catch{stop('KS_INPUT_IO','Could not read stdin.');}if(!n)break;size+=n;if(size>"+limit+")stop('KS_INPUT_LIMIT','JSON exceeds "+limit+" UTF-8 bytes.');chunks.push(Buffer.from(buf.subarray(0,n)));}\n"+
 "  let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));}catch{stop('KS_INVALID_UTF8','Input must be valid UTF-8.');}\n"+
 "  let value;try{value=JSON.parse(raw);}catch{stop('KS_INVALID_JSON','Input must be valid JSON.');}\n"+
 "  if(!value||typeof value!=='object'||Array.isArray(value))stop('KS_INPUT_STRUCTURE','Expected a JSON object.');\n"+
 "  const stack=[[value,0]];let count=0;\n"+
 "  while(stack.length){const [v,depth]=stack.pop();if(++count>"+TREE_NODES+"||depth>"+TREE_DEPTH+")stop('KS_INPUT_STRUCTURE','JSON tree exceeds limits.');if(typeof v==='number'&&!Number.isFinite(v))stop('KS_INPUT_STRUCTURE','Non-finite number.');if(v&&typeof v==='object'){for(const k of Object.keys(v)){if(k==='__proto__'||k==='prototype'||k==='constructor')stop('KS_INPUT_STRUCTURE','Reserved property name.');stack.push([v[k],depth+1]);if(stack.length>"+TREE_NODES+")stop('KS_INPUT_STRUCTURE','JSON tree exceeds limits.');}}}\n"+
 "  return value;\n"+
 " }\n"+
 " try{\n  "+operation+"\n"+
 "  const output=JSON.stringify(result,null,2)+'\\n';\n"+
 "  if(Buffer.byteLength(output,'utf8')>"+OUTPUT_BYTES+")stop('KS_OUTPUT_LIMIT','JSON result exceeds 8 MiB.');\n"+
 "  process.stdout.write(output);\n"+
 " }catch(e){console.error(errors.has(e)?e.message:"+(keyEnv?"transportDiagnostic(e)??":"")+"'KS_INVALID_INPUT: Operation failed. Review the input, documented limits and required configuration.');process.exitCode=1;}\n"+
 "}\n";
}
export function synchronize(source,options={}){
 const normalized=source.replace(/\r\n/g,'\n');
 const match=options.keyEnv
  ? /^if\(process\.argv\[1\]/m.exec(normalized)
  : /^export const run=[A-Za-z_$][\w$]*;[ \t]*\n/m.exec(normalized);
 if(!match)throw new Error('Unexpected standalone source shape');
 let prefix=normalized.slice(0,match.index+(options.keyEnv?0:match[0].length));
 // Pure helper implementation is unchanged. Only replace the CLI's fs import.
 const imports=[...prefix.matchAll(/^import \{([^}]+)\} from 'node:fs';[ \t]*\n/gm)];
 if(!imports.length||imports.some(m=>m[1].split(',').map(x=>x.trim()).some(x=>!['readSync','readFileSync','realpathSync'].includes(x))))throw new Error('Unexpected standalone fs imports');
 const body=prefix.replace(/^import \{[^}]+\} from 'node:fs';[ \t]*\n/gm,'');
 if(/\b(?:readFileSync|readSync|realpathSync)\s*\(/.test(body))throw new Error('Unexpected fs dependency in pure implementation');
 prefix=prefix.replace(/^import \{[^}]+\} from 'node:fs';[ \t]*\n/gm,(m,offset)=>offset===imports[0].index?ENTRY_IMPORT+'\n':'');
 return prefix+renderEntry(options);
}
