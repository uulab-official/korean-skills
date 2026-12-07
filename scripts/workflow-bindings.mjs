// SPDX-License-Identifier: Apache-2.0
// Explicit top-level scalar ports only. Units are not business-rule proofs.
// No expression evaluation, nested pointer access, coercion or automatic guesses.
const fields=(unit,names)=>Object.fromEntries(names.split(' ').map(name=>[name,unit]));
const won=names=>fields('KRW',names),days=names=>fields('days',names);
const units=names=>fields('units',names),date=names=>fields('date',names);
const inputs={
 'kr-korean-currency':won('won'),
 'kr-business-profit':{...won('price variableCost fixedCost'),...units('units')},
 'kr-seller-profit':won('price fixedCost'),
 'kr-withholding-estimate':won('gross'),
 'kr-brokerage-fee':won('transactionBase cap'),
 'kr-inventory-analysis':{...days('observedDays leadDays'),...units('soldUnits stock incoming reserved safetyUnits packSize')},
 'kr-business-days':date('start end'),
 'kr-tax-calendar':date('asOf'),
 'kr-source-evidence':date('asOf'),
 'kr-annual-leave':date('asOf'),
 'kr-severance-estimate':{...date('asOf'),...days('serviceDays wageBasisDays'),...won('wageTotalWon ordinaryDailyWon')}
};
const outputs={
 'kr-quotation':won('supply tax total'),
 'kr-transaction-statement':won('supply tax total'),
 'kr-business-profit':{...won('revenue contributionPerUnit profitBeforeTax'),...units('breakEvenUnits')},
 'kr-vat-estimate':won('outputTax deductibleInputTax netEstimate'),
 'kr-withholding-estimate':won('gross nationalTax localTax net'),
 'kr-payroll-statement':won('gross deductions net'),
 'kr-seller-profit':{...won('fee totalVariableCost contribution'),...units('breakEvenUnits')},
 'kr-inventory-analysis':{...units('inventoryPosition leadDemandUnits reorderPoint suggestedOrderUnits'),...days('stockDaysFloor')},
 'kr-household-budget':won('income expenses surplusBeforeSavings unallocated'),
 'kr-car-cost':won('energyCost annualCashCost annualEconomicCost monthlyCashCost'),
 'kr-brokerage-fee':won('upperLimitBeforeVat'),
 'kr-korean-currency':won('won'),
 'kr-settlement-reconcile':won('expectedWon actualWon deltaWon'),
 'kr-business-days':{...date('start end'),...days('inclusiveDays weekendDays excludedOnWorkingDays excludedOnWeekend workingDays')},
 'kr-annual-leave':date('asOf'),
 'kr-severance-estimate':{...date('asOf'),...days('serviceDays'),...won('ordinaryDailyWon estimateBeforeTaxWon')},
 'kr-income-tax-prep':won('businessRecordedNetWon'),
 'kr-source-evidence':date('asOf'),
 'kr-tax-calendar':date('asOf'),
 'kr-law-diff':date('beforeDate afterDate')
};
export function bindingPorts(target){
 return {inputs:Object.hasOwn(inputs,target)?{...inputs[target]}:{},
  outputs:Object.hasOwn(outputs,target)?{...outputs[target]}:{}};
}
export function checkedBindingUnit(source,target,fromField,toField){
 const from=bindingPorts(source).outputs,to=bindingPorts(target).inputs;
 if(!Object.hasOwn(from,fromField)||!Object.hasOwn(to,toField)||from[fromField]!==to[toField])
  throw new Error('Unknown or incompatible workflow binding port');
 return from[fromField];
}
export function validBindingValue(unit,value){
 if(unit==='date'){
  if(typeof value!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000'))return false;
  const t=new Date(value+'T00:00:00.000Z');
  return Number.isFinite(+t)&&t.toISOString().slice(0,10)===value;
 }
 return ['KRW','days','units'].includes(unit)&&Number.isSafeInteger(value);
}
