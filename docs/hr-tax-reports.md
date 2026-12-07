# 직원별 인사 및 소득세 자료 검토 보고서 (v0.13 Preview)

기존 연차·퇴직금·종합소득세 자료 계산기를 실제 전달 가능한 보고서로 결합한다. 가명 ID와 사용자 제공 근거만 사용하며 외부 API, AI 호출, 실제 지급, 신고 또는 승인을 수행하지 않는다. Node.js 22+만 필요하다.

## 실행

```sh
node scripts/ks.mjs reports
node scripts/ks.mjs report-example hr-review
node scripts/ks.mjs report hr-review --out ../hr-review < examples/reports/hr-review.json
node scripts/ks.mjs report tax-prep-review --out ../tax-review < examples/reports/tax-prep-review.json
node scripts/ks.mjs verify-report-input ../hr-review < examples/reports/hr-review.json
```

`--out`을 생략하면 JSON 미리보기만 출력한다. 출력 폴더는 저장소 밖의 신규 경로로 지정하며 부모 폴더가 존재해야 한다. 실제 직원·거래 정보는 넣지 말고 가명 자료만 사용한다.

## 직원별 인사 검토

공통 envelope는 reportDate, input, sources, bindings를 받는다. input.employees는 1~100명으로 제한한다. 각 항목:

- employeeRef: 1~40자 영숫자 및 점/밑줄/하이픈 가명 참조. 중복 금지.
- leave: 선택 또는 null. 기존 kr-annual-leave 입력을 사용하며 asOf가 reportDate와 같아야 한다. 전체 직원 합계 최대 1,000개 이벤트.
- severance: 선택 또는 null. 기존 kr-severance-estimate 입력과 동일하며 asOf 일치.
- wageBasisPeriod: severance를 제공할 때 필수인 start/end 날짜 범위. 끝은 reportDate 이전 또는 같아야 하며 사용자 입력 산정 일수가 범위를 초과하면 거부한다.

연차 이벤트별로 원장 근거를 보존하고, 직원별 발생 단위 잔액·사용·기록된 소멸을 대조한다. leave가 없으면 missing-input, 빈 events 배열은 입력된 기록이 비어 있다는 뜻이다. 연차 원장 전체의 사용자 확인 증빙을 employee:<직원 참조>:leave 범위에 연결하고 각 이벤트의 evidenceRef를 employee:<직원 참조>:leave:event:<이벤트 참조> 범위에 연결한다. 퇴직금 근거는 employee:<직원 참조>:severance 범위에서 사용자 입력 임금 산정 기간을 기준으로 점검한다.

퇴직금 산술 예상액은 user-confirmed 입력일 때만 계산하고 실제 지급 또는 법적 지급 의무와 구분한다. 출처가 누락되거나 유효기간이 맞지 않으면 검토 상태를 표시하며 산술값을 실제 지급액으로 바꾸지 않는다. 직원별 예상액을 회사의 확정 지급채무로 합산하지 않는다. 법정 연차 발생·소멸, 퇴직금 산정 근로기간·임금·대상 여부·세금은 공식 자료와 전문가 검토가 필요하다.

## 귀속연도 소득세 자료 검토

input은 기존 kr-income-tax-prep의 taxYear, records를 사용한다. reportDate까지의 입력 기록만 허용하며 미래 연도나 해당 시점 이후의 거래는 거부한다. 과거 연도는 연말까지, 현재 연도는 reportDate까지 월별 기록과 금액을 정리한다.

사업/비사업/미분류 수입·지출, 음수 조정, 증빙 누락, 반복 사용 증빙, 근거 적용기간 불일치를 거래별로 확인한다. 입력 날짜의 출처는 record:<거래 참조> 범위에 연결한다. 전체 입력 기간의 근거는 tax-year-coverage 범위에 별도로 연결할 수 있다. 빈 달의 0원은 해당 월에 제공된 기록 합계일 뿐 실제 거래가 없었다는 뜻이 아니다. 사업 분류 기록 차액은 과세표준·필요경비 인정액·세법상 소득금액·세액과 다르다.

## 출력과 검증

공통 report.json, report.md, report.html, evidence.csv, sources.csv 및 manifest.json 외 아래 파일을 제공한다.

| 보고서 | 추가 CSV |
|---|---|
| hr-review | hr-summary.csv, leave-grants.csv, leave-events.csv, severance-estimates.csv |
| tax-prep-review | tax-summary.csv, tax-monthly.csv, tax-records.csv, tax-shared-evidence.csv |

