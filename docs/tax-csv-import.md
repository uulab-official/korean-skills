# 세무 자료 CSV 가져오기 (Preview)

기존 소득세·부가세·입출금 검토 보고서의 입력을 직접 작성한 UTF-8 CSV에서 준비한다. 자동 은행 연동, 임의 파일 경로 읽기, 법정 분류 추론, 신고 또는 지급을 하지 않는다.

## 1. 헤더 준비

```sh
node scripts/ks.mjs tax-csv-templates --lang ko
node scripts/ks.mjs tax-csv-templates --lang en
```

명령은 5개 CSV의 헤더 문자열을 JSON으로 출력한다. 각 표에서 지정된 한국어 또는 영문 헤더를 **순서까지 그대로** 사용한다. 헤더를 혼합하거나 열을 추가하지 않는다. 자료는 엑셀 등에서 UTF-8 CSV로 저장한 후 해당 문자열을 아래 입력 객체에 넣는다. CP949, XLSX 직접 입력, 은행별 원본 양식 자동 변환은 지원하지 않는다.

| 표 | 입력 위치 | 최대 행 수 |
|---|---|---:|
| 수입·지출 장부 | ledgerCsv | 1,000 |
| 매입·매출 자료 | vat.documentsCsv | 1,000 |
| 가명 계좌 잔액 | cash.accountsCsv | 30 |
| 입출금 기록 | cash.transactionsCsv | 1,000 |
| 거래별 장부 배분 | cash.allocationsCsv | 4,000 |

각 표의 UTF-8 텍스트는 최대 500,000바이트, 전체 입력 및 변환된 보고서 JSON은 각각 최대 1,000,000바이트다. 기존 CSV 파서의 인용부호, UTF-8 BOM, CRLF/LF 처리를 사용한다. 열 누락/중복, 잘못된 인용부호, NUL 및 잘못된 Unicode를 거부한다. 금액은 쉼표·공백·통화 기호·소수·수식 없이 정수 원 단위로 지정한다. 장부 조정액과 잔액은 음수를 허용한다. 코드 값은 영어 열거값 그대로 사용하고, 입력된 가명 ID는 자동 생성하거나 실제 계좌번호로 해석하지 않는다.

## 2. 검토 입력

최상위 reportDate, taxYear, ledgerCsv가 필수다. vat가 있으면 period(start/end), rounding, documentsCsv가 모두 필요하고 cash가 있으면 period, accountsCsv, transactionsCsv, allocationsCsv가 모두 필요하다. 자료가 없는 선택 표는 섹션 자체를 생략한다. 배분이 없는 경우 allocationsCsv에 헤더만 넣는다. 기존 보고서와 동일한 선택적 sources 및 bindings를 제공할 수 있다. JSON 안에 CSV 텍스트를 직접 넣는다. 다음 예제는 실제 거래처 또는 은행 자료가 아닌 합성 자료다.

```sh
node scripts/ks.mjs review-tax-csv < examples/import/tax-csv.json
node scripts/ks.mjs import-tax-csv --expect-sha256 REVIEW_SHA256 < examples/import/tax-csv.json > report-input.json
node scripts/ks.mjs report tax-prep-review < report-input.json
```

review-tax-csv는 CSV 원문 SHA-256, 행 수, 헤더 언어, 변환된 compact JSON 해시, 검토 해시, 보고서 근거 검토 필요 영역 수를 제공한다. 실제 행 값은 출력하지 않는다. 변환된 입력 전체를 기존 보고서 엔진으로 검증하므로 잘못된 기간, 금액, 증빙 범위, 중복·초과 배분 등을 거부한다. 오류는 표와 행 번호 또는 고정 진단만 출력한다. import-tax-csv는 검토 해시가 일치할 때에만 **보고서 입력 JSON 자체**를 stdout으로 반환한다. 검토 해시는 제공 텍스트(개행과 BOM 포함), 라이브러리 버전 및 변환된 JSON에 연결된다. 원본 디스크 파일의 해시, 서명, 동일 실행 코드 또는 실제 승인을 인증하지 않는다. CSV 문자열·메타데이터 변경 시 재검토한다.

## 3. 분류 및 연결

ledger: kind는 income/expense, scope는 business/non-business/unclassified. vat: kind는 sale/purchase, effect는 add/subtract; purchase의 deduction은 included/excluded/unreviewed를 명시한다. ledgerRef와 ledgerBasis(supply/gross-recorded-tax)는 함께 입력하거나 모두 비운다. cash: direction은 in/out, classification은 ledger/internal-transfer/unallocated. 내부이체는 transferRef가 필요하며 장부 배분을 하지 않는다. allocations는 ledger 분류 거래에만 연결한다. 금액 필수 칸의 빈 값은 0이 아니다. 선택적 세액·잔액·증빙 및 연결 칸은 비워 둘 수 있다. 구체적인 대사 규칙은 [인사·세무 보고서](hr-tax-reports.md)를 따른다.

모든 참조 칸은 영문 시작 40자 이하 ASCII 가명 라벨만 허용하고 10자리 연속 숫자(구분자 제거 후)를 거부한다. 이는 개인정보 탐지 또는 익명성 보장이 아니므로 원본의 실명·계좌번호·주민등록번호 등은 먼저 제거한다. 수식 평가, 파일 업로드, 네트워크 호출, 자동 거래 매칭 및 세율·공제 자격 검증은 하지 않는다. 출력은 민감 자료일 수 있으므로 안전한 로컬 저장 위치를 사용한다. 리다이렉션으로 기존 파일을 덮어쓰지 않도록 주의한다.

장부 거래 금액 0원 행은 기존 소득세 자료 helper와 동일하게 거부한다. 0원 잔액·세액 등 다른 표의 명시적 0은 각 표의 규칙을 따른다. 음수 장부 조정은 허용하며 증빙 누락은 기존 검토 신호로 표시한다.

## 4. 브라우저 세무 자료 검토

정적 사이트를 빌드한 후 `workflow.html#tax-csv`에서 사용할 수 있다. CSV 5종의 한국어·영문 헤더 양식 다운로드, 로컬 UTF-8 파일 선택, 텍스트 수정, 기간 설정, 선택적 증빙 JSON 입력과 요약 검토를 제공한다. 검토 후 변환된 보고서 입력 JSON을 내려받아 기존 CLI로 보고서를 생성한다. 표준 헤더 순서가 필요하며 자유 컬럼 매핑, XLSX 직접 읽기, 은행별 양식 자동 변환은 제공하지 않는다.

브라우저는 실제 CLI의 CSV·세무 보고서 검증 소스를 빌드 단계에서 제한적으로 투영하고 Web Crypto SHA-256으로 같은 해시를 계산한다. 파일에서 읽은 원문은 수정 전까지 BOM/개행을 유지하며 직접 수정하면 편집된 텍스트 기준으로 다시 검토한다. 보안 컨텍스트의 Web Crypto가 필요하다. 합성 예제와 CLI 간 결과 및 해시 동일성 회귀 테스트를 포함한다. 서버 전송, 영구 저장, 공식 API, 실제 세무 판단, 신고·송금은 하지 않는다. 브라우저에서 전체 보고서 파일을 생성하는 대신 검토한 입력 JSON을 내보낸다.
