# 복합 업무 실행 (preview)

Korean Skills는 재현 가능한 세 가지 로컬 업무 검토 흐름을 제공한다. 모델, 외부 API, 자동 발주 또는 자동 출시 승인을 실행하지 않는다. Node.js 22+에서 저장소 루트 기준으로 실행한다.

## 쇼핑몰 운영 검토

```sh
node scripts/ks.mjs workflow-example seller-review
node scripts/ks.mjs workflow seller-review < examples/workflows/seller-review.json
node scripts/ks.mjs workflow seller-review --markdown < examples/workflows/seller-review.json > seller-review.md
```

입력: 분석 기간(YYYY-MM-DD), 가명 SKU별 economics(판매가, 비용, 수수료 bps, 반올림, 배분된 고정비), 선택적인 plannedUnits 및 inventory, 선택적인 settlement. 재고와 정산의 입력은 개별 스킬과 동일하다. 최대 100개 상품을 처리한다. 출력에는 단위 공헌이익·손익분기·계획 손익·발주 검토 수량·정산 차이 및 경고가 포함된다. 공통 고정비는 중복 배분하지 않는다. 계획 손익은 실현 손익과 별도이며 현재 수수료·세금·정산 정책은 직접 확인해야 한다. 누락 데이터는 0이 아닌 null로 표시한다. 실제 발주는 하지 않는다.

## 한국 서비스 출시 검토

```sh
node scripts/ks.mjs workflow-example launch-review
node scripts/ks.mjs workflow launch-review --markdown < examples/workflows/launch-review.json > launch-review.md
```

입력: asOf(YYYY-MM-DD), 10개 출시 영역 중 실제 검토된 items 및 증빙 참조, 선택적인 files(사용 권한이 있고 비밀을 제거한 파일 상대 경로와 텍스트). 결과는 체크리스트와 코드 문자열 단서를 별도로 제공한다. 모든 영역을 reviewed로 표시해도 독립 검토가 필요하며 적법성, 플랫폼 심사, 보안 승인 결과를 만들지 않는다. 로컬 디렉터리를 직접 검사하려면 audit-project 명령을 사용한다.

예제는 합성 데이터다. 실제 민감자료, 고객 식별정보, 계약 원문, 비밀값을 Git·로그·공개 보고서에 저장하지 않는다.

## 근거 기반 결과물 내보내기

v0.8의 `report` 명령은 기존 업무 흐름의 산술/검토 결과와 사용자가 제공한 근거 정보를 연결해 JSON·Markdown·HTML·CSV 문서로 내보낸다. 별도의 calendar-review에서는 근거 부족 일정을 제외한 ICS도 생성한다. [보고서 사용법](reports.md).

## 개인정보 접근권한 시나리오 검토

```sh
node scripts/ks.mjs workflow-example pii-access-review
node scripts/ks.mjs workflow pii-access-review --markdown < examples/workflows/pii-access-review.json
```

공통 `policyRef`, `allowedReasons`, `permissions` (최대 1,000개) 및 `cases` (1–100개)를 입력한다. 각 시나리오는 가명 actorId, screenId, fieldId, recordRef, 고유 requestId, asOf, 선택 reasonCode와 필수 expectedDecision(`allow-simulation` 또는 `deny`), 선택 expectedReason을 가진다. 기존 권한 스킬과 같은 시뮬레이터로 각 요청을 평가하고 기대와 비교한다. 예상 외 허용, 예상 외 거부, 사유 불일치를 분리 집계한다. 예제에는 의도적인 불일치 3건이 포함된다. 실제 접근 허용, 로그 저장, 법적 적합성 판정은 수행하지 않는다. 원문 개인정보를 넣지 않는다. MCP 전체 프로필에서는 `kr_workflow_pii_access_review`를 사용한다. 모든 복합 업무는 CLI와 MCP에서 공통 스키마로 미등록 필드와 잘못된 입력 형식을 거부한다.

## 전체 상품 판매량·손익 시나리오

기존 `seller-review`에 선택적인 `portfolio` 객체를 지정한다. `sharedFixedCostWon`(필수, 0도 명시), `targetProfitWon`(선택), `scenarios`(선택, 최대 10개)를 지원한다. 상품별 `economics.fixedCost`는 해당 상품 전용 기간 고정비이며 공통 고정비에 이미 포함한 비용을 다시 넣지 않는다. 모든 SKU의 전용 고정비와 기준 `plannedUnits`를 명시해야 기준 합산 손익이 계산된다. 누락은 0으로 가정하지 않는다.

```sh
node scripts/ks.mjs workflow seller-review < examples/workflows/seller-portfolio.json
node scripts/ks.mjs workflow seller-review --markdown < examples/workflows/seller-portfolio.json
```