CSV는 UTF-8 BOM, CRLF, 인용 및 수식 선두문자 완화 처리를 적용한다. HTML은 A4 인쇄용 정적 문서이며 실제 인쇄 레이아웃은 확인한다. 기존 보고서 세 종류도 유지한다.

`verify-report`는 파일과 unsigned SHA-256 manifest의 일치 여부를 검증한다. 공격자가 파일과 manifest를 함께 다시 작성하면 단순 해시 확인만으로는 원본 여부를 알 수 없다. `verify-report-input`은 현재 런타임과 동일한 보고서 버전에서 사용자가 별도로 제공한 원본 입력을 재실행하고 모든 출력 파일(Manifest 포함)을 바이트 단위로 비교한다. 동일한 버전의 동일 입력·정상 상태의 로컬 폴더를 사용한다. 재생성 성공도 원본 입력의 진정성이나 외부 근거의 인증을 의미하지 않는다.

공통 report/workflow CLI의 표준입력은 최대 1,000,000바이트까지 읽으며 잘못된 UTF-8을 거부한다. 별도 실행 도구의 제한은 각 가이드를 따른다.

[기존 보고서 규격](reports.md) · [개별 인사·세무 도구](hr-tax-tools.md)

## 급여 기간별 지급·공제 기록과 지급액 대사 (선택)

기존 `hr-review`의 `input.payrollPeriod`에 start/end(포함, 최대 366일, 종료일은 reportDate 이하)를 제공하면 급여 검토를 추가한다. 각 직원의 선택적 `payroll`은 `earnings`(1~100행), `deductions`(0~100행), 선택적 `payment` 객체를 가진다. 지급·공제 행은 가명 `ref`(영문 시작, 40자 이하 영숫자/점/하이픈/밑줄), 명시적 비음수 정수 `amountWon`, 선택적 `evidenceRef`다. 같은 직원 내 항목 참조는 대소문자 무시 중복을 금지하고 전체 최대 1,000행이다. `payment`가 있으면 `paidOn`(급여 시작일~보고일), `amountWon`, 선택적 `evidenceRef`를 제공한다. 급여 기간 없이 payroll을 지정하면 거부한다. 누락된 payroll 또는 payment는 미입력으로 남기고 명시적 0과 구분한다.

```sh
node scripts/ks.mjs report hr-review < examples/reports/hr-payroll-review.json
node scripts/ks.mjs report hr-review --out ../payroll-review < examples/reports/hr-payroll-review.json
```

기존 급여 helper의 총지급액-공제액 산술을 재사용하고 공제가 총지급액을 초과하는 입력을 거부한다. 기록 지급액과 계산 차인지급액의 차이(기록-계산)를 직원별로 표시한다. 합계는 제공된 급여 기록만 포함하며 지급 대사 합계는 지급 자료가 있는 직원만 대상으로 한다. 불일치·지급 미입력·증빙 부족을 구분한다. 급여 전체 기간은 `payroll-period`, 직원 급여 기록은 `employee:<ref>:payroll`, 지급/공제 항목은 `employee:<ref>:payroll:line:<itemRef>`, 지급 기록은 `employee:<ref>:payroll:payment` 범위에 근거를 연결한다. 지급 근거는 지급일, 나머지는 급여 기간 기준이다. 금액 일치나 사용자 근거 기록은 실제 이체 또는 법적 적합성 인증이 아니다.

선택적 결과물 `payroll-summary.csv`, `payroll-lines.csv`는 기존 JSON/Markdown/HTML/manifest에 포함되고 입력 재생성 검증을 지원한다. 실제 명세서 발급, 세금/사회보험 요율 추정, 지급 실행이나 근로기준법상 기재사항 적합성 판단은 하지 않는다. 기존 연차·퇴직금 결과는 별도 유지한다. 합성 예제만 제공한다.

## 일별 근태와 시간 기반 급여 항목 대사 (선택)

급여 기간을 제공한 직원에 선택적 `attendance` 객체를 추가한다. `rules`는 1~20개로 가명 `ref`, 기존 급여 지급 항목을 가리키는 `earningRef`, `hourlyRateWon`(0 이상의 정수), `multiplierBps`(0~100000), `rounding`(floor/ceil/half-up), 선택적 `evidenceRef`를 받는다. 배율 10000은 1배이며 임금 전체 배율을 뜻한다. 법정 가산율 또는 해당 시간 분류를 추론하지 않는다. 복수 규칙의 동일 지급 항목 연결은 금지한다.

