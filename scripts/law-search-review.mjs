// SPDX-License-Identifier: Apache-2.0
// Offline review of supplied normalized law list metadata. No source retrieval,
// interpretation of clauses, credential access, or applicability determination.
import {createHash} from 'node:crypto';
import {safeJsonTree} from './json-boundary.mjs';

const SOURCE='https://open.law.go.kr/LSO/openApi/guideResult.do';
const HASH=/^[0-9a-f]{64}$/;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
function check(ok,message='Invalid or inconsistent law search metadata.'){if(!ok)throw new Error(message);}
function keys(v,required,optional=[]){
 check(!!v&&typeof v==='object'&&!Array.isArray(v)&&required.every(k=>Object.hasOwn(v,k))&&
  Object.keys(v).every(k=>required.includes(k)||optional.includes(k)));
}
function integer(v,min,max){return Number.isSafeInteger(v)&&v>=min&&v<=max;}
function date(v){
 if(typeof v!=='string'||!DAY.test(v)||v.startsWith('0000'))return false;
 const d=new Date(v+'T00:00:00Z');
 return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;
}
function timestamp(v){
 if(typeof v!=='string'||!TIMESTAMP.test(v)||v.startsWith('0000'))return false;
 const d=new Date(v);return Number.isFinite(+d)&&d.toISOString()===v;
}
function text(v,max,nullable=false){
 return nullable&&v===null||typeof v==='string'&&v.length>0&&v.length<=max&&v.trim()===v&&
  !/[\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(v);
}
function digits(v){return typeof v==='string'&&/^[0-9]{1,20}$/.test(v);}
function inspectRecord(r){
 keys(r,['versionId','lawId','name','abbreviation','promulgatedOn','effectiveOn','ministry','lawType','revisionType']);
 check(digits(r.versionId)&&digits(r.lawId)&&text(r.name,300)&&text(r.abbreviation,300,true)&&
  (r.promulgatedOn===null||date(r.promulgatedOn))&&(r.effectiveOn===null||date(r.effectiveOn))&&
  text(r.ministry,200,true)&&text(r.lawType,100,true)&&text(r.revisionType,100,true));
}
function inspectPage(p,{page,display,total},extra=[]){
 keys(p,['page','checkedAt','totalCount','records','hasMore',...extra]);
 check(p.page===page&&timestamp(p.checkedAt)&&p.totalCount===total&&Array.isArray(p.records));
 const expected=Math.max(0,Math.min(display,total-(page-1)*display));
 check(p.records.length===expected&&p.hasMore===(page*display<total),'Incomplete or inconsistent law search page.');
 for(const r of p.records)inspectRecord(r);
 return p;
}
function inspectResponse(r){
 const common=['mode','source','checkedAt','display','totalCount','hasMore','allResultsReturned','selectionBasis','legalApplicabilityVerified'];
 check(r?.mode==='live'&&r.source===SOURCE&&timestamp(r.checkedAt)&&r.selectionBasis==='promulgation-list'&&
  r.legalApplicabilityVerified===false&&integer(r.display,1,100)&&integer(r.totalCount,0,100000000));
 const {display,totalCount:total}=r;
 let pages,startPage,endPage;
 if(Object.hasOwn(r,'pages')){
  keys(r,[...common,'operation','startPage','endPage','maxRequestCount','pages','requestCount','recordCount','stableSnapshotVerified']);
  check(r.operation==='law-name-search-range'&&r.stableSnapshotVerified===false&&
   integer(r.startPage,1,1000)&&integer(r.endPage,r.startPage,Math.min(1000,r.startPage+4))&&
   r.maxRequestCount===r.endPage-r.startPage+1&&Array.isArray(r.pages)&&
   integer(r.pages.length,1,r.maxRequestCount)&&r.requestCount===r.pages.length);
  startPage=r.startPage;endPage=r.endPage;
  pages=r.pages.map((p,i)=>inspectPage(p,{page:startPage+i,display,total}));
  check(pages.slice(0,-1).every(p=>p.hasMore)&&
   (pages.length===r.maxRequestCount||!pages.at(-1).hasMore)&&
   r.hasMore===pages.at(-1).hasMore&&r.recordCount===pages.reduce((n,p)=>n+p.records.length,0));
 }else{
  keys(r,[...common,'page','records']);
  check(integer(r.page,1,1000));
  startPage=endPage=r.page;
  pages=[inspectPage(r,{page:r.page,display,total},['mode','source','display','allResultsReturned','selectionBasis','legalApplicabilityVerified'])];
 }
 const records=pages.flatMap(p=>p.records),seen=new Set();
 for(const row of records){check(!seen.has(row.versionId),'Duplicate law version across pages.');seen.add(row.versionId);}
 check(r.allResultsReturned===(startPage===1&&records.length===total&&!r.hasMore));
 return {startPage,endPage,pages,records};
}
export function lawSearchReview(input,{expectedSha256=null}={}){
 check(expectedSha256===null||typeof expectedSha256==='string'&&HASH.test(expectedSha256),'Invalid expected SHA-256.');
 check(safeJsonTree(input)&&Buffer.byteLength(JSON.stringify(input)??'','utf8')<=1000000);
 keys(input,['asOf','lawResponse'],['lawIds']);
 check(date(input.asOf));
 const {asOf,lawResponse}=input,{startPage,endPage,pages,records}=inspectResponse(lawResponse);
 const responseSha256=createHash('sha256').update(JSON.stringify(lawResponse),'utf8').digest('hex');
 check(expectedSha256===null||responseSha256===expectedSha256,'Law response digest mismatch.');
 const lawIds=Object.hasOwn(input,'lawIds')?input.lawIds:null;
 if(lawIds!==null)check(Array.isArray(lawIds)&&lawIds.length>=1&&lawIds.length<=100&&
  lawIds.every(digits)&&new Set(lawIds).size===lawIds.length);
 // Metadata dates alone cannot establish repeal, transition clauses, or
 // applicability. Keep missing dates and future promulgation separate.
 const selected=lawIds===null?records:records.filter(r=>lawIds.includes(r.lawId));
 const summary={recordCount:selected.length,datesMissing:0,promulgationAfterAsOf:0,effectiveAfterAsOf:0,effectiveOnOrBeforeAsOf:0};
 const rows=selected.map(r=>{
  let dateState;
  if(!r.promulgatedOn||!r.effectiveOn){dateState='dates-missing';summary.datesMissing++;}
  else if(r.promulgatedOn>asOf){dateState='promulgation-after-as-of';summary.promulgationAfterAsOf++;}
  else if(r.effectiveOn>asOf){dateState='effective-after-as-of';summary.effectiveAfterAsOf++;}
  else{dateState='effective-on-or-before-as-of';summary.effectiveOnOrBeforeAsOf++;}
  return {...r,dateState,legalApplicabilityVerified:false};
 });
 const byId=new Map();
 for(const row of rows){if(!byId.has(row.lawId))byId.set(row.lawId,[]);byId.get(row.lawId).push(row.versionId);}
 const missingLawIds=lawIds===null?[]:lawIds.filter(id=>!byId.has(id));
 return {schemaVersion:1,state:'metadata-reviewed',asOf,source:SOURCE,reportedCheckedAt:lawResponse.checkedAt,
  sourceResponseSha256:responseSha256,expectedResponseSha256Matched:expectedSha256!==null,
  sourcePageRange:{startPage,endPage,returnedPages:pages.map(p=>p.page),totalCount:lawResponse.totalCount,
   recordCount:records.length,hasMore:lawResponse.hasMore,allResultsReturned:lawResponse.allResultsReturned},
  summary,missingLawIds,lawGroups:[...byId].map(([lawId,versionIds])=>({lawId,versionIds,selectionRequired:true})),
  records:rows,networkCalled:false,sourceAuthenticityVerified:false,stableSnapshotVerified:false,
  legalApplicabilityVerified:false,limitation:'Supplied law-list metadata and date comparison only. No determination of current law, repeal, transition rules, source authenticity or legal applicability.'};
}
