// SPDX-License-Identifier: Apache-2.0
// Offline reconciliation of caller-labeled business status snapshots.
// Status codes remain opaque; no identity, registration or credit verdict.
import {createHash} from 'node:crypto';
import {safeJsonTree} from './json-boundary.mjs';
import {validateReferences} from '../skills/kr-business-status/scripts/references.mjs';

const SOURCE='https://www.data.go.kr/data/15081808/openapi.do';
const HASH=/^[0-9a-f]{64}$/;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const INSTANT=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const fields=['lookup','statusCode','taxTypeCode','closedOn'];
const lookupStates=['status-returned','status-unavailable','missing-response'];
const sha=value=>createHash('sha256').update(JSON.stringify(value),'utf8').digest('hex');
function check(ok,message='Invalid or inconsistent business status snapshot.'){if(!ok)throw new Error(message);}
function keys(value,required,optional=[]){
 check(!!value&&typeof value==='object'&&!Array.isArray(value)&&required.every(k=>Object.hasOwn(value,k))&&
  Object.keys(value).every(k=>required.includes(k)||optional.includes(k)));
}
function validDate(v){
 if(typeof v!=='string'||!DAY.test(v)||v.startsWith('0000'))return false;
 const d=new Date(v+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;
}
function validInstant(v){
 if(typeof v!=='string'||!INSTANT.test(v)||v.startsWith('0000'))return false;
 const d=new Date(v);return Number.isFinite(+d)&&d.toISOString()===v;
}
function code(v){return v===null||typeof v==='string'&&/^[0-9]{1,8}$/.test(v);}
function inspect(s){
 keys(s,['mode','source','checkedAt','records','identityVerified','referenceBinding','referenceIdentityVerified']);
 check(s.mode==='live'&&s.source===SOURCE&&validInstant(s.checkedAt)&&s.identityVerified===false&&
  s.referenceBinding==='caller-supplied'&&s.referenceIdentityVerified===false&&
  Array.isArray(s.records)&&s.records.length>=1&&s.records.length<=100,
  'Provide a normalized, caller-labeled business status snapshot.');
 const references=validateReferences(s.records.map(r=>r?.reference),s.records.length);
 const counts={recordCount:s.records.length,statusReturned:0,statusUnavailable:0,missingResponse:0};
 const rows=s.records.map((r,i)=>{
  keys(r,['index','reference',...fields]);
  check(r.index===i&&r.reference===references[i]&&lookupStates.includes(r.lookup)&&
   code(r.statusCode)&&code(r.taxTypeCode)&&(r.closedOn===null||validDate(r.closedOn)));
  if(r.lookup==='missing-response'){
   check(r.statusCode===null&&r.taxTypeCode===null&&r.closedOn===null);counts.missingResponse++;
  }else if(r.lookup==='status-unavailable'){
   check(r.statusCode===null);counts.statusUnavailable++;
  }else{check(r.statusCode!==null);counts.statusReturned++;}
  return {reference:r.reference,lookup:r.lookup,statusCode:r.statusCode,taxTypeCode:r.taxTypeCode,closedOn:r.closedOn};
 });
 return {reportedCheckedAt:s.checkedAt,responseSha256:sha(s),counts,rows,byRef:new Map(rows.map(r=>[r.reference,r]))};
}
export function reviewBusinessStatus(input,{expectedSha256=null,expectedPreviousSha256=null}={}){
 check((expectedSha256===null||typeof expectedSha256==='string'&&HASH.test(expectedSha256))&&
  (expectedPreviousSha256===null||typeof expectedPreviousSha256==='string'&&HASH.test(expectedPreviousSha256)),'Invalid expected SHA-256.');
 check(safeJsonTree(input)&&Buffer.byteLength(JSON.stringify(input)??'','utf8')<=1000000);
 keys(input,['current'],['previous']);
 const current=inspect(input.current),previous=Object.hasOwn(input,'previous')?inspect(input.previous):null;
 check(expectedSha256===null||current.responseSha256===expectedSha256,'Current snapshot digest mismatch.');
 check(expectedPreviousSha256===null||previous?.responseSha256===expectedPreviousSha256,'Previous snapshot digest mismatch.');
 if(previous)check(previous.reportedCheckedAt<current.reportedCheckedAt,'Snapshot times must be strictly increasing.');
 const result={schemaVersion:1,state:previous?'snapshots-compared':'snapshot-reviewed',source:SOURCE,
  current:{reportedCheckedAt:current.reportedCheckedAt,responseSha256:current.responseSha256,...current.counts},
  expectedCurrentSha256Matched:expectedSha256!==null,expectedPreviousSha256Matched:expectedPreviousSha256!==null,
  networkCalled:false,sourceAuthenticityVerified:false,identityVerified:false,referenceIdentityVerified:false,
  registrationStatusDetermined:false,transactionSuitabilityVerified:false,
  limitation:'Supplied metadata and caller labels only. Matching labels do not prove matching businesses; status codes, omissions and changes do not establish registration, identity, credit or transaction suitability.'};
 if(!previous)return {...result,records:current.rows};
 const summary={comparedReferences:0,metadataChanged:0,noRecordedChange:0,reviewRequired:0,newReference:0,notInCurrent:0};
 const records=[];
 for(const row of current.rows){
  const old=previous.byRef.get(row.reference);
  if(!old){summary.newReference++;records.push({reference:row.reference,comparison:'new-reference',changedFields:[],previous:null,current:row});continue;}
  summary.comparedReferences++;
  const changedFields=fields.filter(k=>old[k]!==row[k]);
  const reviewRequired=old.lookup!=='status-returned'||row.lookup!=='status-returned';
  const comparison=reviewRequired?'review-required':changedFields.length?'metadata-changed':'no-recorded-change';
  if(reviewRequired)summary.reviewRequired++;
  else if(changedFields.length)summary.metadataChanged++;
  else summary.noRecordedChange++;
  records.push({reference:row.reference,comparison,changedFields,previous:old,current:row});
 }
 for(const old of previous.rows)if(!current.byRef.has(old.reference)){
  summary.notInCurrent++;records.push({reference:old.reference,comparison:'not-in-current',changedFields:[],previous:old,current:null});
 }
 return {...result,previous:{reportedCheckedAt:previous.reportedCheckedAt,responseSha256:previous.responseSha256,...previous.counts},
  comparisonSummary:summary,records};
}
