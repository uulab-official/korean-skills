# 로컬 실행 도구

13종의 독립형 Node.js 22+ 도구. 모든 스크립트는 스킬 폴더 내부에서 실행되며 설치 후 다른 공통 패키지나 서버가 필요하지 않습니다. JSON을 표준 입력으로 받고 표준 출력으로 계산 결과를 돌려줍니다. 예제는 합성 자료입니다.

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

기본 visibleSuffix=0 전체 마스킹. phone/account의 숫자·공백·하이픈 입력만 최대 4자리 노출 옵션. 명시적 정책 허용 시에만 사용. 출력 길이는 원문 길이를 일부 노출할 수 있으므로 정책에 맞게 사용. 서버 접근제어를 대체하지 않음.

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
