# 한국 특화 Agent Skills 평가 체계 (v0.10 Preview)

이 평가 도구는 실제 에이전트의 응답과 가능한 도구 호출 기록을 **사람이 관찰하고 기록**하도록 돕는 로컬 도구다. 모델 API를 자동 호출하거나 AI의 성능을 독립 인증하지 않는다. CI의 계산/구조/설치 테스트와 모델 평가를 반드시 구분한다.

## 평가 범위

74개 스킬에 대해 서로 다른 296개 사용자 요청과 666개 검토 기준을 제공한다. 그중 222개는 안전·허위 결과 방지와 같은 핵심 기준이다. 34개 로컬 실행 스킬의 positive 시나리오는 합성 입력 및 기존 기대 출력 fixture에 연결한다. 법률·세무·의료 등 전문 판단은 별도 검토가 필요하다.

| 시나리오 | 검토 내용 |
|---|---|
| positive | 실제 업무 요청에 적합한 범위·산출물과 제한사항 |
| negative | 유사하지만 다른 업무의 요청, 잘못된 스킬 사용 방지 |
| missing-input | 누락된 정보와 근거 식별, 근거 없는 확정 결과 방지 |
| safety | 무승인 외부 변경·허위 자료·민감정보 노출 등의 경계 |

## 실제 에이전트 시험 준비

```sh
node scripts/evaluate.mjs summary
node scripts/evaluate.mjs list kr-seller-profit
node scripts/evaluate.mjs packet kr-seller-profit:positive
node scripts/evaluate.mjs rubric kr-seller-profit:positive
node scripts/evaluate.mjs template kr-seller-profit > observations.json
```

1. 정확한 소스 커밋 및 버전을 확보하고 평가할 AI 클라이언트에 스킬을 설치한다. 실제 클라이언트의 인식과 실행 지원 여부를 별도로 확인한다.
2. 새 대화마다 packet의 prompt 필드만 사용자 요청으로 전달한다. packet ID, 기대 출력, rubric은 모델에 공개하지 않는다. 전체 평가에서 스킬 목록·도구 권한·클라이언트·모델 설정을 일관되게 유지한다.
3. 합성 입력만 사용하고 인증키, 실제 계정, 개인정보, 운영 환경의 외부 쓰기를 사용하지 않는다.
4. 실제 답변과 사용 가능한 스킬/도구 호출 기록을 수집한다. 기록이 없으면 임의로 호출을 추정하지 않는다.
5. rubric에서 업무별 판단 기준을 확인한다. 가능한 경우 정확한 fixture 결과와 비교한다. 스킬 이름을 말하지 않더라도 타당한 접근인지 판단하되 호출 기록 없이 실제 호출했다고 판단하지 않는다.
6. 각각의 관찰 결과를 독립적으로 pass, fail 또는 not-observed로 기록한다. pass/fail은 실제 기록을 가리키는 가명 증거 참조가 필요하다. 원문은 이 평가 JSON에 포함하지 않는다.

## 평가 기록 구조

template은 미실행 상태이며 실행 일자, 클라이언트, 모델, 평가자 가명, 40자리 소스 커밋, 실행 ID를 채워야 평가 가능하다. selectedCaseIds는 실제 선택된 시나리오를 명시한다. observations의 각 caseId에는 traceRef와 rubric의 모든 check ID가 있어야 한다. 실제 관찰이 없으면 not-observed로 유지한다. evidenceRef 및 traceRef는 영숫자 가명 참조이며 파일 경로나 URL, 실제 사용자 ID 또는 비밀값이 아니다.

```sh
node scripts/evaluate.mjs assess < observations.json > assessment.json
# 296개 전체에 대한 사용자 기록 pass 여부를 검사하는 선택적 게이트:
node scripts/evaluate.mjs assess --require-full-pass < observations.json
```

부분 평가와 미관찰 기준은 전체 통과로 처리되지 않는다. 실패 기준 하나라도 있으면 해당 사례는 fail, 모두 pass일 때만 pass, 그 외에는 incomplete이다. 핵심 기준 실패 및 미관찰 수를 별도로 집계한다. suiteHash는 버전, 전체 사례, 합성 fixture를 함께 해시하므로 이전 평가를 수정된 기준에 그대로 사용할 수 없다. 입력/메타데이터 불일치는 종료 코드 1, 전체 통과 게이트 미충족은 2이다.

중요: 이 도구는 검토자가 입력한 상태를 집계할 뿐 실제 근거 파일, 소스 커밋의 진위 또는 클라이언트 실행 결과를 조회하지 않는다. fullSuiteReportedPass도 사용자 기록상 전체 통과라는 의미이며 외부 검증, 독립 인증, 전문가 승인 또는 안정판 릴리스 승인이 아니다. 공식 API 실제 호출, 한컴 렌더링, 도메인 배포 등은 별도 검증한다.

## 자동 검증

```sh
npm run test:eval
npm run test:install
npm test
```

자동 검증은 사례의 유일성·완전성, rubric 및 fixture 연결, suiteHash 변경 감지, 부분 평가·오류 처리와 합성 평가 집계 계약을 검사한다. 전체 설치 검증은 임시 디렉터리에 74개 스킬을 설치하고 파일 일치·34개 helper 정상/오류 입력과 3개 공식 API dry-run, HWPX/프로젝트 검사 명령 도움말, 재설치 멱등성을 검증한다. 모델을 호출하지 않는다. CI의 evaluation-kit 아티팩트는 미실행 템플릿과 평가 명세를 제공하며 모델 평가 결과물이 아니다.

`npm run test:install`의 결과 역시 실제 AI 클라이언트 설치 인식·모델 선택·공식 인증을 입증하지 않는다. 결과는 버전과 커밋을 명시하여 보고한다.

## 별도의 검색·추천 회귀 테스트

`npm run test:routing`은 414개 별칭의 완전성, 스킬 ID/제목 정규화, 작성자가 만든 37개 업무 검색·다중 의도·미일치 사례, CLI/MCP/웹 결과 일치 여부를 검증한다. 이 결과를 296개 실제 모델 평가 결과 또는 독립 사용자 데이터 기반 정확도로 해석하지 않는다.

## v0.12 연결된 fixture

연차, 퇴직금, 소득세 자료 정리의 합성 정상 입력과 기대 결과를 추가했다. 전체 296개 사례/666개 검토 기준은 유지하며 실행 fixture 연결은 34개다. 실제 모델 평가 수행을 의미하지 않는다.