`records`는 직원별 최대 366개로 `ref`, `date`, `workedMinutes`(0~1440), `allocations`(ruleRef, minutes), 선택적 evidenceRef를 받는다. 급여 기간 내 날짜별 한 건만 허용하고 각 일자의 배분 분 합계가 기록 근로시간과 정확히 같아야 한다. 배분은 상호 배타적이어야 하며 중복 규칙과 범위 밖 날짜는 거부한다. 겹치는 시간에 대한 여러 수당을 중복 분으로 넣지 않는다. 사용자가 확인한 결합 단가/배율을 입력하거나 별도로 검토한다. 전체 보고서 최대 1000일 기록, 4000개 배분, 1000개 규칙. 빈 records는 실제 근무 없음이 아니라 자료 미입력으로 처리한다. 명시적 0분 기록은 유지한다.

규칙별 기간 분 합계 × 시간당 단가 × 배율 / (60 × 10000)을 BigInt로 계산하고 규칙별 한 번 반올림한다. 연결된 지급 항목과의 차이(기록-산술)를 표시한다. 급여 입력이 없거나 해당 항목이 없으면 차이를 추정하지 않는다. 금액 차이 합계와 절대 차이 합계를 구분하여 상쇄된 불일치도 확인한다. 기존 급여 기록 자체는 변경하지 않는다. 일별 근태 증빙은 `employee:<ref>:attendance:day:<recordRef>`, 단가 규칙은 `employee:<ref>:attendance:rule:<ruleRef>`, 직원별 원장은 `employee:<ref>:attendance`, 기간 근거는 `attendance-period`에 연결한다. 기존 급여 항목 근거도 별도로 검사한다.

```sh
node scripts/ks.mjs report hr-review < examples/reports/hr-attendance-review.json
node scripts/ks.mjs report hr-review --out ../attendance-review < examples/reports/hr-attendance-review.json
```

`attendance-days.csv`, `attendance-pay.csv`를 선택적으로 내보내며 기존 보고서 무결성 및 입력 재생성 검증에 포함한다. 합성 예제는 사용법 검증용이며 법정 수당, 실제 근로시간의 완전성, 지급 의무나 실제 지급을 인증하지 않는다. 해당 사업장의 적용 기준 및 급여 지급 항목 포함 여부는 별도 검토한다.

## 부가세 자료·장부 연결 검토 (선택)

`tax-prep-review` 입력에 `vatReview` 객체를 선택적으로 추가한다. `period.start/end`는 동일 귀속연도의 보고서 검토 종료일 이내이며, `rounding`은 floor/ceil/half-up이다. `documents`는 최대 1,000건. 각 행에는 가명 `ref`, `date`, `kind`(sale/purchase), `effect`(add/subtract), 비음수 정수 `supplyWon`, 사용자가 확인한 `rateBps`(0~10000)를 지정한다. 선택적 `recordedTaxWon`은 기록 세액의 비음수 크기이며 생략/null은 자료 미입력이다. subtract는 공급가액과 산술·기록 세액의 부호를 함께 반전한다. 실제 수정세금계산서 발행 또는 적법성 판단은 하지 않는다. purchase는 사용자 지정 `deduction`(included/excluded/unreviewed)이 필수이며 sale에는 지정하지 않는다. 공제 검토 미확인 자료가 하나라도 있으면 전체 산술 차액을 보류한다. 금액이 명시적으로 0인 자료와 누락은 구분한다.

기존 부가세 helper의 행별 반올림을 재사용한다. 전체와 월별 공급가액·산술 세액·사용자 공제 분류 및 세액 불일치를 별도로 집계하고, 자료 없는 달의 금액은 null이다. 해당 월의 명시 분류에 따른 산술 차액이 있어도 실제 세액이나 해당 기간의 완전성을 증명하지 않는다. 세액 차이는 기록-산술이며 절대 차이 합계로 상쇄를 구분한다.

선택적 `ledgerLink`는 기존 소득세 자료의 `recordRef`와 `basis`(supply/gross-recorded-tax)를 명시한다. 장부 항목 하나는 한 자료에만 연결한다. gross-recorded-tax는 기록 세액을 사용하므로 기록 세액이 없으면 대사하지 않는다. 장부의 수입·지출 방향과 사업 분류가 맞지 않으면 검토 대상으로 표시하며, 금액·일자 차이는 각각 표시한다. 자동 거래 매칭, 분할 정산 또는 세무 분류 변경을 하지 않는다. 각 자료의 선택적 `evidenceRef`를 `vat:document:<ref>`(자료 일자), 기간 근거를 `vat-period`에 연결한다. 연결 장부의 기존 증빙도 독립적으로 검토한다.

