# 로컬 실행 도구

31종의 독립형 Node.js 22+ 도구. 모든 스크립트는 스킬 폴더 내부에서 실행되며 설치 후 다른 공통 패키지나 서버가 필요하지 않습니다. JSON을 표준 입력으로 받고 표준 출력으로 계산 결과를 돌려줍니다. 예제는 합성 자료입니다.

## kr-quotation

공급가 기준 원 단위 정수. kind는 sale/return, 세율은 검증된 basis points(1000=10%). 행 단위 세액 반올림. 포함가 역산·법정 증빙 발급 미지원.

```sh
cd skills/kr-quotation
node scripts/run.mjs < assets/example.json
```

## kr-transaction-statement

원 단위 정수. 반품은 kind=return. 세율은 제공된 기준값. 품목별 할인은 행 전체의 공급가 할인액. 전자세금계산서 발행 아님.

```sh
cd skills/kr-transaction-statement
node scripts/run.mjs < assets/example.json
```

## kr-business-profit

원 단위, 판매량 정수. 모든 비용과 매출을 동일한 세금 처리 기준/기간으로 입력. 세전 단순 공헌이익 모델.

```sh
cd skills/kr-business-profit
node scripts/run.mjs < assets/example.json
```

## kr-vat-estimate

사용자가 공식 근거로 확인한 공급가·세율만 입력. 공제 가능 매입만 포함. 행 단위 계산이며 간이과세·세액공제·납부세액 확정 미지원.

```sh
cd skills/kr-vat-estimate
node scripts/run.mjs < assets/example.json
```

## kr-withholding-estimate

세율 예시는 합성 계산 입력이며 법정 기본값이 아니다. 두 세율 모두 지급총액 기준 bps. 소득구분·원단위 처리·지방세 환산 근거는 실제 적용 기준 확인.

```sh
cd skills/kr-withholding-estimate
node scripts/run.mjs < assets/example.json
```

## kr-payroll-statement

이미 확인한 임금/공제 항목 금액 배열만 합산. 세율·4대보험·가산임금 자동 산정 미지원. 법정 명세서 필수기재사항은 별도 검토.

```sh
cd skills/kr-payroll-statement
node scripts/run.mjs < assets/example.json
```

## kr-seller-profit

costs에는 원가·배송·포장·광고·예상 반품비 등 단위당 비용 포함. feeRateBps는 제공사가 확인한 적용 수수료율. 고정비와 단위당 비용 중복 금지.

```sh
cd skills/kr-seller-profit
node scripts/run.mjs < assets/example.json
```

## kr-inventory-analysis

단일 SKU, 수량·일수 정수. 리드타임 수요 평균 및 고정 안전재고. 주문 단위 배수 올림. 재고일수는 현재 실재고 기준. 계절성/품절 왜곡 별도 검토.

```sh
cd skills/kr-inventory-analysis
node scripts/run.mjs < assets/example.json
```

## kr-household-budget

순수입·실제 지출·저축 배분을 구분한 원 단위 배열. 이체 및 카드 결제 중복은 계산 전 제거. 금융 계정정보 입력 금지.

```sh
cd skills/kr-household-budget
node scripts/run.mjs < assets/example.json
```

## kr-car-cost

연비/전비는 km/L 또는 km/kWh의 1000배 정수, 가격은 해당 L/kWh 원 단위. 연간 고정비는 실제 견적/확인값 입력.

```sh
cd skills/kr-car-cost
node scripts/run.mjs < assets/example.json
```

## kr-brokerage-fee

지역·거래 유형에 맞는 거래금액 산식, 요율, 한도를 공식 자료로 확인 후 입력. cap=null은 한도 없음. VAT 별도 검토.

```sh
cd skills/kr-brokerage-fee
node scripts/run.mjs < assets/example.json
```

## kr-pii-masking

기본 visibleSuffix=0 전체 마스킹. phone/account의 숫자·공백·하이픈 입력만 최대 4자리 노출 옵션. 명시적 정책 허용 시에만 사용. 출력 길이는 원문 길이를 일부 노출할 수 있으므로 정책에 맞게 사용. 서버 접근제어를 대체하지 않음. 부분 노출은 가려지는 숫자가 최소 4자리 이상인 경우에만 허용하며, 그보다 짧은 값은 전체 마스킹으로 전환한다. 이 4자리 기준은 프로젝트의 보수적 기본값이지 법정 기준이 아니다. 명시적인 null suffix, 미등록 필드, 제어문자 및 고립된 UTF-16 서로게이트는 입력 오류로 처리한다. 최대 1,000 Unicode 코드 포인트를 허용하며 결합문자/이모지 표시 글자 수와는 다를 수 있다.

```sh
cd skills/kr-pii-masking
node scripts/run.mjs < assets/example.json
```

## kr-korean-search

NFC 정규화·공백 무시. contains는 부분 문자열, initial은 현대 한글 완성형 음절 초성 비교. 결과는 원문 대신 배열 인덱스. 오타/형태소/랭킹 미지원.

