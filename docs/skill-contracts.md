# 스킬 실행 계약과 사전 입력 검증

74개 스킬 및 3개 복합 업무의 실행 가능 범위를 조회하고, 34개 로컬 helper 및 복합 업무의 공유 입력 스키마를 실행 전에 검사한다.

```sh
node scripts/ks.mjs contract kr-quotation
node scripts/ks.mjs contract workflow:seller-review
node scripts/ks.mjs check-input kr-quotation < skills/kr-quotation/assets/example.json
node scripts/ks.mjs check-input workflow:seller-review < examples/workflows/seller-review.json
```

MCP에서는 `kr_skill_contract`에 `target`을 전달하고, `kr_validate_input`에는 `target`과 `input` 객체를 전달한다. 전체 MCP는 44개 도구(34 helper, 3 복합 업무, 7 탐색/검증/계획)를 제공한다. 업무 팩 제한 모드에서는 선택한 팩의 스킬만 조회·검증하며 다른 스킬과 복합 업무는 거부한다.

계약은 실행 방식, 실제 사용 가능한 MCP 이름, 저장소 기준 가이드·합성 예제 경로, 지원 스키마, 명령 인수, 필요한 공식 API 키 환경변수 이름과 live 승인 필요성을 구분한다. 공식 API는 dry-run 명령만 안내하며 HWPX는 CLI 도움말을 안내한다. 실행형 helper가 아닌 스킬은 스키마가 없을 수 있다. 키의 값이나 임의 파일은 읽지 않는다.

사전 검증은 실제 MCP 호출에 사용하는 동일 스키마를 기준으로 필수값 누락, 예상 자료형, 정수 범위, 문자열/배열 길이, 형식, 허용 값, 알려지지 않은 필드를 검사한다. 상세 경로에는 스키마에 등록된 필드명과 배열의 0 기반 인덱스만 포함한다. 알려지지 않은 필드는 개수만 반환한다. 최대 50개 상세 오류와 전체 건수, 잘림 여부를 제공한다. 입력 JSON은 1,000,000 UTF-8 바이트 및 기존 JSON 트리 제한을 적용한다. MCP 전송 프레임의 별도 제한도 적용된다.

CLI는 스키마 일치 시 종료 코드 0, 불일치 또는 스키마 미제공 시 1을 반환한다. 정상적으로 검사한 MCP 응답은 `schemaMatches`가 false인 경우도 결과 객체로 반환한다. 스키마가 없는 대상은 `schemaMatches: null`, `state: schema-unavailable`이다. 실제 helper 실행, 업무상 조건·날짜 유효성·증빙 진위·법적 기준 검토, 설치 또는 공식 API 조회를 하지 않는다. 원문 개인정보·비밀값은 전달하지 않는다.

여러 실행 계약을 검토 순서에 따라 연결하려면 [업무 계획](workflow-planner.md)을 사용한다.

로컬 helper 계약의 `bindingPorts`는 검토 기반 CLI 실행에서 연결할 수 있는 최상위 입력·결과 필드와 단위(KRW, days, units, date)를 제공한다. 빈 목록은 해당 방향의 연결을 제공하지 않는다는 뜻이다. 동일 단위라도 업무상 의미가 같은지는 별도 확인한다. [데이터 연결 안내](reviewed-workflow.md).
