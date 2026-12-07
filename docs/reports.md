# 근거 기반 업무 보고서 (v0.8 Preview)

Korean Skills는 로컬 계산 및 검토 결과를 실제 전달 가능한 문서 묶음으로 내보낼 수 있다. Node.js 22+만 필요하다. 보고서 생성은 사용자가 제공한 입력과 출처 메타데이터를 연결하는 것이며, 법령이나 외부 출처를 자동으로 확인하거나 전문가의 승인을 대신하지 않는다.

## 빠른 시작

```sh
node scripts/ks.mjs reports
node scripts/ks.mjs report-example seller-review
# 미리보기: JSON만 출력, 파일 생성 없음
node scripts/ks.mjs report seller-review < examples/reports/seller-review.json

# 명시적인 신규 출력 폴더(저장소 외부, 부모 폴더는 기존에 있어야 함)
node scripts/ks.mjs report seller-review --out ../seller-report < examples/reports/seller-review.json
node scripts/ks.mjs verify-report ../seller-report
```

`launch-review`와 `calendar-review`도 동일하게 실행한다. 명령은 외부 서비스 호출, 파일 업로드, 일정 등록, 신고, 발주, 승인, 임의 셸 실행을 하지 않는다. MCP에는 파일 쓰기 도구를 추가하지 않았다.

## 업무별 결과물

| 유형 | 기본 출력 외 추가 파일 |
|---|---|
| seller-review | products.csv, 정산 입력이 있을 때 settlement.csv |
| launch-review | checklist.csv, 코드 입력이 있을 때 privacy-hints.csv |
| calendar-review | schedule.csv, schedule.ics |
| hr-review | hr-summary.csv, leave-grants.csv, leave-events.csv, severance-estimates.csv |
| tax-prep-review | tax-summary.csv, tax-monthly.csv, tax-records.csv, tax-shared-evidence.csv |
| pii-access-review | access-summary.csv, access-cases.csv, access-mismatches.csv |

모든 결과에는 report.json, report.md, report.html, evidence.csv, sources.csv, manifest.json이 포함된다. HTML은 외부 스크립트·이미지·폰트 없이 열람 및 A4 인쇄를 준비한 정적 문서다. 실제 인쇄 페이지·렌더링은 브라우저에서 확인한다. CSV는 UTF-8 BOM, CRLF, 인용부호 이스케이프와 텍스트 수식 선두 문자 완화 처리를 적용한다. 숫자 음수는 숫자로 유지한다. CSV 검증 도구와 동일한 NFKC 호환 기호·공백·일부 비가시 문자 검사로 위험 텍스트 앞에 작은따옴표를 붙인다. 원본 JSON은 변경하지 않으며, 스프레드시트별 안전 동작을 보장하지 않는다. CSV를 다른 편집 도구로 다시 저장할 때 해당 도구의 안전 설정도 확인한다.

## 입력 규격

- reportDate: 보고서 기준 날짜 YYYY-MM-DD.
- input: 기존 seller-review/launch-review 입력 스키마, 또는 calendar-review의 businessDays 및 schedule 입력.
- sources: 사용자가 제공한 출처 배열. ref, title, kind(public-agency/vendor/internal), reviewState(user-reviewed/unreviewed), reviewedOn, validFrom, validTo. 날짜는 YYYY-MM-DD이고 미확인 날짜는 생략하거나 null로 둔다.
- url: public-agency/vendor에서만 사용하는 공개 HTTPS 링크. 사용자명·암호·포트·쿼리·프래그먼트는 허용하지 않는다. 내부 근거는 URL 없이 가명 ref를 사용한다.
- bindings: scope와 sourceRefs 배열. seller-review는 product:<SKU>:economics, product:<SKU>:inventory 및 settlement. launch-review는 10개 체크리스트 키와 기존 evidenceRef. calendar-review는 business-day-calendar 및 event:<ref>.

