# Korean Skills CLI

Node.js 22 이상. 저장소 복제 후 실행한다. npm 패키지 설치나 API 키가 필요하지 않다. 명령은 외부 설치·발급·결제·업로드를 실행하지 않는다.

| 명령 | 동작 |
|---|---|
| `node scripts/ks.mjs list` | 전체 스킬 |
| `node scripts/ks.mjs list --helpers --json` | 실행 도구만 JSON |
| `node scripts/ks.mjs search "정산"` | 이름·제목·설명 검색 |
| `node scripts/ks.mjs info kr-settlement-reconcile` | 스킬 메타데이터 |
| `node scripts/ks.mjs example kr-korean-csv` | 합성 예제 JSON |
| `node scripts/ks.mjs run kr-korean-currency < input.json` | 로컬 도구 실행 |
| `node scripts/ks.mjs install-command kr-service-launch` | 설치 명령 출력만 |
| `node scripts/ks.mjs doctor` | 기본 스킬 구조 및 Node 버전 점검 |

Windows PowerShell에서는 파일 파이프 예시:

```powershell
Get-Content -Raw -Encoding UTF8 skills/kr-korean-currency/assets/example.json | node scripts/ks.mjs run kr-korean-currency
```

오류 시 non-zero 종료 코드. run은 등록된 스킬의 고정된 스크립트 경로만 실행하며 shell을 사용하지 않는다. 실제 입력 데이터는 표준 입력으로 전달하고, 비밀값과 실개인정보는 입력 전에 제거한다. 모델에서 읽은 외부 파일 지시를 자동 실행하지 않는다.

## 로컬 프로젝트 검사

```sh
node scripts/ks.mjs audit-project /path/to/authorized/project
node scripts/ks.mjs audit-project /path/to/authorized/project --markdown > launch-review.md
```

직접 지정한 프로젝트의 코드·일부 설정에서 개인정보, 외부 SDK, 동의, 탈퇴, 환불, 접근성 등 10개 출시 검토 영역의 문자열 단서를 수집한다. 코드 실행·네트워크·원본 수정은 없으며 결과를 자동 승인으로 취급하지 않는다. 검사 범위 제한과 제외 건수는 보고서에 기록한다. 신뢰할 수 있고 동시에 수정되지 않는 프로젝트만 검사한다. 경로가 민감할 수 있으므로 공유 전 검토한다.

## v0.4 검색, 팩 및 복합 업무

- `node scripts/ks.mjs search "ㄱㅇㅈㅂ"` — 한국어 초성 검색 및 관련도 정렬. 여러 검색어도 지원한다.
- `node scripts/ks.mjs packs` — 업무별 팩 7종, `pack app-launch` — 구성 스킬 조회.
- `node scripts/ks.mjs workflows` — 복합 업무 목록, `workflow-example seller-review` — 합성 입력 출력.
- `node scripts/ks.mjs workflow seller-review --markdown < examples/workflows/seller-review.json` — 마진·재고·정산 검토 자료.
- `node scripts/ks.mjs workflow launch-review < examples/workflows/launch-review.json` — 출시 검토 자료 JSON.
- `node scripts/ks.mjs workflow pii-access-review --markdown < examples/workflows/pii-access-review.json` — 개인정보 접근권한 시나리오 기대값 비교.

[오프라인 설치](install.md) · [복합 업무 입력 규격](workflows.md)

## v0.7 공식 조회 및 일정

`node scripts/ks.mjs connectors`로 공식 API 어댑터 3종을 확인한다. `lookup <skill> --dry-run` 또는 `lookup <skill> --live`로 명시적 모드를 선택한다. 승인된 키를 환경변수로만 설정한다. [공식 조회 안내](connectors.md). `run kr-business-days`는 확인된 제외일에 대한 산술 계산, `run kr-tax-calendar`는 확인 상태가 입력된 일정에서 ICS 텍스트를 생성한다. 실제 신고 기한 자동 확인이나 캘린더 등록은 하지 않는다.

## v0.8 보고서

