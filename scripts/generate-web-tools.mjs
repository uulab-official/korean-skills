// SPDX-License-Identifier: Apache-2.0
import {readFileSync,writeFileSync} from 'node:fs';
import {realpathSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
export const browserConfigs=[
  {
    "name": "kr-seller-profit",
    "title": "쇼핑몰 판매 마진",
    "fields": {
      "price": "판매가 (원)",
      "costs": "단위당 비용 목록 (원)",
      "feeRateBps": "수수료 (bps)",
      "rounding": "수수료 반올림",
      "fixedCost": "기간 고정비 (원)"
    },
    "results": [
      [
        "contribution",
        "상품당 공헌이익",
        "won"
      ],
      [
        "marginBps",
        "공헌이익률",
        "bps"
      ],
      [
        "fee",
        "판매 수수료",
        "won"
      ],
      [
        "totalVariableCost",
        "단위 변동비",
        "won"
      ],
      [
        "breakEvenUnits",
        "손익분기 수량",
        "count"
      ]
    ],
    "note": "100bps = 1%. 수수료와 세금 처리 기준은 직접 확인하고 비용을 중복 입력하지 마세요."
  },
  {
    "name": "kr-business-profit",
    "title": "사업 손익분기점",
    "fields": {
      "price": "단위 판매가 (원)",
      "variableCost": "단위 변동비 (원)",
      "fixedCost": "기간 고정비 (원)",
      "units": "예상 판매 수량"
    },
    "results": [
      [
        "profitBeforeTax",
        "예상 세전 손익",
        "won"
      ],
      [
        "revenue",
        "예상 매출",
        "won"
      ],
      [
        "contributionPerUnit",
        "단위 공헌이익",
        "won"
      ],
      [
        "breakEvenUnits",
        "손익분기 수량",
        "count"
      ]
    ],
    "note": "단순 공헌이익 모델이며 실제 순이익이나 현금흐름과 다를 수 있습니다."
  },
  {
    "name": "kr-inventory-analysis",
    "title": "재고·발주량",
    "fields": {
      "observedDays": "판매 관측 일수",
      "soldUnits": "관측 기간 판매량",
      "stock": "현재 재고",
      "incoming": "입고 예정 수량",
      "reserved": "예약·할당 수량",
      "leadDays": "입고 리드타임 (일)",
      "safetyUnits": "안전재고 수량",
      "packSize": "포장 단위"
    },
    "results": [
      [
        "suggestedOrderUnits",
        "발주 검토 수량",
        "count"
      ],
      [
        "inventoryPosition",
        "재고 포지션",
        "count"
      ],
      [
        "leadDemandUnits",
        "리드타임 수요",
        "count"
      ],
      [
        "reorderPoint",
        "발주점",
        "count"
      ],
      [
        "stockDaysFloor",
        "현재 재고일수 (내림)",
        "days"
      ]
    ],
    "note": "평균 수요 모델입니다. 계절성·품절·실제 발주 조건은 별도 검토해야 합니다."
  },
  {
    "name": "kr-household-budget",
    "title": "생활비·가계 예산",
    "fields": {
      "income": "순수입 목록 (원)",
      "expenses": "지출 목록 (원)",
      "savings": "저축 배분 목록 (원)"
    },
    "results": [
      [
        "unallocated",
        "저축 배분 후 잔여",
        "won"
      ],
      [
        "income",
        "전체 순수입",
        "won"
      ],
      [
        "expenses",
        "전체 지출",
        "won"
      ],
      [
        "surplusBeforeSavings",
        "저축 전 잉여",
        "won"
      ]
    ],
    "note": "카드 결제와 이체를 중복 집계하지 마세요. 계좌 원문은 입력하지 마세요."
  },
  {
    "name": "kr-car-cost",
    "title": "자동차 유지비",
    "fields": {
      "annualKm": "연간 주행거리 (km)",
      "milliKmPerUnit": "연비·전비 × 1000",
      "pricePerUnit": "연료·충전 단가 (원/L 또는 원/kWh)",
      "annualFixedCosts": "연간 고정비 목록 (원)",
      "annualDepreciation": "연간 감가 (원)"
    },
    "results": [
      [
        "monthlyCashCost",
        "월평균 현금 유지비",
        "won"
      ],
      [
        "annualCashCost",
        "연간 현금 유지비",
        "won"
      ],
      [
        "annualEconomicCost",
        "감가 포함 연간 비용",
        "won"
      ],
      [
        "energyCost",
        "연료·충전비",
        "won"
      ]
    ],
    "note": "연비 12km/L는 12000으로 입력합니다. 보험·세금·정비비는 직접 확인한 값을 사용하세요."
  },
  {
    "name": "kr-korean-currency",
    "title": "한국식 원화 표기",
    "fields": {
      "won": "원화 금액 (원)"
    },
    "results": [
      [
        "koreanUnits",
        "한국식 금액",
        "text"
      ],
      [
        "comma",
        "천 단위 표기",
        "text"
      ]
    ],
    "note": "환율 변환이나 법정 증서의 한글 숫자 표기는 제공하지 않습니다."
  },
  {
    "name": "kr-quotation",
    "title": "견적 금액 계산",
    "fields": {
      "rounding": "세액 반올림",
      "lines": "품목별 공급가·수량·세율 (JSON 배열)"
    },
    "results": [
      [
        "total",
        "총 견적 금액",
        "won"
      ],
      [
        "supply",
        "공급가액 합계",
        "won"
      ],
      [
        "tax",
        "세액 합계",
        "won"
      ]
    ],
    "note": "품목의 kind는 sale/return, taxRateBps는 확인한 세율입니다. 세금계산서 발급 기능이 아닙니다."
  },
  {
    "name": "kr-vat-estimate",
    "title": "부가세 예상 계산",
    "fields": {
      "rounding": "세액 반올림",
      "sales": "매출 공급가·세율 (JSON 배열)",
      "deductiblePurchases": "공제 가능 매입 공급가·세율 (JSON 배열)"
    },
    "results": [
      [
        "netEstimate",
        "예상 순세액",
        "won"
      ],
      [
        "outputTax",
        "매출 세액",
        "won"
      ],
      [
        "deductibleInputTax",
        "공제 가능 매입세액",
        "won"
      ]
    ],
    "note": "예제 세율은 합성 입력값입니다. 간이과세·공제 가능 여부·실제 신고액을 판정하지 않습니다."
  },
  {
    "name": "kr-withholding-estimate",
    "title": "원천징수 예상 계산",
    "fields": {
      "gross": "총 지급액 (원)",
      "nationalRateBps": "국세율 (bps)",
      "localRateBpsOfGross": "지급액 기준 지방세율 (bps)",
      "rounding": "세액 반올림"
    },
    "results": [
      [
        "net",
        "예상 실수령액",
        "won"
      ],
      [
        "nationalTax",
        "국세",
        "won"
      ],
      [
        "localTax",
        "지방세",
        "won"
      ],
      [
        "gross",
        "총 지급액",
        "won"
      ]
    ],
    "note": "소득 종류별 적용 세율을 직접 확인해야 합니다. 모든 프리랜서에 동일 세율을 적용하지 않습니다."
  },
  {
    "name": "kr-payroll-statement",
    "title": "급여 지급액 계산",
    "fields": {
      "earnings": "급여 항목 목록 (원)",
      "deductions": "공제 항목 목록 (원)"
    },
    "results": [
      [
        "net",
        "차인 지급액",
        "won"
      ],
      [
        "gross",
        "지급 항목 합계",
        "won"
      ],
      [
        "deductions",
        "공제 항목 합계",
        "won"
      ]
    ],
    "note": "사회보험·세금·가산임금을 자동 산정하거나 법정 임금명세서를 발급하지 않습니다."
  },
{
  "name": "kr-annual-leave",
  "title": "연차 기록 잔액",
  "fields": {
    "asOf": "검토 기준일 (YYYY-MM-DD)",
    "events": "발생·사용·기록 소멸 내역 (JSON 배열)"
  },
  "results": [
    [
      "balanceMinutes",
      "기록상 잔여",
      "minutes"
    ],
    [
      "grantedMinutes",
      "발생 기록 합계",
      "minutes"
    ],
    [
      "usedMinutes",
      "사용 기록 합계",
      "minutes"
    ],
    [
      "recordedExpiredMinutes",
      "기록된 소멸",
      "minutes"
    ],
    [
      "eventsProcessed",
      "처리 기록",
      "count"
    ]
  ],
  "tables": [
    {
      "source": "grants",
      "title": "발생 건별 기록 잔액",
      "columns": [
        [
          "grantRef",
          "발생 참조",
          "text"
        ],
        [
          "grantedOn",
          "발생일",
          "text"
        ],
        [
          "grantedMinutes",
          "발생",
          "minutes"
        ],
        [
          "usedMinutes",
          "사용",
          "minutes"
        ],
        [
          "recordedExpiredMinutes",
          "기록 소멸",
          "minutes"
        ],
        [
          "balanceMinutes",
          "잔여",
          "minutes"
        ],
        [
          "grantEvidenceRef",
          "증빙 참조",
          "text"
        ]
      ]
    }
  ],
  "note": "가명 참조값과 날짜순으로 정리한 기록만 입력하세요. 분 단위 원장 잔액이며 법정 발생 일수나 소멸의 적법성을 판정하지 않습니다."
},
{
  "name": "kr-severance-estimate",
  "title": "퇴직금 예상 시나리오",
  "fields": {
    "asOf": "검토 기준일 (YYYY-MM-DD)",
    "eligibility": "대상 여부 (사용자 확인 상태)",
    "serviceDays": "확인한 재직 일수",
    "wageBasisDays": "평균임금 산정 일수",
    "wageTotalWon": "확인한 산정 기간 임금 (원)",
    "ordinaryDailyWon": "확인한 1일 통상임금 (원)",
    "rounding": "최종 금액 반올림",
    "basisRef": "가명 임금 근거 참조"
  },
  "results": [
    [
      "estimateBeforeTaxWon",
      "세전 예상 금액",
      "won"
    ],
    [
      "eligibility",
      "대상 여부 확인 상태",
      "status"
    ],
    [
      "selectedBasis",
      "산식에 선택된 기준",
      "status"
    ],
    [
      "serviceDays",
      "입력 재직 일수",
      "days"
    ],
    [
      "ordinaryDailyWon",
      "입력 1일 통상임금",
      "won"
    ]
  ],
  "note": "사용자가 대상임을 확인한 경우에만 추정액을 표시합니다. 자격·산정 기간·임금 구성·실제 지급액·세금을 검증하거나 결정하지 않습니다."
},
{
  "name": "kr-income-tax-prep",
  "title": "소득세 자료 분류",
  "fields": {
    "taxYear": "귀속연도",
    "records": "가명 수입·지출 내역 (JSON 배열)"
  },
  "results": [
    [
      "businessRecordedNetWon",
      "사업 기록 수입−지출",
      "won"
    ],
    [
      "recordCount",
      "입력 기록 수",
      "count"
    ],
    [
      "missingEvidenceRefs",
      "증빙 누락 기록",
      "listCount"
    ],
    [
      "unclassifiedRefs",
      "미분류 기록",
      "listCount"
    ],
    [
      "repeatedEvidence",
      "중복 사용 증빙 참조",
      "listCount"
    ]
  ],
  "tables": [
    {
      "source": "totals",
      "entries": true,
      "title": "제공된 수입·지출 분류 합계",
      "columns": [
        [
          "kind",
          "구분",
          "status"
        ],
        [
          "business",
          "사업",
          "won"
        ],
        [
          "non-business",
          "사업 외",
          "won"
        ],
        [
          "unclassified",
          "미분류",
          "won"
        ],
        [
          "all",
          "전체",
          "won"
        ]
      ]
    },
    {
      "source": "records",
      "title": "거래별 검토 내역",
      "columns": [
        [
          "ref",
          "거래 참조",
          "text"
        ],
        [
          "date",
          "일자",
          "text"
        ],
        [
          "kind",
          "구분",
          "status"
        ],
        [
          "scope",
          "분류",
          "status"
        ],
        [
          "amountWon",
          "기록 금액",
          "won"
        ],
        [
          "evidenceRef",
          "증빙 참조",
          "text"
        ],
        [
          "reviewFlags",
          "검토 사항",
          "flags"
        ]
      ]
    },
    {
      "source": "repeatedEvidence",
      "title": "여러 거래에서 사용한 증빙",
      "columns": [
        [
          "evidenceRef",
          "증빙 참조",
          "text"
        ],
        [
          "recordRefs",
          "연결 거래",
          "refs"
        ]
      ]
    }
  ],
  "note": "수입·지출의 귀속연도 및 가명 참조를 확인하세요. 음수는 조정 기록입니다. 기록 순액은 과세소득·필요경비·납부세액이 아니며 신고하지 않습니다."
},
{
  "name": "kr-settlement-reconcile",
  "title": "판매 정산 대사",
  "fields": {
    "expected": "주문별 기대 정산액 (JSON 배열)",
    "transactions": "가명 거래별 실제 정산액 (JSON 배열)"
  },
  "results": [
    [
      "deltaWon",
      "실정산−기대 차이",
      "won"
    ],
    [
      "expectedWon",
      "기대 정산 합계",
      "won"
    ],
    [
      "actualWon",
      "입력 실정산 합계",
      "won"
    ],
    [
      "unmatchedCount",
      "불일치 주문",
      "count"
    ]
  ],
  "tables": [
    {
      "source": "rows",
      "title": "주문별 정산 대사",
      "columns": [
        [
          "orderId",
          "주문 참조",
          "text"
        ],
        [
          "expectedWon",
          "기대 금액",
          "won"
        ],
        [
          "actualWon",
          "입력 실정산",
          "won"
        ],
        [
          "deltaWon",
          "차이",
          "won"
        ],
        [
          "state",
          "대사 상태",
          "status"
        ]
      ]
    }
  ],
  "note": "가명 주문·거래 참조와 원화 정수만 사용하세요. 환불·조정은 음수로 입력합니다. 누락 거래와 실제 0원 거래를 구분하며 판매 채널 조회나 회계 승인을 하지 않습니다."
},
{
  "name": "kr-business-days",
  "title": "영업일·업무일 계산",
  "fields": {
    "start": "시작일 (YYYY-MM-DD)",
    "end": "종료일 (YYYY-MM-DD)",
    "weekendIsoDays": "휴무 요일 (월=1, 일=7)",
    "excludedDates": "추가 제외 날짜 (JSON 배열)"
  },
  "results": [
    [
      "workingDays",
      "업무일",
      "days"
    ],
    [
      "inclusiveDays",
      "시작·종료 포함 전체",
      "days"
    ],
    [
      "weekendDays",
      "휴무 요일",
      "days"
    ],
    [
      "excludedOnWorkingDays",
      "업무일에 해당하는 제외일",
      "days"
    ],
    [
      "excludedOnWeekend",
      "휴무일과 중복된 제외일",
      "days"
    ]
  ],
  "note": "시작일과 종료일을 포함합니다. 사용자 확인 휴무 요일·날짜만 사용합니다. 공식 공휴일 자동 조회나 법정 마감일 계산은 하지 않습니다."
},
{
  "name": "kr-brokerage-fee",
  "title": "부동산 중개보수 상한 계산",
  "fields": {
    "transactionBase": "확인한 거래 기준액 (원)",
    "rateBps": "확인한 상한 요율 (bps)",
    "cap": "확인한 별도 상한액 (원)",
    "rounding": "금액 반올림"
  },
  "results": [
    [
      "upperLimitBeforeVat",
      "입력 기준 부가세 제외 상한",
      "won"
    ]
  ],
  "note": "거래 종류·지역·시점별 기준액·요율·상한을 직접 확인하세요. 예제는 합성 입력입니다. 실제 합의 보수, 부가세 또는 법정 상한을 자동 결정하지 않습니다."
}
];
export function generateWebEngine(catalog,fixtures,packs,schemaSource,sources,configs,jsonBoundarySource){
 const byName=new Map(catalog.skills.map(s=>[s.name,s])),byFixture=new Map(fixtures.map(f=>[f.skill,f])),literal=v=>JSON.stringify(v);
 const allowed=new Set(["import {readSync,realpathSync} from 'node:fs';","import {readFileSync} from 'node:fs';", "import {realpathSync} from 'node:fs';","import {resolve} from 'node:path';","import {pathToFileURL} from 'node:url';"]);
 const compiled=[];
 for(const c of configs){
  const s=byName.get(c.name),f=byFixture.get(c.name);
  if(!s||s.status!=="helper-preview"||!f||!sources[c.name])throw new Error("Missing browser tool: "+c.name);
  const source=sources[c.name].replace(/\r\n/g,"\n");
  const mark=/^export const run=([A-Za-z_$][\w$]*);[ \t]*$/m.exec(source);
  if(!mark||!source.slice(mark.index+mark[0].length).trimStart().startsWith("if(process.argv[1]"))throw new Error("Unexpected helper module shape: "+c.name);
  const body=source.slice(0,mark.index).split("\n").filter(line=>{if(!line.startsWith("import "))return true;if(!allowed.has(line))throw new Error("Unexpected import: "+c.name);return false;}).join("\n");
  if(/^\s*(?:import|export)\b/m.test(body)||/\b(?:process|require|Buffer|globalThis|fetch|XMLHttpRequest|WebSocket|eval|Function|document|window|localStorage|sessionStorage|indexedDB)\b/.test(body))throw new Error("Unsupported browser dependency: "+c.name);
  compiled.push(literal(c.name)+":(()=>{\n"+body+"\nreturn "+mark[1]+";\n})()");
 }
 const schema=schemaSource.replace(/\r\n/g,"\n").replace(/^export (const|function) /gm,"$1 ");
 if(/^\s*(?:import|export)\b/m.test(schema))throw new Error("Unexpected schema dependency");
 const treeStart=jsonBoundarySource.indexOf('export function safeJsonTree(');
 if(treeStart<0)throw new Error('Missing shared JSON tree boundary');
 const tree=jsonBoundarySource.slice(treeStart).replace(/\r\n/g,'\n').replace(/^export /gm,'').trimEnd();
 if(/^\s*(?:import|export)\b/m.test(tree)||/\b(?:process|require|Buffer|globalThis|fetch|eval|Function)\b/.test(tree))throw new Error('Unexpected browser tree dependency');
 const inputBoundary=tree+'\n'+"const MAX_INPUT_BYTES=1000000;\nfunction utf8Bytes(text){\n if(typeof text!=='string')throw new Error('입력 텍스트 형식을 확인해 주세요.');\n if(text.length>MAX_INPUT_BYTES)return MAX_INPUT_BYTES+1;\n let n=0;\n for(const char of text){\n  const cp=char.codePointAt(0);n+=cp<0x80?1:cp<0x800?2:cp<0x10000?3:4;\n  if(n>MAX_INPUT_BYTES)return n;\n }\n return n;\n}\nfunction checkText(text){\n if(utf8Bytes(text)>MAX_INPUT_BYTES)throw new Error('입력은 UTF-8 기준 1,000,000바이트 이하여야 합니다.');\n}\nfunction checkTree(value){\n if(!safeJsonTree(value))throw new Error('JSON 깊이, 항목 수, 숫자 또는 예약 속성을 확인해 주세요.');\n}\nfunction parseValue(text){\n checkText(text);\n let value;try{value=JSON.parse(text);}catch{throw new Error('JSON 문법을 확인해 주세요.');}\n checkTree(value);return value;\n}\nfunction validateInput(value){\n if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('JSON 객체를 입력해 주세요.');\n checkTree(value);checkText(JSON.stringify(value));return value;\n}\nfunction parseInput(text){return validateInput(parseValue(text));}\nfunction editableField(name,key,value){\n if(!known.has(name))return false;\n const properties=schemaModule.skillSchemas[name].properties;\n return Object.hasOwn(properties,key)&&schemaModule.matches(properties[key],value);\n}\n";
 const info=configs.map(c=>({...c,example:byFixture.get(c.name).input,category:byName.get(c.name).categoryTitle,description:byName.get(c.name).description}));
 const safePacks=packs.map(p=>({id:p.id,title:p.title,description:p.description,skills:p.skills.map(name=>{const s=byName.get(name);if(!s)throw new Error("Unknown pack member");return {name,title:s.title,helper:s.status==="helper-preview"};})}));
 return "// Generated by scripts/generate-web-tools.mjs. Do not edit.\n// SPDX-License-Identifier: Apache-2.0\n(function(){'use strict';\nconst schemaModule=(()=>{\n"+schema+"\nreturn {skillSchemas,matches};\n})();\nconst runners=Object.freeze({\n"+compiled.join(",\n")+"\n});\nconst tools="+literal(info)+";\nconst packs="+literal(safePacks)+";\nconst known=new Map(tools.map(t=>[t.name,t]));\nfunction clone(value){return JSON.parse(JSON.stringify(value));}\nfunction listTools(){return clone(tools.map(t=>({...t,schema:schemaModule.skillSchemas[t.name]})));}\n"+inputBoundary+"function execute(name,input){if(!known.has(name))throw new Error('등록되지 않은 웹 도구입니다.');validateInput(input);if(!schemaModule.matches(schemaModule.skillSchemas[name],input))throw new Error('입력 형식 또는 범위를 확인해 주세요.');return runners[name](input);}\nglobalThis.KoreanSkillsWeb=Object.freeze({version:"+literal(catalog.version)+",listTools,listPacks:()=>clone(packs),execute,parseInput,parseValue,validateInput,editableField});\n})();\n";
}
export function generateFromRepository(){
 const root=new URL('../',import.meta.url),read=p=>readFileSync(new URL(p,root),'utf8');
 const catalog=JSON.parse(read('catalog.json')),fixtures=['helpers','v02','v07','v12'].flatMap(n=>JSON.parse(read('tests/fixtures/'+n+'.json'))),packs=JSON.parse(read('packs.json')).packs;
 const sources=Object.fromEntries(browserConfigs.map(c=>[c.name,read('skills/'+c.name+'/scripts/run.mjs')]));
 return generateWebEngine(catalog,fixtures,packs,read('scripts/mcp-schemas.mjs'),sources,browserConfigs,read('scripts/json-boundary.mjs'));
}
if(process.argv[1]&&(()=>{try{return import.meta.url===pathToFileURL(resolve(process.argv[1])).href||import.meta.url===pathToFileURL(realpathSync(resolve(process.argv[1]))).href;}catch{return false;}})()){
 const target=new URL('../apps/website/tools-engine.js',import.meta.url),content=generateFromRepository();
 if(process.argv.includes('--check')){
  if(readFileSync(target,'utf8').replace(/\r\n/g,'\n')!==content){console.error('Generated browser engine is out of date');process.exitCode=1;}else console.log('Browser engine is synchronized.');
 }else{writeFileSync(target,content);console.log('Generated '+fileURLToPath(target));}
}