한 출처가 여러 범위에 사용될 수 있다. 적용기간은 시작과 종료 모두 포함한다. 출처 검토일이 보고서 날짜 이후이면 오류다. 적용기간의 어느 한 경계라도 누락된 경우 기간을 검증하지 않는다. 날짜가 맞더라도 사용자 검토 기록일 뿐 독립 검증은 아니다. 미래 계획도 입력할 수 있으나 공식 요율·법령의 적용을 자동 확정하지 않는다.

## 증빙 상태

| 상태 | 의미 |
|---|---|
| missing-evidence | 범위에 연결된 출처 참조 없음 |
| missing-source | 참조는 있으나 출처 목록에 해당 ID 없음 |
| review-needed | 검토 상태·검토일 등 부족 또는 범위 내 일부 출처 문제 |
| outside-supplied-period | 제공된 적용기간이 해당 범위와 맞지 않음 |
| coverage-unspecified | 적용 시작 또는 종료 날짜 미입력 |
| user-evidence-recorded | 사용자 입력상의 검토 기록과 적용기간이 일치함 |

보고서 자체의 상태는 항상 review-required이다. 모든 항목이 user-evidence-recorded여도 법적 적합성, 세무 신고액, 출시 승인을 확정하지 않는다.

## 업무 일정 및 ICS

calendar-review는 사용자가 제공한 휴무 요일·제외일로 업무일을 계산하고 일정 데이터를 정렬한다. 확인됨으로 입력한 일정 중에서도 원래 sourceRef와 추가 연결된 출처의 검토 상태 및 해당 날짜 적용기간이 모두 기록된 것만 ICS에 넣는다. 미확인 일정과 근거 부족 일정의 수를 분리한다. 달력 규칙의 완전성과 법정 기한 자체는 확인하지 않는다. ICS는 텍스트 파일로 저장할 뿐 실제 캘린더에 추가하지 않는다.

## 파일 검증 및 보안

manifest.json에는 출력 파일 목록·크기·SHA-256을 저장한다. verify-report는 고정된 파일 이름, 누락/추가 파일, 파일 크기, 해시와 메타데이터를 점검한다. 동일 입력·버전의 출력은 결정적이며, 기존 파일 또는 디렉터리를 덮어쓰지 않는다. 신뢰할 수 있고 다른 프로세스가 동시에 수정하지 않는 신규 출력 폴더를 사용한다. POSIX에서는 제한된 기본 권한으로 생성하며 Windows 파일 권한은 시스템 설정에 따르므로 별도 보호가 필요하다.

해시는 출력 바이트의 일치 확인이며, 증거의 진정성·서명·작성자 인증 또는 원본 입력이 사실이라는 보장이 아니다. 입력 소스코드 원문을 결과에 복사하지 않지만 사용자가 제공한 일부 제목, 상대 파일 라벨, 가명 참조, 날짜와 금액은 결과에 포함된다. 실제 계정정보·원문 계약·비밀값·개인 식별정보를 넣지 말고 공유 전 검토한다. 외부 출처 자체나 증빙 원본을 자동 열람하지 않는다.

```sh
npm run test:reports
npm test
```

합성 예제는 실제 법령, 휴일, 채널 수수료, 신고 의무의 근거가 아니다.

## v0.13 추가 보고서 및 원본 입력 대조

`hr-review`와 `tax-prep-review`를 추가해 총 다섯 보고서를 지원한다. [인사·세무 보고서](hr-tax-reports.md)에서 입력 범위, 추가 CSV와 예제를 확인한다. `verify-report-input <directory> < input.json`은 같은 버전의 원본 입력으로 모든 파일을 재생성해 바이트 일치를 확인한다. 기존 manifest만 검증하는 방식과 달리 제공한 입력과의 일치 여부를 검사하지만 입력 또는 증거를 인증하지 않는다.

## 개인정보 접근권한 검토 보고서

```sh
node scripts/ks.mjs report pii-access-review --out ../pii-review < examples/reports/pii-access-review.json
node scripts/ks.mjs verify-report-input ../pii-review < examples/reports/pii-access-review.json
```