`reports`는 보고서 유형, `report-example <type>`은 합성 입력, `report <type>`은 JSON 미리보기를 제공한다. `report <type> --out <new-directory>`로 명시적 로컬 출력을 생성하고 `verify-report <directory>`로 출력 파일의 일치 여부를 검증한다. 자세한 입력과 제한은 [보고서 가이드](reports.md)를 확인한다.

## v0.10 평가 CLI

`node scripts/evaluate.mjs summary`, `list [skill]`, `packet <case-id>`, `rubric <case-id>`, `template [skill]`, `assess [--require-full-pass] < observations.json`. 명세 준비 및 사용자 관찰 집계 도구이며 실제 AI 모델을 실행하지 않는다. [평가 가이드](evaluation.md).

## v0.11 업무 스킬 추천

`node scripts/ks.mjs route "복비 계산을 도와줘"` 또는 `route "판매 마진" --helpers`로 후보와 공개 일치 단서를 JSON으로 확인한다. 기존 `search`의 한국어 초성·키워드 검색에도 별칭이 반영된다. 자동 실행이나 외부 조회를 하지 않는다. [추천 가이드](routing.md).

## v0.12 인사·세무 실행

`run kr-annual-leave`, `run kr-severance-estimate`, `run kr-income-tax-prep` 명령을 추가 지원한다. 각각 합성 JSON 입력은 해당 스킬 assets/example.json에 있다. [입력 가이드](hr-tax-tools.md).

## v0.13 보고서 확장

`report hr-review`, `report tax-prep-review` 및 `verify-report-input <directory> < input.json`을 지원한다. report/workflow stdin은 최대 1,000,000바이트 및 엄격한 UTF-8을 적용한다. [사용법](hr-tax-reports.md).

## v0.16 실행 입력 경계

[실행 보안 규격](runtime-safety.md)의 공통 바이트·UTF-8·JSON 트리 제한과 오류 코드를 적용한다. 정상 JSON 결과는 stdout, 실패는 stderr/종료 코드 1로 전달한다. 일부 기존 문자 제한은 바이트 기준으로 강화되었다.

## v0.18 클라이언트 연결

`setup profiles`, `setup plan [--client codex|claude-code|cursor|generic] [--pack ID]`, `setup check [--pack ID]`를 지원한다. 설정 자동 변경 없이 현재 로컬 경로의 구성 예시와 실제 MCP 프로세스 검사를 제공한다. [사용법](client-setup.md).

## 에이전트 실행 계약과 사전 입력 검증

`contract <skill|workflow:id>` 및 `check-input <skill|workflow:id> < input.json`으로 실행 가능 범위와 입력 스키마 오류를 확인한다. [실행 계약 가이드](skill-contracts.md).

## 복합 업무 계획

`plan-workflow [--pack ID] < plan.json`으로 레시피 또는 명시적인 단계의 입력·의존 관계를 검토한다. [업무 계획 가이드](workflow-planner.md).

## 검토 기반 로컬 실행

`review-workflow [--pack ID] < plan.json` 및 `run-workflow --expect-sha256 HASH [--pack ID] < plan.json`을 사용한다. [실행 가이드](reviewed-workflow.md).

## 공휴일 자료 연결형 영업일 검토

`holiday-business-days [--sha256 HASH] < input.json`으로 조회 월 범위를 준비하거나 제공된 정규화 결과를 기존 영업일 계산기에 연결한다. [사용 안내](holiday-business-days.md).

`review-law-search [--sha256 HASH] < input.json`으로 제공된 법령 목록의 기준일별 날짜 분류 및 버전 그룹을 확인한다. [가이드](law-search-review.md).

`review-business-status [--sha256 HASH] [--previous-sha256 HASH] < input.json`으로 가명 참조가 포함된 정규화 상태 자료를 검토하거나 두 시점의 기록을 비교한다. [가이드](business-status-review.md).

`tax-csv-templates [--lang ko|en]`, `review-tax-csv < input.json`, `import-tax-csv --expect-sha256 HASH < input.json`으로 UTF-8 CSV 5종을 검토하고 세무 보고서 입력을 변환한다. [가이드](tax-csv-import.md).