각 대안 `scenarios`는 고유 `id`(대소문자 무시, base 예약)와 모든 SKU의 `quantities`(sku, units)를 명시한다. 판매가·단위 변동비·수수료·기간 고정비는 동일하게 유지하고 판매량만 변경한다. 매출, 변동비, 공헌이익, 전체 고정비 및 계획 세전손익, 목표 대비 차이(손익-목표), 기준 대비 차이를 산출한다. 공헌이익률 bps는 0 방향 정수 절사하며 매출 0이면 null이다. 공통 고정비는 전체 손익에서 한 번만 차감하고 상품별 손익은 이전과 동일한 입력 시나리오로 유지한다. 정산액을 계획 손익에 합치지 않는다. 안전 정수 범위를 초과하면 실패한다. 실제 판매 전망, 현행 수수료, 세금, 비용 중복 입력 여부는 별도 검토한다. 기존 portfolio 없는 요청과 결과는 유지한다.

### 가격·수수료·변동비 민감도

판매량 대안에 선택적으로 `economicsOverrides`를 추가한다. 각 행은 기존 SKU와 `price`, `costs`, `feeRateBps`, `rounding` 중 하나 이상을 명시한다. `costs`는 단위당 비수수료 변동비 배열 전체를 교체하며 빈 배열은 명시적 0원이다. 생략한 항목은 기준값을 유지하고 상품별·공통 기간 고정비는 변경할 수 없다. 모든 SKU의 판매량은 기존처럼 명시한다. 중복·알 수 없는 SKU, 빈 변경 객체와 안전 정수 범위를 초과하는 계산은 거부한다.

```sh
node scripts/ks.mjs workflow seller-review < examples/workflows/seller-sensitivity.json
```

기준 손익과 대안 손익이 계산 가능한 경우 손익 변화는 (1) 판매량 변화 × 기준 단위 공헌이익, (2) 가격 변화 × 대안 판매량, (3) 기준 대비 수수료 절감 × 대안 판매량, (4) 기준 대비 기타 변동비 절감 × 대안 판매량으로 정확히 분해한다. 실제 수수료는 기존 helper의 명시적 반올림 규칙을 적용한다. 이 순서에 따른 산술 기여도이며 경제적 인과나 수요 예측은 아니다. 기준 또는 고정비 누락 시 변화 분해는 null로 유지한다. JSON에는 변경된 SKU의 전후 단위 경제성 및 반올림도 포함된다. 기존 변경 없는 시나리오의 결과 형식은 유지한다.

### 목표 손익 역산 (정수 판매 구성 / 가격 격자)

선택적 `portfolio.goalPlans`(1~10개)에 고유 `id`, `kind`, `targetProfitWon`을 지정한다. 목표 0원은 손익분기 조건이다. `fixed-mix`는 모든 SKU의 묶음 내 `quantities`(sku, units)와 `maxBundles`를 입력한다. 적어도 한 SKU의 묶음 수량이 양수여야 한다. 기준 가격·변동비에서 묶음 공헌이익을 계산하고 필요한 전체 공헌이익(상품 전용 및 공통 고정비 + 목표 손익)을 충족하는 최소 정수 묶음 수를 올림 계산한다. 판매량 상한 내에서 불가능한 경우와 공헌이익이 0 이하인 경우를 구분한다. 기준 판매량과 별개인 명시적 판매 구성이다.

`single-price`는 하나의 SKU, `minPriceWon`, `maxPriceWon`, `priceStepWon`을 지정한다. 기준 판매량 및 나머지 상품 경제성과 모든 기간 고정비를 유지한다. 최소 가격부터 가격 조정 단위로 증가하는 격자에서 기존 판매 마진 helper의 실제 반올림 결과를 사용하여 이진 탐색한다. 선택 상품 판매량이 0이면 적용 대상이 아니며, 기준 입력이 없으면 계산하지 않는다. 가능한 경우 최소 가격, 해당 손익과 직전 격자 가격의 손익을 출력한다. 상한이 격자에 맞지 않으면 그 이하의 마지막 격자까지만 검토한다. 안전 정수 범위를 벗어나는 입력·중간 helper 결과·출력은 거부한다.

```sh
node scripts/ks.mjs workflow seller-review < examples/workflows/seller-goals.json
```

이 기능은 사용자가 지정한 묶음 비율과 가격 격자에 대한 산술 해이며 실제 수요·공급 한도·시장 가격·세금·최적 상품 구성 전체를 보장하지 않는다. 주문, 발주, 가격 변경을 수행하지 않는다. 목표 요청이 없는 기존 결과는 유지한다.
