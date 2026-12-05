# 한국 사업자 인사·세무 자료 도구 (v0.12 Preview)

Node.js 22+만으로 기존 세 가지 스킬의 구조화된 입력을 계산한다. 실제 직원·고객의 식별정보 대신 가명 참조를 사용한다. 별도 서버, 네트워크, 자동 신고 또는 지급은 필요하지 않으며 실행하지 않는다.

## 연차 원장

```sh
node scripts/ks.mjs run kr-annual-leave < skills/kr-annual-leave/assets/example.json
```

asOf: 기준일. events: 날짜순(동일 날짜는 입력 순서)의 고유 ref, date, kind(grant/use/expire), grantRef, 양의 정수 minutes, evidenceRef. grant는 발생 단위를 등록하고 use와 expire는 명시적으로 해당 단위의 잔액에서 차감한다. 휴가를 시간/분 단위로 관리하며 단위별·전체 잔여 분을 반환한다. 잘못된 날짜, 중복 발생, 미래 기록, 과다 차감은 오류다. 소멸 처리는 사용자가 입력한 기록만 재현한다. 근로기준법상 발생 일수·소멸 적법성·미사용 수당·휴가 승인 여부를 계산하거나 판단하지 않는다.

합성 예제: 발생 7,680분 - 사용 480분 - 기록된 소멸 240분 = 잔여 6,960분. 8시간을 1일로 정한 경우의 산술 환산은 14.5일이지만 일별 근로시간 기준은 사용자 확인 사항이다.

## 퇴직금 산술 검토

```sh
node scripts/ks.mjs run kr-severance-estimate < skills/kr-severance-estimate/assets/example.json
```

[고용노동부 공식 퇴직금 계산기](https://www.moel.go.kr/retirementpayCal.do) 및 [퇴직금·평균임금 안내](https://www.moel.go.kr/faq/faqView.do?seqRepeat=89)를 2026-12-05 기준 확인했다. 공식 예제의 산술 원리는 평균 일급과 통상 일급 중 큰 값 × 30 × 계속근로일수 / 365이다.

입력: asOf, eligibility(user-confirmed/unconfirmed/not-applicable), serviceDays(직접 확인한 계속근로일수), wageBasisDays(직접 확인한 평균임금 산정기간의 일수), wageTotalWon(산정 대상 임금과 확인된 배분 금액 합계), ordinaryDailyWon(확인된 일 통상임금), rounding(floor/ceil/half-up), basisRef(가명 근거). 금액은 정수 원, 일수는 정수다. 임금비교와 산술은 정수 비율로 처리하고 일급을 중간 반올림하지 않는다. 최종 원화 금액만 입력한 반올림으로 처리한다. user-confirmed인 경우에만 세전 예상액을 반환하며 그 외에는 null이다.

합성 예제: 평균 일급 100,000원, 통상 일급 110,000원, 계속근로일수 730일 → 세전 예상 6,600,000원. 실제 적용대상과 퇴직연금 유형, 계속근로기간, 임금 구성·배분·제외기간, 통상임금 기준, 세금 및 실제 지급액은 도구가 검증하지 않는다. 공식 계산기와 해당 시점의 법령 및 전문가 검토를 거쳐야 한다. 입력의 확인 상태는 사용자 기록이지 법적 판단이 아니다.

## 종합소득세 자료 정리

```sh
node scripts/ks.mjs run kr-income-tax-prep < skills/kr-income-tax-prep/assets/example.json
```

taxYear와 records를 제공한다. 각 레코드는 고유 ref, date, kind(income/expense), scope(business/non-business/unclassified), amountWon(0이 아닌 부호 있는 정수), 선택 evidenceRef를 포함한다. 음수는 사용자가 기록한 반전·조정이며 검토 신호를 붙인다. 동일한 증빙이 여러 거래에서 사용되면 중복 증빙 참조로 표시하되 자동 삭제 또는 이중 계상 확정을 하지 않는다. 연도 외 날짜 및 중복 레코드 ID는 거부한다.

수입/지출 구분 합계, 사업 분류 기록 차액, 미분류 및 증빙 누락 ID, 반복 참조, 정렬된 거래 목록을 반환한다. 사업 분류 기록의 차액은 실제 과세표준, 세법상 소득금액, 인정 필요경비 또는 신고세액이 아니다. 사용자가 정한 범주와 날짜가 올바른지, 세법상 귀속연도·수입·경비·공제 적용 및 증빙을 검토해야 한다. [국세청](https://www.nts.go.kr/)·[홈택스](https://www.hometax.go.kr/)의 기준을 확인한다.

## MCP 및 검증

세 도구 모두 기존 read-only MCP에 등록되어 있다: kr_annual_leave, kr_severance_estimate, kr_income_tax_prep. 명시적 JSON Schema와 실제 업무 입력 검증을 모두 적용한다. 합성 예제는 직원 또는 거래의 실제 자료가 아니다.

```sh
npm run test:hr-tax
npm test
```

기존 74개 스킬 전체 설치, 34개 실행 도구의 정상·오류 입력, 개별/전체 ZIP, MCP 호출 및 296개 모델 평가 명세 중 34개 fixture 연결에 포함된다. CI는 코드 동작만 검증하며 실제 클라이언트의 모델 응답, 전문가 검수나 실제 법적 결과를 보증하지 않는다.
