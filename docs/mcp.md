# Korean Skills MCP (v0.18 preview)

Korean Skills의 34개 입력 기반 Node.js 도구, 3개 복합 검토 업무, 7개 스킬 탐색·입력 검증·계획 도구를 AI 클라이언트에서 직접 호출하는 로컬 stdio MCP 서버다. Node.js 22 이상과 신뢰할 수 있는 이 저장소(또는 전체 ZIP)가 필요하다. npm 의존성, 별도 호스팅 서버, API 키는 필요하지 않다.

## Codex 연결

저장소를 복제한 뒤 자신의 실제 절대 경로로 바꿔 실행한다. 아래 명령은 사용자의 선택으로 Codex 설정을 변경한다.

```sh
codex mcp add korean-skills -- node /absolute/path/korean-skills/scripts/mcp.mjs
codex mcp list
```

또는 Codex 설정에서 stdio 서버의 command를 node로, args를 해당 스크립트의 절대 경로로 지정한다. [Codex MCP 공식 안내](https://developers.openai.com/codex/mcp)를 확인한다.

## 기타 stdio 클라이언트

클라이언트의 MCP 설정 형식에 맞게 command와 args를 등록한다. 예를 들어 mcpServers 형식을 사용하는 클라이언트의 구성 예시는 다음과 같다.

```json
{
  "mcpServers": {
    "korean-skills": {
      "command": "node",
      "args": ["/absolute/path/korean-skills/scripts/mcp.mjs"]
    }
  }
}
```

Windows에서는 JSON 안의 백슬래시 이스케이프와 Node 실행 경로를 확인한다. MCP 전송은 stdout이 JSON-RPC 전용이므로 npm 명령의 출력 배너를 피하고 node 스크립트를 직접 등록한다. 실제 Codex, Claude Code, Cursor 설치·모델 호출 테스트는 별도로 수행해야 한다.

## 대표 요청

- "스마트스토어 판매가 2만원, 비용 1만1500원, 확인한 수수료 5%로 공헌이익을 계산해 줘." → kr_seller_profit
- "이 가명 주문 데이터에서 기대 정산액과 실정산액 차이를 비교해 줘." → kr_settlement_reconcile
- "한국 앱 출시 점검에 필요한 스킬을 찾아줘." → kr_search_skills
- "kr-privacy-policy의 입력 예제와 안내를 보여 줘." → kr_get_skill
- "제공한 판매·재고·정산 JSON을 종합 검토해 줘." → kr_workflow_seller_review
- "내가 제공한 출시 체크리스트와 비식별 코드 단서를 합쳐줘." → kr_workflow_launch_review

각 도구의 JSON Schema는 명시된 필수/선택 필드·자료형·단위만 허용한다. 개별 도구의 실제 검증 로직은 추가 업무 제약을 검사한다. tool list는 44개이며 검색, 가이드 조회, 팩 목록도 포함한다. 법률, 세무, 노무 관련 입력은 적용 시점의 공식 기준을 확인하고 전문가 검토를 거친다.

## 지원 프로토콜 및 범위

- 현대형 2026-07-28: server/discover, 요청별 _meta, resultType, tools/list, tools/call, ping.
- 초기화 방식 2025-11-25, 2025-06-18, 2025-03-26: initialize, notifications/initialized, tools/list, tools/call, ping. 2025-03-26에는 텍스트 결과만 보낸다.
- [MCP 현대형 사양](https://modelcontextprotocol.io/specification/2026-07-28/basic), [버전 관리](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning), [stdio](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio), [이전 초기화 사양](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle).

MCP 전체 기능 또는 SDK 인증을 주장하지 않는다. HTTP, 원격 서버, 구독, 비동기 작업, 프롬프트/리소스 API, 샘플링, 외부 도구 자동 실행은 구현 범위에 없다. 단일 페이지 도구 목록, 2 MiB 프레임 및 1 MiB 결과 제한, JSON 깊이·노드 제한, 알 수 없는 도구 및 추가 입력 필드 거부, 오류 메시지의 원문 비노출을 적용한다.

## 보안 및 데이터

MCP에서 제공하는 도구는 전달된 값만 계산하거나 저장소의 공개 SKILL.md와 합성 예제를 읽는다. 임의 경로 읽기, 프로젝트 파일 스캔, HWPX 파일 쓰기, 설치, 공식 API live 호출, 결제·발주·신고·배포 및 임의 셸은 노출하지 않는다. 별도 CLI로만 실행하는 기능은 사용자가 직접 승인해야 한다. 로컬 MCP는 호스트 앱이나 AI 모델이 요청·결과를 보관하거나 전송하지 않는다는 보장이 아니다. 실개인정보, 원문 계약서, 인증정보, 토큰 대신 가명·마스킹된 데이터를 사용한다.

## 검증

```sh
node --test tests/mcp.test.mjs
npm test
```

테스트는 실제 stdio 프로세스, 34개 기존 합성 fixture와 결과 일치, 스키마·업무 입력 검증, 구형 초기화 및 현대형 요청별 메타데이터, 잘못된 프레임과 오류 복구, 허용된 도구 범위를 검사한다. CI 통과는 외부 AI 클라이언트나 전문가 검수의 성공과 별개다.

`kr_business_days`는 사용자가 공급한 주말·제외일에 따른 일수 계산, `kr_tax_calendar`는 사용자 확인 상태가 있는 일정의 ICS 텍스트 생성 도구다. 법제처·한국천문연구원·국세청 공식 API는 CLI의 명시적 live 모드에서만 사용하며 MCP로 노출하지 않는다.

`kr_route_task`는 query(최대 500자), 선택 helpersOnly, limit(1~10)를 받아 후보 스킬, 점수와 일치한 공개 별칭을 반환한다. 다중 업무와 초성은 선택 필요 상태로, 단서가 없으면 no-match로 표시한다. 자동 스킬 실행이나 법적 판단은 하지 않는다. [추천 가이드](routing.md).

`kr_annual_leave`, `kr_severance_estimate`, `kr_income_tax_prep`는 제공된 기록과 검토된 값만 처리한다. [인사·세무 도구](hr-tax-tools.md) 참조. 실제 법정 권리·세액·지급·신고 판정이나 실행을 하지 않는다.

## v0.18 팩별 범위 및 연결 준비

`node scripts/mcp.mjs --pack <pack-id>`는 선택 팩의 helper 및 범위 제한된 7개 탐색·입력 검증·계획 도구만 제공한다. 외부 팩의 helper/가이드 및 복합 MCP 업무는 거부한다. 기존 인수 없는 서버는 그대로 유지한다. `node scripts/ks.mjs setup check --pack <pack-id>`로 로컬 실제 stdio 검사를 실행하고 `setup plan --client codex --pack <pack-id>`로 설정 예시를 만든다. [클라이언트 연결 가이드](client-setup.md). 실제 앱 연결 검증이나 OS 보안 격리는 별도다.

- 가명 정책과 권한 기대 시나리오를 비교하려면 `kr_workflow_pii_access_review`를 사용한다. 전체 프로필에서만 제공하며 실제 접근제어·감사 저장·네트워크 호출은 수행하지 않는다.

`kr_skill_contract`와 `kr_validate_input`은 실제 지원 스키마와 실행 경로를 조회하고 입력 오류를 실행 전에 진단한다. 업무 팩 범위를 유지하며 실제 업무 규칙 검사와 실행은 하지 않는다. [실행 계약 가이드](skill-contracts.md).

`kr_plan_workflow`는 업무 레시피 조회와 최대 20개 단계의 의존 관계·스키마 준비 상태를 검토한다. 의존성 실행·데이터 전달을 자동으로 수행하지 않는다. [업무 계획 가이드](workflow-planner.md).
