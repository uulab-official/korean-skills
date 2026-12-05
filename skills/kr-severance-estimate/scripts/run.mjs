// SPDX-License-Identifier: Apache-2.0
import {readSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
function fail(m){throw new Error(m)}
function exact(v,keys,label){if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k)))fail("Invalid object or unknown field: "+label);return v}
function id(v,label){if(typeof v!=="string"||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(v))fail("Invalid reference: "+label);return v}
function day(v,label){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith("0000"))fail("Invalid date: "+label);const d=new Date(v+"T00:00:00Z");if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)fail("Invalid date: "+label);return v}
function integer(v,label,min=0,max=Number.MAX_SAFE_INTEGER){if(!Number.isSafeInteger(v)||v<min||v>max)fail("Invalid integer: "+label);return BigInt(v)}
function array(v,label,max=1000){if(!Array.isArray(v)||v.length>max)fail("Invalid array: "+label);return v}
function safe(v){if(v>BigInt(Number.MAX_SAFE_INTEGER)||v<BigInt(Number.MIN_SAFE_INTEGER))fail("Result outside safe integer range");return Number(v)}
function div(n,d,mode){if(!["floor","ceil","half-up"].includes(mode)||n<0n||d<=0n)fail("Invalid rounding or division");return n/d+(mode==="ceil"&&n%d!==0n||mode==="half-up"&&2n*(n%d)>=d?1n:0n)}
function severance(x){
 exact(x,["asOf","eligibility","serviceDays","wageBasisDays","wageTotalWon","ordinaryDailyWon","rounding","basisRef"],"input");
 const asOf=day(x.asOf,"asOf"),basisRef=id(x.basisRef,"basisRef");
 if(!["user-confirmed","unconfirmed","not-applicable"].includes(x.eligibility))fail("Invalid eligibility");
 const service=integer(x.serviceDays,"serviceDays",1,50000),days=integer(x.wageBasisDays,"wageBasisDays",1,3660),wages=integer(x.wageTotalWon,"wageTotalWon"),ordinary=integer(x.ordinaryDailyWon,"ordinaryDailyWon");
 if(!["floor","ceil","half-up"].includes(x.rounding))fail("Invalid rounding");
 const useOrdinary=ordinary*days>wages, numerator=useOrdinary?ordinary:wages,denominator=useOrdinary?1n:days;
 // The supplied average-wage basis includes all verified allocations and exclusions.
 // Do not round daily wage before the final result.
 const estimate=x.eligibility==="user-confirmed"?safe(div(numerator*30n*service,denominator*365n,x.rounding)):null;
 return {asOf,eligibility:x.eligibility,basisRef,serviceDays:x.serviceDays,averageDailyWage:{numeratorWon:x.wageTotalWon,denominatorDays:x.wageBasisDays},ordinaryDailyWon:x.ordinaryDailyWon,selectedBasis:useOrdinary?"ordinary":"average",estimateBeforeTaxWon:estimate,rounding:x.rounding,formula:"max(verified average daily wage, verified ordinary daily wage) × 30 × verified service days / 365",formulaSource:"https://www.moel.go.kr/retirementpayCal.do",legalEligibilityVerified:false,wageBasisVerified:false,actualPaymentDetermined:false};
}
export const run=severance;
function main(){try{const chunks=[];const buffer=Buffer.alloc(8192);let size=0;for(;;){const n=readSync(0,buffer,0,buffer.length,null);if(!n)break;size+=n;if(size>1000000)fail('Input too large');chunks.push(Buffer.from(buffer.subarray(0,n)));}const input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));console.log(JSON.stringify(run(input),null,2));}catch{console.error('Invalid input or calculation range. Review the skill guide.');process.exitCode=1;}}
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})())main();