입력은 기존 개인정보 권한 시나리오 workflow와 동일하며, 증빙 범위는 `policy:<policyRef>`와 `case:<requestId>`이다. 정책 증빙은 전체 시나리오의 최초~최종 KST 날짜를 포함해야 하고 개별 증빙은 해당 시나리오 날짜를 포함해야 한다. 기준일 이후 KST 날짜는 계획 시나리오로 표시한다. 정책 검토와 기대값 불일치는 서로 다른 상태로 보존한다. 모든 시나리오, 불일치만 추린 CSV, 정책 요약을 출력한다. 불일치가 없으면 해당 CSV에 헤더만 출력한다. 실제 접근 허용, 로그 저장, 법적 적합성 인증은 하지 않는다. 총 6종의 보고서를 지원한다.

### 판매량 포트폴리오 시나리오

`node scripts/ks.mjs report seller-review < examples/reports/seller-portfolio.json`은 전체 상품 고정비·목표 및 판매량 시나리오 표를 추가한다. 명시적 새 출력 폴더 생성 시 `portfolio.csv`도 포함하고 기존 manifest/입력 재생성 검증을 적용한다. 선택적 증빙 범위는 `portfolio:costs`, `portfolio:base`, `portfolio:scenario:<id>`이다. 증빙 상태와 산술 결과는 분리한다. 실제 손익 및 비용 중복 여부를 인증하지 않는다.

가격·수수료·변동비 변경 시나리오가 있으면 `portfolio-sensitivity.csv`(손익 변화 분해) 및 `portfolio-overrides.csv`(상품별 전후 단위 경제성)를 추가한다. 기존 시나리오 증빙 범위를 사용하며 모든 파일은 동일 manifest와 입력 재생성 검사에 포함한다. 예제: `examples/reports/seller-sensitivity.json`.

목표 손익 역산 입력이 있으면 `portfolio-goals.csv`(목표·해법·최소 묶음·최소 가격·계산 손익)를 추가하고 선택적 증빙 범위 `portfolio:goal:<id>`를 제공한다. 예제: `examples/reports/seller-goals.json`. 계산 불가/상한 초과 상태도 출력하며 실제 가격·판매량 변경은 하지 않는다.

`hr-review`에 선택적 급여 기간과 직원별 급여 자료를 추가하면 `payroll-summary.csv`, `payroll-lines.csv`를 함께 생성한다. 급여 기록과 지급 자료 대사, 항목별 근거 범위 및 전체 제공 자료 합계를 확인하며 법정 명세서 발급·실제 지급 인증은 하지 않는다. [입력 가이드](hr-tax-reports.md).

`hr-review`의 선택적 근태 연동은 일별 배분과 사용자 지정 시간당 단가·배율을 검토해 `attendance-days.csv`, `attendance-pay.csv`를 추가한다. 급여 기록과 시간 기반 산술 금액의 대사이며 실제 급여 수정이나 법정 수당 계산은 하지 않는다. [가이드](hr-tax-reports.md).

`tax-prep-review`의 선택적 `vatReview`는 매입·매출 자료의 명시 세율, 사용자 공제 분류, 기록 세액과 장부 연결을 검토하며 `vat-documents.csv`, `vat-monthly.csv`를 추가한다. 공제 분류 미확인 자료가 있으면 산술 차액을 보류하고 기존 소득세 장부는 변경하지 않는다. [사용 가이드](hr-tax-reports.md).

`tax-prep-review`의 선택적 `cashReview`는 가명 계좌별 잔액 대사, 명시적 분할 입출금 배분, 내부이체 짝 검토 및 장부별 차이를 제공하고 4개 `cash-*.csv` 파일을 추가한다. 부가세 자료와 함께 사용할 수 있으며 실제 은행잔액·거래 완전성·과세소득을 인증하지 않는다. [사용법](hr-tax-reports.md).
