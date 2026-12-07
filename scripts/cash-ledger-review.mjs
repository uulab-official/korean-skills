// SPDX-License-Identifier: Apache-2.0
// User-supplied statement records and explicit allocations. No bank access,
// inferred matching, tax classification, payment, or completeness certification.
const fail=m=>{throw new Error(m);};
const own=(v,k)=>Object.hasOwn(v,k);
function keys(v,required,optional=[]){
 if(!v||typeof v!=='object'||Array.isArray(v)||!required.every(k=>own(v,k))||
  Object.keys(v).some(k=>!required.includes(k)&&!optional.includes(k)))fail('Invalid cash review fields');
}
function day(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000'))fail('Invalid cash review date');
 const d=new Date(v+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)fail('Invalid cash review date');
 return v;
}
function id(v){
 if(typeof v!=='string'||!/^[A-Za-z][A-Za-z0-9._-]{0,39}$/.test(v)||/\d{10}/.test(v.replace(/[._-]/g,'')))
  fail('Use a pseudonymous cash review reference');
 return v;
}
function ledgerRef(v){
 if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))fail('Invalid ledger reference');
 return v;
}
function integer(v,min=0){
 if(!Number.isSafeInteger(v)||v<min)fail('Invalid cash review amount');
 return v;
}
function safe(v){
 if(v>BigInt(Number.MAX_SAFE_INTEGER)||v<BigInt(Number.MIN_SAFE_INTEGER))fail('Cash review result exceeds safe integer range');
 return Number(v);
}
function sum(rows,get){return rows.length?safe(rows.reduce((n,r)=>n+BigInt(get(r)),0n)):null;}
function add(map,key,value){map.set(key,(map.get(key)??0n)+BigInt(value));}
function unique(set,v){const k=v.toLowerCase();if(set.has(k))fail('Duplicate cash review reference');set.add(k);}
export function prepareCashLedgerReview(config,ledger,reviewThrough,scope){
 keys(config,['period','accounts','transactions']);
 keys(config.period,['start','end']);
 const start=day(config.period.start),end=day(config.period.end),year=String(ledger.taxYear).padStart(4,'0');
 if(start>end||start<year+'-01-01'||end>reviewThrough)fail('Cash review period outside supplied ledger cutoff');
 if(!Array.isArray(config.accounts)||config.accounts.length<1||config.accounts.length>30||
  !Array.isArray(config.transactions)||config.transactions.length>1000)fail('Invalid cash review account or transaction count');
 const coverageScope=scope('cash-period',start,end);
 const accountIds=new Set(),transactionIds=new Set(),allocated=new Map(),allocationRefs=new Map();
 const accounts=config.accounts.map(a=>{
  keys(a,['ref'],['openingBalanceWon','closingBalanceWon','evidenceRef']);
  const ref=id(a.ref);unique(accountIds,ref);
  const opening=a.openingBalanceWon==null?null:integer(a.openingBalanceWon,Number.MIN_SAFE_INTEGER);
  const closing=a.closingBalanceWon==null?null:integer(a.closingBalanceWon,Number.MIN_SAFE_INTEGER);
  const source=own(a,'evidenceRef')?ledgerRef(a.evidenceRef):null;
  return {ref,openingBalanceWon:opening,closingBalanceWon:closing,evidenceRef:source,
   evidenceScope:scope('cash:account:'+ref,start,end,source?[source]:[])};
 });
 const byAccount=new Map(accounts.map(a=>[a.ref,a]));
 const targets=ledger.records.filter(r=>r.scope==='business'&&r.date>=start&&r.date<=end);
 const byLedger=new Map(targets.map(r=>[r.ref,r]));
 const transfers=new Map();
 let allocationCount=0;
 const transactions=config.transactions.map(t=>{
  keys(t,['ref','accountRef','date','direction','amountWon','classification'],['allocations','transferRef','evidenceRef']);
  const ref=id(t.ref),date=day(t.date);unique(transactionIds,ref);
  if(!byAccount.has(t.accountRef)||date<start||date>end||!['in','out'].includes(t.direction)||
   !['ledger','internal-transfer','unallocated'].includes(t.classification))fail('Invalid cash transaction account, date or class');
  const amountWon=integer(t.amountWon,1);
  const sign=t.direction==='in'?1n:-1n;
  const expectedSignedWon=safe(sign*BigInt(amountWon));
  const source=own(t,'evidenceRef')?ledgerRef(t.evidenceRef):null;
  const result={ref,accountRef:t.accountRef,date,direction:t.direction,amountWon,signedWon:expectedSignedWon,
   classification:t.classification,evidenceRef:source,evidenceScope:scope('cash:transaction:'+ref,date,date,source?[source]:[]),
   allocations:[],transferRef:null,unallocatedWon:null,state:null};
  if(t.classification==='ledger'){
   if(own(t,'transferRef')||!Array.isArray(t.allocations)||t.allocations.length<1||t.allocations.length>30)
    fail('Ledger classification requires explicit allocations');
   const seen=new Set();
   let total=0n;
   result.allocations=t.allocations.map(a=>{
    keys(a,['recordRef','amountWon']);
    const recordRef=ledgerRef(a.recordRef),record=byLedger.get(recordRef);
    if(!record||seen.has(recordRef))fail('Unknown, repeated or out-of-period ledger allocation');
    seen.add(recordRef);
    const expected=(record.kind==='income'?1n:-1n)*BigInt(record.amountWon);
    if(expected===0n||(expected>0n)!==(sign>0n))fail('Cash and ledger directions differ');
    const n=integer(a.amountWon,1);
    total+=BigInt(n);
    add(allocated,recordRef,n);
    const refs=allocationRefs.get(recordRef)??[];refs.push(ref);allocationRefs.set(recordRef,refs);
    if(++allocationCount>4000)fail('Cash allocation count exceeds limit');
    return {recordRef,amountWon:n,evidenceScope:'record:'+recordRef};
   });
   if(total>BigInt(amountWon))fail('Cash allocations exceed transaction amount');
   result.unallocatedWon=safe(BigInt(amountWon)-total);
   result.state=result.unallocatedWon===0?'allocated':'partially-allocated';
  }else if(t.classification==='internal-transfer'){
   if(own(t,'allocations')||!own(t,'transferRef'))fail('Transfer requires reference and no ledger allocations');
   result.transferRef=id(t.transferRef);
   const group=transfers.get(result.transferRef)??[];group.push(result);transfers.set(result.transferRef,group);
   if(group.length>2)fail('Transfer group exceeds two sides');
   result.state='transfer-review-needed';
  }else{
   if(own(t,'allocations')||own(t,'transferRef'))fail('Unallocated cash cannot contain ledger or transfer links');
   result.unallocatedWon=amountWon;result.state='unallocated';
  }
  return result;
 }).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:a.ref<b.ref?-1:a.ref>b.ref?1:0);
 const transferPairs=[];
 for(const [ref,rows] of transfers){
  const incoming=rows.find(r=>r.direction==='in'),outgoing=rows.find(r=>r.direction==='out');
  const matched=rows.length===2&&incoming&&outgoing&&incoming.accountRef!==outgoing.accountRef&&incoming.amountWon===outgoing.amountWon;
  const state=matched?'transfer-matched':'transfer-review-needed';
  for(const r of rows)r.state=state;
  transferPairs.push({ref,transactionRefs:rows.map(r=>r.ref).sort(),state,
   amountDifferenceWon:incoming&&outgoing?safe(BigInt(incoming.amountWon)-BigInt(outgoing.amountWon)):null});
 }
 const ledgerRows=targets.map(r=>{
  const expected=(r.kind==='income'?1n:-1n)*BigInt(r.amountWon),magnitude=expected<0n?-expected:expected;
  const actual=allocated.get(r.ref)??0n,difference=actual-magnitude;
  return {recordRef:r.ref,date:r.date,expectedSignedWon:safe(expected),expectedMagnitudeWon:safe(magnitude),
   allocatedWon:safe(actual),differenceWon:safe(difference),transactionRefs:allocationRefs.get(r.ref)??[],
   state:magnitude===0n?'zero-ledger-amount':actual===0n?'not-allocated':difference===0n?'amount-matched':
    difference<0n?'partially-allocated':'over-allocated',evidenceScope:'record:'+r.ref};
 });
 for(const account of accounts){
  const rows=transactions.filter(t=>t.accountRef===account.ref),net=rows.reduce((n,t)=>n+BigInt(t.signedWon),0n);
  const expected=account.openingBalanceWon===null?null:safe(BigInt(account.openingBalanceWon)+net);
  account.transactionCount=rows.length;account.netMovementWon=rows.length?safe(net):null;
  account.expectedClosingBalanceWon=rows.length?expected:null;
  account.balanceDifferenceWon=account.expectedClosingBalanceWon===null||account.closingBalanceWon===null?null:
   safe(BigInt(account.closingBalanceWon)-BigInt(account.expectedClosingBalanceWon));
  account.state=!rows.length?'no-transactions-supplied':account.balanceDifferenceWon===null?'balance-not-supplied':
   account.balanceDifferenceWon===0?'balance-matched':'balance-mismatch';
 }
 const incoming=transactions.filter(t=>t.direction==='in'),outgoing=transactions.filter(t=>t.direction==='out');
 const external=transactions.filter(t=>t.classification!=='internal-transfer');
 const allocRows=transactions.filter(t=>t.unallocatedWon!==null);
 const summary={accountCount:accounts.length,transactionCount:transactions.length,
  incomingWon:transactions.length?(sum(incoming,r=>r.amountWon)??0):null,
  outgoingWon:transactions.length?(sum(outgoing,r=>r.amountWon)??0):null,
  netMovementWon:sum(transactions,r=>r.signedWon),
  nonTransferClassifiedNetWon:sum(external,r=>r.signedWon),
  allocationCount,unallocatedWon:sum(allocRows,r=>r.unallocatedWon),
  transferPairsMatched:transferPairs.filter(r=>r.state==='transfer-matched').length,
  transferPairsNeedingReview:transferPairs.filter(r=>r.state!=='transfer-matched').length,
  ledgerRecords:ledgerRows.length,ledgerAmountMatched:ledgerRows.filter(r=>r.state==='amount-matched').length,
  ledgerRecordsNeedingReview:ledgerRows.filter(r=>!['amount-matched','zero-ledger-amount'].includes(r.state)).length,
  balanceMismatches:accounts.filter(r=>r.state==='balance-mismatch').length};
 return {schemaVersion:1,period:{start,end},coverageScope,summary,accounts,transactions,ledgerRows,transferPairs,
  bankConnectionPerformed:false,sourceCompletenessVerified:false,actualBalanceVerified:false,
  taxClassificationVerified:false,filingPerformed:false,paymentPerformed:false,
  limitation:'Supplied cash records and explicit allocation arithmetic only. Not bank confirmation, cash-basis income, tax classification or full ledger reconciliation. Internal-transfer classifications are user supplied.'};
}
export function finalizeCashLedgerReview(review,evidence){
 const states=new Map(evidence.map(e=>[e.scope,e.state])),state=k=>states.get(k)??'missing-evidence';
 review.coverageState=state(review.coverageScope);
 for(const a of review.accounts)a.evidenceState=state(a.evidenceScope);
 for(const r of review.ledgerRows)r.evidenceState=state(r.evidenceScope);
 for(const t of review.transactions){
  t.evidenceState=state(t.evidenceScope);
  for(const a of t.allocations)a.evidenceState=state(a.evidenceScope);
  t.reviewFlags=[];
  if(!['allocated','transfer-matched'].includes(t.state))t.reviewFlags.push(t.state);
  if(t.evidenceState!=='user-evidence-recorded')t.reviewFlags.push('transaction-evidence-review');
  if(t.allocations.some(a=>a.evidenceState!=='user-evidence-recorded'))t.reviewFlags.push('ledger-evidence-review');
 }
 review.transactionsNeedingReview=review.transactions.filter(r=>r.reviewFlags.length>0).length;
}
export function cashLedgerTables(v){
 const s=v.summary;
 return [
  {title:'입출금 기록 대사 요약',rows:[['항목','입력 기준 값'],
   ['기간',v.period.start+' ~ '+v.period.end],['제공 거래 수',s.transactionCount],['입금 기록 합계(원)',s.incomingWon],
   ['출금 기록 합계(원)',s.outgoingWon],['순이동(원)',s.netMovementWon],['내부이체 분류 제외 순이동(원)',s.nonTransferClassifiedNetWon],
   ['미배분 금액(원)',s.unallocatedWon],['내부이체 짝 확인 필요',s.transferPairsNeedingReview],
   ['장부 검토 필요',s.ledgerRecordsNeedingReview],['잔액 불일치 계좌',s.balanceMismatches],['기간 증빙',v.coverageState],
   ['한계','사용자 제공 자료 · 은행 잔액 및 과세소득 아님']]},
  {title:'가명 계좌별 잔액 대사',file:'cash-accounts.csv',rows:[['계좌 참조','시작 잔액(원)','기록 종료 잔액(원)','거래 수','순이동(원)','산술 종료 잔액(원)','차이(원)','상태','증빙 상태'],
   ...v.accounts.map(a=>[a.ref,a.openingBalanceWon,a.closingBalanceWon,a.transactionCount,a.netMovementWon,a.expectedClosingBalanceWon,a.balanceDifferenceWon,a.state,a.evidenceState])]},
  {title:'입출금 자료와 배분 기록',file:'cash-transactions.csv',rows:[['거래 참조','계좌 참조','일자','방향','금액(원)','분류','장부 배분','미배분(원)','이체 참조','상태','증빙 상태','검토 신호'],
   ...v.transactions.map(t=>[t.ref,t.accountRef,t.date,t.direction,t.amountWon,t.classification,t.allocations.map(a=>a.recordRef+':'+a.amountWon).join('; '),t.unallocatedWon,t.transferRef,t.state,t.evidenceState,t.reviewFlags.join('; ')])]},
  {title:'사업 장부별 현금 기록 대사',file:'cash-ledger.csv',rows:[['장부 참조','장부 일자','장부 부호 금액(원)','장부 금액 크기(원)','배분액(원)','차이(원)','거래 참조','상태','증빙 상태'],
   ...v.ledgerRows.map(r=>[r.recordRef,r.date,r.expectedSignedWon,r.expectedMagnitudeWon,r.allocatedWon,r.differenceWon,r.transactionRefs.join('; '),r.state,r.evidenceState])]},
  {title:'내부이체 짝 검토',file:'cash-transfers.csv',rows:[['이체 참조','거래 참조','입금-출금 차이(원)','상태'],
   ...v.transferPairs.map(t=>[t.ref,t.transactionRefs.join('; '),t.amountDifferenceWon,t.state])]}
 ];
}