```sh
node scripts/ks.mjs report tax-prep-review < examples/reports/tax-vat-review.json
node scripts/ks.mjs report tax-prep-review --out ../vat-review < examples/reports/tax-vat-review.json
```

`vat-documents.csv`, `vat-monthly.csv`를 기존 보고서와 함께 내보내며 해시 및 입력 재생성 검사를 적용한다. 예제는 합성 자료로 실제 세율/공제 기준을 제공하지 않는다. 홈택스 조회·신고, 세금계산서 발행, 실제 납부·환급액 산정은 하지 않는다. 적용 기간·세율·공제 가능성·신고 요건은 별도로 확인한다.

## 입출금 자료와 장부 대사 (선택)

`tax-prep-review`의 선택적 `cashReview`는 `period`(같은 귀속연도 및 보고서 검토 종료일 이내), `accounts`(1~30개), `transactions`(최대 1000건)를 받는다. 계좌는 가명 `ref`와 선택적 `openingBalanceWon`, `closingBalanceWon`, `evidenceRef`만 입력한다. 실제 계좌번호, 이름, 은행 인증키를 제공하지 않는다. 잔액은 안전 정수 원 단위이며 음수도 명시할 수 있다. 거래는 고유 가명 ref, accountRef, date, direction(in/out), 양의 정수 amountWon, classification 및 선택적 evidenceRef를 가진다.

`ledger` 분류는 명시적 `allocations`(recordRef, 양의 amountWon, 거래당 최대 30개, 전체 최대 4000개)를 제공한다. 여러 거래에서 하나의 사업 장부 항목으로 나눠 배분하거나 한 거래를 여러 사업 장부 항목에 배분할 수 있다. 같은 거래 내 중복 링크와 거래액 초과 배분을 거부하며 기간 내 사업 분류·부호가 일치해야 한다. 수입 음수 조정은 출금 방향, 지출 음수 조정은 입금 방향이다. 입출금 시점 차이를 허용하되 동일 검토 기간 내 기록만 연결한다. 배분액과 장부 금액 차이는 기록의 크기 기준으로 미배분, 부분 배분, 일치, 초과 배분을 구분한다. 전체 거래 합계와 장부 금액을 자동 일치시키거나 과세소득으로 바꾸지 않는다.

`internal-transfer` 분류는 `transferRef`를 명시하고 장부 배분을 하지 않는다. 같은 참조에 서로 다른 계좌의 입금·출금이 같은 금액으로 존재하면 기록상 짝 일치, 그렇지 않으면 검토 필요다. 한 그룹은 최대 두 거래이며 이체일이 다를 수 있다. 사용자 지정 분류를 제외한 순이동액은 실제 외부 현금흐름 또는 사업소득이 아니다. `unallocated` 분류는 링크를 허용하지 않는다. 계좌별 시작 잔액과 제공 거래 순이동으로 종료 잔액을 대조하되 거래 없는 계좌, 시작/종료 잔액 미입력은 일치로 표시하지 않는다. 누락 거래나 실제 은행 잔액을 인증하지 않는다.

```sh
node scripts/ks.mjs report tax-prep-review < examples/reports/tax-cash-review.json
node scripts/ks.mjs report tax-prep-review --out ../cash-review < examples/reports/tax-cash-review.json
```

`cash-period`, `cash:account:<ref>`, `cash:transaction:<ref>`의 증빙과 연결 장부의 기존 `record:<ref>` 증빙을 별도로 검사한다. `cash-accounts.csv`, `cash-transactions.csv`, `cash-ledger.csv`, `cash-transfers.csv`를 선택적으로 생성하며 부가세 자료 검토와 함께 사용할 수 있다. 합성 예제는 실제 금융 자료가 아니다. 은행 연결, 자동 매칭, 이체, 지급, 세무 신고를 하지 않는다.

세무 자료를 표 형태로 준비할 때 [CSV 가져오기 가이드](tax-csv-import.md)의 한국어·영문 헤더와 검토 해시 기반 변환 명령을 이용할 수 있다. 기존 보고서와 동일한 입력 검증을 거치며 은행별 원본 양식을 자동 추론하지 않는다.
