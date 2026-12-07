# AI 클라이언트 연결 준비 및 업무별 MCP 범위 (v0.18 Preview)

Node.js 22 이상과 검증한 전체 ZIP 또는 신뢰된 소스 체크아웃이 필요하다. 실제 실행 중인 Node 경로와 저장소의 MCP 진입점 절대 경로를 사용해 연결 설정 예시를 출력한다. 기존 AI 클라이언트 설정을 읽거나 변경하지 않고, 클라이언트나 모델을 실행하지 않는다.

## 빠른 시작

```sh
node scripts/ks.mjs setup profiles
node scripts/ks.mjs setup check --pack seller-operations
node scripts/ks.mjs setup plan --client codex --pack seller-operations
```

plan 결과의 configuration 값만 검토한 후 실제 사용하는 클라이언트의 설정에 추가한다. 기존 항목을 지우거나 설정 파일 전체를 덮어쓰지 않는다. 로컬 절대 경로를 다른 사람에게 공유하거나 저장소에 커밋하지 않는다. 클라이언트별 조직 정책·승인·실제 연결 상태도 확인한다.

| 클라이언트 | 출력 | 설정 위치 예시 |
|---|---|---|
| Codex | TOML | config.toml |
| Claude Code | JSON | 프로젝트 .mcp.json |
| Cursor | JSON | 프로젝트 .cursor/mcp.json |
| generic | JSON | 호환 stdio MCP 클라이언트의 설정 |

공식 문서에서 최신 설정 위치 및 지원 범위를 확인한다: [Codex](https://developers.openai.com/codex/mcp), [Claude Code](https://code.claude.com/docs/en/mcp), [Cursor](https://cursor.com/docs/mcp). Node 및 스크립트 경로에 공백이나 한글이 있어도 별도 argv와 JSON/TOML 이스케이프를 사용한다. 개별 클라이언트의 프로세스 실행 구현은 별도 검증 대상이다.

## 업무별 MCP 프로필

기존처럼 인수 없이 node scripts/mcp.mjs를 실행하면 전체 44개 도구를 제공한다. --pack 옵션을 지정하면 7개 업무 팩 중 하나의 스킬에 속하는 실행 도구만 제공하고, 검색·추천·가이드·팩 조회·실행 계약·입력 검증·업무 계획도 해당 범위로 제한한다. 팩에 없는 스킬의 가이드와 도구 이름을 직접 요청해도 거부한다. 팩 제한 모드에서는 복합 업무 MCP 도구 3개를 비활성화한다. 공식 API live 조회 및 파일 쓰기는 두 모드 모두 MCP에 노출하지 않는다. 설치된 코드 전체를 샌드박스로 격리하는 기능은 아니며, 신뢰된 호스트가 프로필 인수를 바꾸거나 전체 서버를 실행할 수 있다.

```sh
node scripts/ks.mjs setup plan --client claude-code --pack company-hr
node scripts/ks.mjs setup plan --client cursor --pack app-launch
node scripts/ks.mjs setup plan --client generic
```

팩 모드 서버 이름은 korean-skills-<pack-id>로 구분한다. 스킬 설치는 기존 Python install.py에서 같은 팩을 선택할 수 있으나 이 설정 계획과는 별도다.

## 로컬 연결 검사

```sh
node scripts/ks.mjs setup check
node scripts/ks.mjs setup check --pack app-launch
npm run test:client
```

check는 검증된 현재 Node와 MCP 서버를 별도 프로세스로 시작하고 합성 JSON-RPC 요청을 보낸다. 2026-07-28 및 2025-11-25/2025-06-18/2025-03-26 프로토콜의 초기 연결 메시지, 목록, ping, 가이드와 검색·추천·팩 조회, 범위 밖 도구 거부를 점검한다. 오류 및 stdout 계약을 검사하며 프로세스당 15초 타임아웃을 둔다. 실제 AI 앱을 호출하거나 모델 응답을 검증하는 것은 아니다. 모델/호스트가 개인정보를 저장·전송하지 않는다고 보장하지 않으며 합성·가명 입력만 사용한다. CI는 8개 구성의 실제 stdio 프로세스, 설정 형식, 경로 이전, 압축 해제본을 검증한다.

[설치 안내](install.md) · [MCP 상세](mcp.md) · [배포 검증](release.md)
