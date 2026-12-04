# 복합 업무 실행 (preview)

Korean Skills v0.4는 개별 도구를 조합하는 두 가지 재현 가능한 로컬 업무 흐름을 제공한다. 모델, 외부 API, 자동 발주 또는 자동 출시 승인을 실행하지 않는다. Node.js 22+에서 저장소 루트 기준으로 실행한다.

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