```sh
cd skills/kr-korean-search
node scripts/run.mjs < assets/example.json
```

요율·세목·수수료는 자동 갱신하거나 적합성을 판단하지 않습니다. 금액은 원 단위의 안전한 정수, basis points는 1/10000, 계산 중간값은 BigInt를 사용합니다. 실제 신고·승인·발급·주문을 수행하지 않습니다.

## kr-privacy-audit

입력 files는 사용자가 승인한 비밀 제거 텍스트의 상대 경로 라벨과 content 배열이다. 파일 시스템·네트워크에 접근하지 않고 개인정보 필드, 추적 SDK, 전송·로그·저장 힌트를 줄 번호와 분류로만 반환한다. 원문은 출력하지 않는다. 문맥·호출 그래프·런타임을 분석하지 않으므로 오탐/누락이 있으며 준법 진단이 아니다. 최대 파일 200개, 합계 800,000자.

```sh
cd skills/kr-privacy-audit
node scripts/run.mjs < assets/example.json
```

## kr-service-launch

10개 출시 검토 영역의 증빙 상태를 종합한다. items[].key는 예제/빈 결과의 키를 사용하고 status는 unknown, issue, reviewed, not-applicable 중 하나. reviewed/not-applicable는 가명 evidenceRef 필수. 모두 정리되어도 evidence-recorded일 뿐 법적 승인/스토어 통과를 뜻하지 않는다.

```sh
cd skills/kr-service-launch
node scripts/run.mjs < assets/example.json
```

## kr-ecommerce-compliance

온라인 판매의 8개 검토 영역을 증빙 상태별로 정리한다. items[].key는 빈 결과의 키를 사용한다. reviewed/not-applicable는 evidenceRef가 필요하다. 해당 체크리스트는 법령상 완전한 의무 목록이 아니다.

```sh
cd skills/kr-ecommerce-compliance
node scripts/run.mjs < assets/example.json
```

## kr-consent-history

한 가명 주체에 한정된 이벤트 재구성 도구. purposes는 허용 버전과 현 버전, events는 고유 eventId, 증가 sequence, 시간대 포함 at, purpose, grant/withdraw, grant 시 version을 입력한다. 버전 변경 시 version-review-required로 표시한다. 데이터베이스·감사 무결성·법적 동의 유효성을 판단하지 않는다.

```sh
cd skills/kr-consent-history
node scripts/run.mjs < assets/example.json
```

## kr-product-disclosure

공식 고시와 채널별 기준을 사용자가 확인하여 required 필드 키·해당없음 가능 여부를 입력한다. fields는 제공 여부와 증빙 참조만 담는다. 필수 항목 누락과 무근거 해당없음을 구분한다. 고시 자체를 조회하거나 인증 진위를 판정하지 않는다.

```sh
cd skills/kr-product-disclosure
node scripts/run.mjs < assets/example.json
```

## kr-evidence-organizer

가명 증거 ref, 사건 날짜 YYYY-MM-DD, 선택적으로 외부에서 계산한 SHA-256을 입력한다. 날짜순 타임라인과 동일 해시 후보를 반환한다. 파일을 읽거나 해시를 다시 계산하지 않으며 증거 진정성·법적 효력을 판단하지 않는다.

```sh
cd skills/kr-evidence-organizer
node scripts/run.mjs < assets/example.json
```

## kr-kst-deadline

시간대 명시 ISO timestamp 두 개로 한국 시간 및 남은 초를 산출한다. 시스템 현재 시간을 암묵적으로 사용하지 않는다. 공휴일·기관별 기한 연장·법정 기간 계산 미지원.

```sh
cd skills/kr-kst-deadline
node scripts/run.mjs < assets/example.json
```

## kr-business-number-format

10자리 또는 3-2-5 하이픈 형식인지 검사한다. 원문을 출력하지 않고 완전 마스킹한다. 체크섬, 실존, 사업자 상태·휴폐업은 확인하지 않는다. 필요한 경우 국세청 공식 조회를 별도로 사용한다.

```sh
cd skills/kr-business-number-format
node scripts/run.mjs < assets/example.json
```

## kr-korean-csv

UTF-8 문자열의 BOM, 쉼표, 인용부호, 이스케이프된 인용부호, CRLF와 인용 내부 줄바꿈을 파싱한다. JSON 배열로 원문 셀을 반환하며 수식 후보 좌표를 표시한다. 엑셀 수식 평가·인코딩 변환·CSV 재출력 미지원. 수식 후보는 ASCII 및 NFKC 호환 문자(전각·소형 기호 등), 앞쪽 공백·일부 비가시 문자 및 탭/줄바꿈을 보수적으로 탐지한다. 원본 셀 문자열은 변경하지 않고, 헤더 포함 논리 레코드 기준 1부터 시작하는 좌표를 반환한다. NUL과 고립된 UTF-16 서로게이트, 알 수 없는 입력 필드는 거부한다. 일반 음수 문자열도 검토 후보일 수 있으며 스프레드시트별 수식 실행 방지 인증은 아니다. 비식별 CSV만 입력한다.

