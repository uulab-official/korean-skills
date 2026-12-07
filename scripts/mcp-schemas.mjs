// SPDX-License-Identifier: Apache-2.0
// Explicit JSON Schema contracts for the local, data-only MCP tools.
const MAX=Number.MAX_SAFE_INTEGER;
const str=(maxLength=500,minLength=1,description)=>({type:'string',minLength,maxLength,...(description?{description}:{})});
const integer=(minimum=0,maximum=MAX,description)=>({type:'integer',minimum,maximum,...(description?{description}:{})});
const enumeration=(...values)=>({type:'string',enum:values});
const bool={type:'boolean'};
const arr=(items,maxItems=10000,minItems=0)=>({type:'array',items,minItems,maxItems});
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const nullable=s=>({anyOf:[s,{type:'null'}]});
const identifier={type:'string',minLength:1,maxLength:80,pattern:'^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$',description:'Pseudonymous reference; never provide an actual personal identifier.'};
const day={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$',description:'YYYY-MM-DD, actual calendar date.'};
const instant={type:'string',maxLength:35,description:'ISO 8601 date-time with seconds and explicit UTC offset, e.g. 2026-12-04T09:00:00+09:00.'};
const bps=integer(0,10000,'User-verified basis points: 1000 means 10%.');
const amount=integer(0,MAX,'Nonnegative whole KRW amount.');
const signed=integer(-MAX,MAX,'Signed whole KRW amount.');
const rounding=enumeration('floor','ceil','half-up');
const quote=obj({rounding,lines:arr(obj({kind:enumeration('sale','return'),quantity:integer(1),unitPrice:amount,discount:amount,taxRateBps:bps},['kind','quantity','unitPrice','taxRateBps']),10000,1)});
const taxable=arr(obj({supply:amount,rateBps:bps}));
const seller=obj({price:integer(1),costs:arr(amount),feeRateBps:bps,rounding,fixedCost:amount},['price','costs','feeRateBps','rounding']);
const inventory=obj({observedDays:integer(1),soldUnits:integer(),stock:integer(),incoming:integer(),reserved:integer(),leadDays:integer(),safetyUnits:integer(),packSize:integer(1)},['observedDays','soldUnits','stock','leadDays','safetyUnits']);
const launchKeys=['data-inventory','privacy-notice','terms','consent','account-deletion','retention','payment-refund','accessibility','security','store-review'];
const commerceKeys=['seller-disclosure','product-disclosure','certification','price-shipping','order-payment','returns-refunds','privacy','customer-support'];
const checklist=keys=>arr(obj({key:enumeration(...keys),status:enumeration('unknown','issue','reviewed','not-applicable'),evidenceRef:nullable(identifier)},['key','status']),keys.length);
const auditFiles=arr(obj({path:{type:'string',maxLength:200,description:'Relative synthetic file label; not a file to read.'},content:{type:'string',maxLength:200000,description:'Authorized, sanitized source text supplied directly; no filesystem access.'}}),200,1);
const settlement=obj({expected:arr(obj({orderId:identifier,won:signed})),transactions:arr(obj({transactionId:identifier,orderId:identifier,won:signed}))});
const consentPurpose=obj({purpose:identifier,versions:arr(identifier,100,1),currentVersion:identifier});
const consentEvent=obj({eventId:identifier,sequence:integer(1),purpose:identifier,action:enumeration('grant','withdraw'),version:identifier,at:instant},['eventId','sequence','purpose','action','at']);
const processRow=obj({ref:identifier,purpose:str(),items:arr(str(100),30),retention:nullable(str()),basis:nullable(str()),evidenceRef:nullable(identifier)},['ref','purpose','items']);
const clause=arr(obj({id:identifier,text:str(5000)}),300);
export const skillSchemas={
 'kr-annual-leave':obj({asOf:day,events:arr(obj({ref:identifier,date:day,kind:enumeration('grant','use','expire'),grantRef:identifier,minutes:integer(1,100000000),evidenceRef:identifier}),1000)}),
 'kr-severance-estimate':obj({asOf:day,eligibility:enumeration('user-confirmed','unconfirmed','not-applicable'),serviceDays:integer(1,50000),wageBasisDays:integer(1,3660),wageTotalWon:amount,ordinaryDailyWon:amount,rounding,basisRef:identifier}),
 'kr-income-tax-prep':obj({taxYear:integer(1900,9999),records:arr(obj({ref:identifier,date:day,kind:enumeration('income','expense'),scope:enumeration('business','non-business','unclassified'),amountWon:signed,evidenceRef:nullable(identifier)},['ref','date','kind','scope','amountWon']),1000)}),
 'kr-quotation':quote,
 'kr-transaction-statement':quote,
 'kr-business-profit':obj({price:amount,variableCost:amount,fixedCost:amount,units:integer()}),
 'kr-vat-estimate':obj({rounding,sales:taxable,deductiblePurchases:taxable}),
 'kr-withholding-estimate':obj({gross:amount,nationalRateBps:bps,localRateBpsOfGross:bps,rounding}),
 'kr-payroll-statement':obj({earnings:arr(amount),deductions:arr(amount)}),
 'kr-seller-profit':seller,
 'kr-inventory-analysis':inventory,
 'kr-household-budget':obj({income:arr(amount),expenses:arr(amount),savings:arr(amount)},['income','expenses']),
 'kr-car-cost':obj({annualKm:integer(),milliKmPerUnit:integer(1),pricePerUnit:amount,annualFixedCosts:arr(amount),annualDepreciation:amount},['annualKm','milliKmPerUnit','pricePerUnit','annualFixedCosts']),
 'kr-brokerage-fee':obj({transactionBase:amount,rateBps:bps,cap:nullable(amount),rounding},['transactionBase','rateBps','rounding']),
 'kr-pii-masking':obj({type:enumeration('phone','account','resident-id','name','email','other'),value:str(1000),visibleSuffix:integer(0,4)},['type','value']),
 'kr-korean-search':obj({query:str(200),mode:enumeration('contains','initial'),items:arr(str(5000))},['query','items']),
 'kr-privacy-audit':obj({files:auditFiles}),
 'kr-service-launch':obj({items:checklist(launchKeys)}),
 'kr-ecommerce-compliance':obj({items:checklist(commerceKeys)}),
 'kr-consent-history':obj({purposes:arr(consentPurpose,100,1),events:arr(consentEvent)}),
 'kr-product-disclosure':obj({required:arr(obj({key:identifier,allowNotApplicable:bool}),300,1),fields:arr(obj({key:identifier,status:enumeration('provided','unknown','not-applicable'),evidenceRef:nullable(identifier)},['key','status']),300)}),
 'kr-evidence-organizer':obj({records:arr(obj({ref:identifier,eventDate:day,sha256:nullable({type:'string',pattern:'^[0-9a-fA-F]{64}$'})},['ref','eventDate']))}),
 'kr-kst-deadline':obj({deadline:instant,asOf:instant}),
 'kr-business-number-format':obj({value:str(30)}),
 'kr-korean-csv':obj({text:str(500000)}),
 'kr-korean-currency':obj({won:signed}),
 'kr-settlement-reconcile':settlement,
 'kr-source-evidence':obj({asOf:day,records:arr(obj({ref:identifier,effectiveFrom:nullable(day),effectiveTo:nullable(day),accessedOn:nullable(day),verification:enumeration('verified','unverified')},['ref','verification']),300)}),
 'kr-pii-security':obj({actorId:identifier,screenId:identifier,fieldId:identifier,recordRef:identifier,requestId:identifier,asOf:instant,reasonCode:nullable(identifier),allowedReasons:arr(identifier,100),permissions:arr(obj({actorId:identifier,screenId:identifier,fieldId:identifier,recordRef:identifier,effect:enumeration('allow','deny'),validFrom:instant,validUntil:instant}),1000)},['actorId','screenId','fieldId','recordRef','requestId','asOf','allowedReasons','permissions']),
 'kr-privacy-policy':obj({service:str(100),controller:str(100),asOf:day,processing:arr(processRow,100),transfer:nullable(str(3000)),processors:nullable(str(3000)),rights:nullable(str(3000)),deletion:nullable(str(3000)),security:nullable(str(3000)),children:nullable(str(3000)),contact:nullable(str(3000)),tracking:nullable(str(3000))},['service','controller','asOf','processing']),
 'kr-official-letter':obj({title:str(150),recipient:str(150),sender:str(150),date:day,body:arr(str(3000),50,1),attachments:arr(str(300),30)},['title','recipient','sender','date','body']),
 'kr-law-diff':obj({beforeDate:day,afterDate:day,before:clause,after:clause}),
 'kr-business-days':obj({start:day,end:day,weekendIsoDays:arr(integer(1,7),7),excludedDates:arr(day,3660)}),
 'kr-tax-calendar':obj({asOf:day,events:arr(obj({ref:identifier,dueDate:day,title:str(150),sourceRef:identifier,verification:enumeration('confirmed','unconfirmed')}),200)})
};
const piiPolicy=skillSchemas['kr-pii-security'].properties;
const piiCase=obj({
 actorId:piiPolicy.actorId,screenId:piiPolicy.screenId,fieldId:piiPolicy.fieldId,
 recordRef:piiPolicy.recordRef,requestId:piiPolicy.requestId,asOf:piiPolicy.asOf,
 reasonCode:piiPolicy.reasonCode,
 expectedDecision:enumeration('allow-simulation','deny'),
 expectedReason:enumeration('policy-match','explicit-deny','no-active-permission','reason-not-allowed')
},['actorId','screenId','fieldId','recordRef','requestId','asOf','expectedDecision']);
const portfolioOverride=obj({sku:identifier,price:integer(1),costs:arr(amount),feeRateBps:bps,rounding},['sku']);
const portfolioScenario=obj({id:identifier,quantities:arr(obj({sku:identifier,units:integer()}),100,1),economicsOverrides:arr(portfolioOverride,100,1)},['id','quantities']);
const portfolioGoal={anyOf:[
 obj({id:identifier,kind:enumeration('fixed-mix'),targetProfitWon:amount,quantities:arr(obj({sku:identifier,units:integer()}),100,1),maxBundles:integer()}),
 obj({id:identifier,kind:enumeration('single-price'),targetProfitWon:amount,sku:identifier,minPriceWon:integer(1),maxPriceWon:integer(1),priceStepWon:integer(1)})
]};
const sellerPortfolio=obj({sharedFixedCostWon:amount,targetProfitWon:amount,scenarios:arr(portfolioScenario,10),goalPlans:arr(portfolioGoal,10,1)},['sharedFixedCostWon']);
export const workflowSchemas={
 'seller-review':obj({period:obj({start:day,end:day}),products:arr(obj({sku:identifier,economics:seller,plannedUnits:nullable(integer()),inventory:nullable(inventory)},['sku','economics']),100,1),settlement:nullable(settlement),portfolio:sellerPortfolio},['period','products']),
 'launch-review':obj({asOf:day,items:checklist(launchKeys),files:nullable(auditFiles)},['asOf']),
 'pii-access-review':obj({policyRef:identifier,allowedReasons:piiPolicy.allowedReasons,permissions:piiPolicy.permissions,cases:arr(piiCase,100,1)})
};
const contractTarget={type:'string',maxLength:80,pattern:'^(?:kr-[a-z0-9]+(?:-[a-z0-9]+)*|workflow:[a-z0-9]+(?:-[a-z0-9]+)*)$'};
const planStepId={type:'string',minLength:1,maxLength:32,pattern:'^[a-z][a-z0-9-]{0,31}$',description:'Short pseudonymous step identifier.'};
const planInput={type:'object',properties:{},required:[],additionalProperties:true};
const bindingField={type:'string',minLength:1,maxLength:64,pattern:'^[a-zA-Z][a-zA-Z0-9]*$'};
const planBinding=obj({fromStep:planStepId,fromField:bindingField,toField:bindingField});
const planStep=obj({id:planStepId,target:contractTarget,dependsOn:arr(planStepId,19),input:planInput,bindings:arr(planBinding,16,1)},['id','target']);
export const discoverySchemas={
 kr_plan_workflow:obj({recipe:planStepId,steps:arr(planStep,20,1),inputs:arr(obj({stepId:planStepId,input:planInput}),20)},[]),
 kr_skill_contract:obj({target:contractTarget}),
 kr_validate_input:obj({target:contractTarget,input:{type:'object',properties:{},required:[],additionalProperties:true}}),
 kr_search_skills:obj({query:str(300),helpersOnly:bool,limit:integer(1,30)},['query']),
 kr_get_skill:obj({name:{type:'string',pattern:'^kr-[a-z0-9]+(?:-[a-z0-9]+)*$',maxLength:64}}),
 kr_list_packs:obj({}),
 kr_route_task:obj({query:str(500),helpersOnly:bool,limit:integer(1,10)},['query'])
};
// This intentionally supports only the small vocabulary above; no remote $refs,
// user-provided schemas, implicit coercion or evaluation.
export function matches(schema,value){
 if(schema.anyOf)return schema.anyOf.some(s=>matches(s,value));
 if(schema.enum&&!schema.enum.includes(value))return false;
 switch(schema.type){
  case 'null':return value===null;
  case 'boolean':return typeof value==='boolean';
  case 'integer':return Number.isSafeInteger(value)&&(schema.minimum===undefined||value>=schema.minimum)&&(schema.maximum===undefined||value<=schema.maximum);
  case 'string':return typeof value==='string'&&(schema.minLength===undefined||Array.from(value).length>=schema.minLength)&&(schema.maxLength===undefined||Array.from(value).length<=schema.maxLength)&&(!schema.pattern||new RegExp(schema.pattern,'u').test(value));
  case 'array':return Array.isArray(value)&&value.length>=schema.minItems&&value.length<=schema.maxItems&&value.every(v=>matches(schema.items,v));
  case 'object':{
   if(!value||typeof value!=='object'||Array.isArray(value))return false;
   const keys=Object.keys(value);
   if(schema.required.some(k=>!Object.hasOwn(value,k)))return false;
   if(schema.additionalProperties===false&&keys.some(k=>!Object.hasOwn(schema.properties,k)))return false;
   return keys.every(k=>Object.hasOwn(schema.properties,k)?matches(schema.properties[k],value[k]):schema.additionalProperties===true);
  }
  default:return false;
 }
}
