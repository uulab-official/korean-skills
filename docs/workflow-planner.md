# 한국형 복합 업무 실행 준비 (Preview)

기존 한국어 스킬 추천과 실행 계약을 활용해 복합 업무의 검토 순서와 입력 준비 상태를 확인한다. 기본 제공 업무 레시피 7개는 쇼핑몰, 앱 출시, 개인사업, 법인 인사, 계약·증빙, 한국형 문서, 주거·생활에 대응한다. 레시피는 검토 순서의 예시이며 공식 행정 절차 또는 법정 의무 목록이 아니다.

```sh
echo '{}' | node scripts/ks.mjs plan-workflow
node scripts/ks.mjs plan-workflow --pack seller-operations < examples/plans/seller-review.json
node scripts/ks.mjs plan-workflow < examples/plans/explicit.json
```

MCP `kr_plan_workflow`에 빈 객체를 전달하면 현재 프로필에서 사용할 수 있는 레시피와 단계 목록을 조회한다. `recipe`를 선택하고 선택적으로 `inputs` 배열에 `stepId`와 `input`을 제공하거나, 직접 `steps` 배열을 제공한다. 두 방식을 혼합하지 않는다.

```json
{
  "steps": [
    {"id": "amount", "target": "kr-korean-currency", "input": {"won": 12500}},
    {"id": "csv", "target": "kr-korean-csv", "dependsOn": ["amount"]}
  ]
}
```

최대 20개 단계, 단계 ID는 32자 이하 영문 소문자·숫자·하이픈이며 영문자로 시작한다. 등록된 스킬 또는 `workflow:<id>`만 사용한다. 중복 ID, 알 수 없는 의존 관계, 순환 의존, 범위 밖 스킬, 잘못된 레시피 입력을 거부한다. 의존성 순서가 우선이며 동시에 선택 가능한 단계는 원래 입력 순서를 유지한다. wave는 가장 긴 선행 관계 깊이(1부터 시작)이며 실제 병렬 실행이나 완료 여부를 의미하지 않는다.

입력은 최대 1,000,000 UTF-8 바이트 및 공통 JSON 트리 제한을 적용한다. 결과에는 입력 원문이나 알 수 없는 사용자 필드명이 포함되지 않는다. 가명 단계 ID를 사용하며 실제 개인정보, 계약 원문, API 키는 전달하지 않는다. 지원되는 helper/복합 업무는 공유 스키마 검증을 수행하고, 공식 API/HWPX/절차형 가이드는 별도 수동 검토로 남긴다. 단계별 `inputState`, `nextAction`, `dependencyState`를 확인한다. 모든 의존성은 실행 확인 전까지 unverified이다. 계획 단계에서는 결과를 다른 입력으로 전달하지 않는다. 명시적 단계의 `bindings`는 등록된 동일 단위 포트만 검토하고 실제 값은 로컬 CLI 실행까지 보류한다.

CLI는 입력 누락/불일치가 있는 계획은 JSON 결과를 반환하고 종료 코드 1, 레시피 목록 및 그 외 검토 준비 상태는 0을 반환한다. MCP는 유효한 계획을 결과 객체로 반환하며 구조·권한 오류는 도구 오류로 처리한다. 스키마 일치와 계획 준비는 실제 실행 성공, 업무상 정확성 또는 법적 적합성을 보장하지 않는다. 명령 실행, 파일 변경, 원격 호출, 신고, 결제, 문서 발급은 하지 않는다. 범위 제한 프로필에서는 해당 팩 스킬로만 구성된 레시피를 제공하고 팩 밖 스킬과 복합 업무를 거부한다.

명시적으로 준비된 로컬 실행형 단계만 실행하려면 별도 CLI [검토 기반 실행](reviewed-workflow.md)을 사용한다. 기존 계획 명령과 MCP는 여전히 실행하지 않는다.

`examples/plans/bound-quotation.json`은 견적 결과의 `total`을 원화 표기 도구의 `won`에 연결한다. 직접 의존 단계, 중복·덮어쓰기 금지, 등록된 동일 단위 포트를 검사한다. 연결 필드는 `binding-pending`, 전체 입력 스키마 일치는 미확인(null)으로 표시하며 리터럴 필드의 오류는 실행 전에 확인한다. MCP 계획 도구는 실행하지 않는다. [실행 및 연결 가이드](reviewed-workflow.md).

## 웹 업무 플래너

저장소에서 `node scripts/build-site.mjs --out site-dist` 실행 후 `site-dist/workflow.html`을 연다. 74개 스킬·3개 복합 업무, 7개 레시피, 업무 범위, 단계·선행 관계·등록 포트 연결, 입력 JSON 편집, 검증 및 내보내기를 지원한다. 기존 명시적 steps JSON도 붙여넣어 불러올 수 있다. 브라우저는 같은 읽기 전용 계획 로직만 실행하며 실제 helper 실행, 자동 저장 또는 전송을 하지 않는다. 내보낸 JSON은 CLI `review-workflow`에서 다시 검토한다. 범위를 바꿀 경우 새 계획으로 초기화되며 CLI에서 동일한 `--pack ID`를 명시해야 한다.