```sh
cd skills/kr-korean-csv
node scripts/run.mjs < assets/example.json
```

## kr-korean-currency

안전한 정수 범위의 KRW를 천 단위 구분 및 만·억·조·경 그룹 표시로 변환한다. 외환 환산, 한글 법정 증서 표기, 소수 단위 금액 처리 미지원.

```sh
cd skills/kr-korean-currency
node scripts/run.mjs < assets/example.json
```

## kr-settlement-reconcile

동일 기간/정산 기준의 원 단위 예상 정산액과 거래 이벤트를 입력한다. 주문당 기대값 1개, 거래 ID 고유, 환불은 음수. 주문별 차이와 미매칭을 표시한다. 실제 PG·쇼핑몰 조회, 정산세액·수수료 산정은 하지 않는다.

```sh
cd skills/kr-settlement-reconcile
node scripts/run.mjs < assets/example.json
```

## kr-source-evidence

사용자가 확인한 출처의 참조 ID와 조회일, 적용 시작/종료일(종료일 포함), 검증 여부를 기준일에 대조한다. 공식 자료 자체를 가져오거나 사실을 검증하지 않는다. 법령·공고·요율 버전 관리의 보조 도구.

```sh
cd skills/kr-source-evidence
node scripts/run.mjs < assets/example.json
```

## kr-pii-security

사용자×화면×필드×대상 레코드 단위의 명시적 권한을 시뮬레이션한다. 유효기간은 시작 포함·종료 제외, 기본 거부, 활성 deny 우선, 사유코드 허용 목록 확인. 감사 이벤트는 식별자와 결과만 담는다. 데이터 원문을 읽거나 실제 권한을 집행하지 않는다. 운영에서는 서버 인증·권한 조회·감사 로그 저장 및 데이터 조회를 신뢰 경계에서 구현해야 한다. 요청 및 모든 권한 행에서 등록되지 않은 필드 또는 필수 필드 누락은 전체 입력 오류로 처리한다. 역할·와일드카드·추가 조건을 임의로 해석하거나 무시하지 않는다. 시간은 명시적 오프셋을 포함하며 원본 및 UTC 변환 결과 모두 0001~9999년 범위여야 한다. 잘못된 정책은 허용 결과를 반환하지 않는다. 감사 이벤트는 영속 저장·무결성 증명·권한 집행 결과가 아니다.

```sh
cd skills/kr-pii-security
node scripts/run.mjs < assets/example.json
```

## kr-privacy-policy

입력으로 제공한 실제 처리 흐름과 목적·항목·보유기간·근거·증빙을 표로 작성한다. 미입력 항목을 확인 필요로 표시하는 게시 금지 Markdown 초안이며, 법정 필수사항 완전성이나 처리 근거의 적법성을 판정하지 않는다. 제공값 자체의 정확성은 사용자가 검증해야 한다.

```sh
cd skills/kr-privacy-policy
node scripts/run.mjs < assets/example.json
```

## kr-official-letter

미결재 표기가 있는 공문 Markdown과 A4 인쇄용 HTML을 생성한다. 사용자 입력은 HTML 이스케이프 처리한다. 공식 기관 양식이나 시행문 번호, 결재, 직인, HWPX 파일은 자동 생성하지 않는다.

```sh
cd skills/kr-official-letter
node scripts/run.mjs < assets/example.json
```

## kr-law-diff

공식 자료에서 확인한 조문 ID와 두 버전 텍스트를 입력받아 추가·삭제·변경·동일 여부를 분류한다. 입력 조문 정렬과 내용 확인은 사용자가 수행한다. 법령을 직접 다운로드하거나 개정 효과, 경과조치, 현행 여부를 결정하지 않는다.

```sh
cd skills/kr-law-diff
node scripts/run.mjs < assets/example.json
```

## kr-business-days

포함 날짜 범위·ISO 주말 요일·확인된 제외일을 입력해 중복 제외 없이 산술 업무일을 계산한다. 법정 기한·공식 달력 적용을 확정하지 않는다.

```sh
cd skills/kr-business-days
node scripts/run.mjs < assets/example.json
```

## kr-tax-calendar

사용자가 확인 상태를 입력한 일정 중 confirmed 항목만 ICS 텍스트를 생성한다. 미확인 항목은 목록에 표시하되 내보내지 않는다. 실제 캘린더 등록·기한 자동 검증은 하지 않는다.

```sh
cd skills/kr-tax-calendar
node scripts/run.mjs < assets/example.json
```

## v0.12 인사·세무 실행 도구

연차 원장, 퇴직금 예상 산술, 종합소득세 자료 정리: [입력 규격 및 예제](hr-tax-tools.md). 현재 로컬 Node.js 실행 도구는 34개다.
