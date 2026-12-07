// SPDX-License-Identifier: Apache-2.0
// Bounded, deterministic graph geometry. No DOM or workflow execution.
(function(){
 'use strict';
 const NODE_W=190,NODE_H=68,COL=238,ROW=86,PAD=18,TOP=40;
 function canAddDependency(steps,target,source){
  const byId=new Map(steps.map(s=>[s.id,s]));
  if(target===source||!byId.has(target)||!byId.has(source))return false;
  const seen=new Set(),pending=[source];
  while(pending.length){
   const id=pending.pop();
   if(id===target)return false;
   if(seen.has(id))continue;
   seen.add(id);
   for(const dep of byId.get(id)?.dependsOn??[])pending.push(dep);
  }
  return true;
 }
 function layout(orderedSteps,bindingsByStep={}){
  if(!Array.isArray(orderedSteps)||orderedSteps.length>20)throw new Error('Invalid graph size');
  const nodes=[],byId=new Map(),rows=new Map(),edges=[];
  let waves=0,maxRows=0;
  for(const s of orderedSteps){
   if(byId.has(s.id)||!Number.isInteger(s.wave)||s.wave<1||s.wave>20)throw new Error('Invalid graph node');
   const row=rows.get(s.wave)??0;
   rows.set(s.wave,row+1);
   waves=Math.max(waves,s.wave);maxRows=Math.max(maxRows,row+1);
   const n={id:s.id,title:s.title,wave:s.wave,x:PAD+(s.wave-1)*COL,y:TOP+row*ROW,width:NODE_W,height:NODE_H};
   byId.set(s.id,n);nodes.push(n);
  }
  for(const s of orderedSteps){
   const target=byId.get(s.id);
   for(const d of s.dependsOn??[]){
    const source=byId.get(d);
    if(!source||source.wave>=target.wave)throw new Error('Invalid graph edge');
    const bindings=(Object.hasOwn(bindingsByStep,s.id)?bindingsByStep[s.id]:[]).filter(b=>b.fromStep===d);
    const x1=source.x+NODE_W,y1=source.y+NODE_H/2,x2=target.x,y2=target.y+NODE_H/2;
    const mid=(x1+x2)/2;
    edges.push({from:d,to:s.id,bindingCount:bindings.length,
     path:'M '+x1+' '+y1+' C '+mid+' '+y1+', '+mid+' '+y2+', '+(x2-5)+' '+y2,
     arrow:'M '+(x2-9)+' '+(y2-4)+' L '+x2+' '+y2+' L '+(x2-9)+' '+(y2+4)+' Z'});
   }
  }
  return {width:Math.max(250,PAD*2+Math.max(0,waves-1)*COL+NODE_W),
   height:Math.max(126,TOP+Math.max(0,maxRows-1)*ROW+NODE_H+PAD),
   nodes,edges,waves:Array.from({length:waves},(_,i)=>({number:i+1,x:PAD+i*COL}))};
 }
 globalThis.KoreanSkillsWorkflowGraph=Object.freeze({canAddDependency,layout});
})();
