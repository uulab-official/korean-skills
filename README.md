# Korean Skills 🇰🇷

**한국을 위한 AI Agent Skills — UULAB Open Source**

[![Skill validation](https://github.com/uulab-official/korean-skills/actions/workflows/ci.yml/badge.svg)](https://github.com/uulab-official/korean-skills/actions/workflows/ci.yml) [![License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)

한국의 개발·사업·법률·행정·세무·노무·셀러·생활·문서 업무를 위한 오픈소스 스킬 모음.

**74개 스킬 · 34개 독립 Node.js 실행 도구 · 공식 API 어댑터 3종 · HWPX 도구 · 7개 분야 · v0.23.0 Preview**

[English](README.en.md) · [전체 카탈로그](docs/catalog.md) · [로컬 도구](docs/local-tools.md) · [CLI 사용법](docs/cli.md)

## 개인정보 권한 검토 보고서

권한 정책 시나리오 검토 결과를 6번째 근거 기반 보고서로 내보낸다. 정책과 개별 시나리오의 KST 날짜별 증빙을 연결하고 예상 외 허용·거부·사유 불일치 CSV 및 원본 입력 재생성 검증을 지원한다. 실제 접근권한 집행이나 감사 로그 저장은 하지 않는다.

[보고서 가이드](docs/reports.md)

## v0.23 — 인사·세무 웹 도구

기존 CLI/MCP의 연차 기록 잔액, 퇴직금 예상 시나리오, 소득세 자료 분류 엔진을 오프라인 브라우저에 연결했다. 이후 정산 대사, 업무일, 중개보수 상한 시나리오를 추가해 총 16종 계산·검토 도구를 제공한다. 발생 건별 잔액, 거래별 증빙 검토, 수입·지출 분류 및 재사용 증빙을 표로 확인하며 큰 결과는 50행씩 탐색한다. 각 표에서 참조·분류·검토 사항을 검색하고 일치하는 전체 행을 CSV로 다운로드할 수 있다. 전체 결과 JSON은 유지된다. 퇴직 대상 미확인 시 예상 지급액은 표시하지 않는다.

CI는 기존 웹 소스뿐 아니라 실제 운영 origin으로 생성·검증한 배포 파일에서도 전체 16종 Chrome 상호작용을 검사한다. 법정 권리, 실제 지급액, 과세소득 및 신고를 결정하지 않는다.

[웹 도구 가이드](docs/web-tools.md)

## v0.22 — 브라우저 계산기 입력 안정성

10종 계산기의 브라우저 입력에 CLI/MCP와 동일한 JSON 트리 제한과 1,000,000 UTF-8 바이트 제한을 적용한다. 입력 폼과 JSON 모드를 오갈 때 누락된 항목과 명시적인 빈 배열을 구분하고, 지원하지 않는 값을 임의로 삭제하지 않는다. 필드별 오류 표시·포커스와 데스크톱/모바일 3종 화면의 전체 계산기 회귀 테스트를 추가했다.

```sh
npm run test:browser
node --test tests/web-tools.test.mjs
```

[웹 계산기 가이드](docs/web-tools.md). 정적 웹은 서버 API를 호출하지 않는다. 실제 호스팅의 게시 상태는 별도로 확인한다.

## v0.21 — 검증된 운영 아티팩트 승격

운영 주소 기준 정적 사이트를 CI에서 빌드하고, 필수 검증 이후 동일 소스의 재빌드와 대조한다. 운영 manifest와 정확한 CI 커밋·실행·시도 번호에 묶인 승격 기록의 GitHub 빌드 출처 서명을 제공한다. 기존 Cloudflare Pages 프로젝트로의 직접 업로드는 관리자가 명시적으로 승인한 수동 워크플로에서만 실행한다.

기존 미완료 배포, 잘못된 프로젝트 설정, CI/서명/파일 불일치가 있으면 업로드하지 않는다. 별도 백엔드 없이 실제 운영 응답까지 재검증한다. 외부 계정의 배포 토큰 및 승인, 성공한 운영 게시 확인은 별도다.

[운영 배포 및 복구 가이드](docs/deployment.md) · [배포 워크플로](.github/workflows/pages-promote.yml)

## v0.20 — 운영 URL 및 배포 후 검증

Cloudflare Pages의 확장자 없는 URL에 맞춰 canonical과 sitemap을 정리하고, 실제 404 응답용 오류 페이지를 추가했다. 검증된 로컬 소스에서 다시 만든 사이트와 운영 HTTPS 응답의 모든 공개 자산을 바이트 단위로 비교한다. MIME, CSP 등 보안 헤더, canonical 리다이렉트, 존재하지 않는 경로의 404, manifest 재확인을 포함한다.

```sh
npm run test:live-site
npm run verify:live -- --base-url https://korean-skills.pages.dev/
```

두 번째 명령은 실제 운영 사이트에 GET 요청을 보낸다. 현재 소스 버전과 같은 운영 배포가 성공한 후 실행한다. [배포 가이드](docs/deployment.md). CI의 합성 응답 테스트와 실제 공개 호스트 검증을 구분한다.

## v0.19 — 정적 배포 검증

정적 사이트의 파일 목록, 경로, 크기, SHA-256과 신뢰된 소스의 재빌드 결과를 배포 전에 비교한다. 미리보기와 명시적 HTTPS 운영 빌드를 모두 CI에서 검사한다.

```sh
npm run build:site
npm run verify:site
```

[배포 검증](docs/deployment.md). 실제 운영 호스트 배포 및 외부 서비스 상태 확인과는 별도다.

## v0.18 — 업무별 MCP 연결 및 설치 진단

Codex·Claude Code·Cursor·호환 stdio 클라이언트의 설정 예시를 현재 로컬 경로에 맞춰 생성한다. 7개 업무 팩별 MCP 범위를 제공하고 범위 밖 실행·가이드 조회를 거부한다. 전체 서버와 팩별 서버는 4개 지원 프로토콜에서 실제 로컬 stdio 연결 검사를 수행할 수 있다.

```sh
node scripts/ks.mjs setup profiles
node scripts/ks.mjs setup check --pack seller-operations
node scripts/ks.mjs setup plan --client codex --pack seller-operations
```

[클라이언트 연결 가이드](docs/client-setup.md). 설정을 자동 수정하지 않으며 실제 AI 앱 호환성과 모델 평가를 인증하지 않는다.

## v0.17 — 서명된 출처와 릴리스 검증

명시적 버전별 요청에 대해 성공한 CI 빌드와 정확한 소스 재빌드를 대조하고 GitHub 서명 출처를 검증한 뒤 프리릴리스 초안을 준비한다. 실제 공개 전에 전체 첨부 파일을 다시 다운로드해 바이트를 비교한다. 모든 CI Actions는 확인한 커밋 SHA로 고정한다. 자동 안정판 승격은 없다.

[릴리스 검증 및 배포 안내](docs/release.md) · [GitHub Releases](https://github.com/uulab-official/korean-skills/releases)

## v0.16 — 실행 경계 표준화 및 프로덕션 품질 게이트

34개 독립 실행 도구와 3개 공식 API 어댑터에 공통 생성형 CLI 경계를 적용했다. 제한을 초과한 스트림을 EOF 전에 차단하고 엄격한 UTF-8·JSON 트리 검증 및 오류 원문 비노출을 적용한다. 독립 ZIP 실행과 기존 합성 계산 결과를 유지한다.

```sh
npm run test:runtime
npm test
```

[실행 보안 규격](docs/runtime-safety.md). 일부 기존 문자 수 제한을 바이트 제한으로 강화했다. 운영 환경의 샌드박스나 전문가 인증은 별도다.

## v0.15 — 검증된 ZIP 검사 및 안전한 추출

개별 스킬 또는 전체 ZIP을 하나만 내려받아도 명시적으로 제공한 SHA-256과 내부 구조를 검증할 수 있다. 악성 경로, 특수 파일, Windows 예약 이름, 대소문자 및 파일/디렉터리 충돌, 잘못된 카탈로그·라이선스·업무 팩을 거부한다. 검증한 파일만 신규 폴더에 추출하고 실행하지 않는다.

```sh
python scripts/bundle.py inspect --archive kr-korean-currency.zip --sha256 <expected-sha256>
python scripts/bundle.py extract --archive kr-korean-currency.zip --sha256 <expected-sha256> --dest verified-skill
```

[ZIP 검사·추출 가이드](docs/unpacking.md). 해시는 별도 신뢰 경로로 확인해야 하며 디지털 서명이나 코드 안전성 인증이 아니다.

## v0.14 — 오프라인 배포 및 안전한 버전 이전

전체 ZIP에 설치 도구를 포함하고 `--all` 전체 선택을 지원한다. 이전 릴리스의 소스와 기존 설치본을 비교하여 파일 변경·추가·삭제 예정과 사용자 수정 충돌을 확인한다. 검토한 planHash가 일치하는 경우에만 선택한 최신 스킬을 새 폴더에 스테이징하며, 기존 설치를 덮어쓰거나 자동 활성화하지 않는다.

[설치 가이드](docs/install.md) · [버전 이전 가이드](docs/migration.md).

## v0.13 — 직원별 인사·세무 통합 보고서

기존 3종에 직원별 연차·퇴직금 검토 및 귀속연도별 소득세 자료 보고서를 추가했다. 총 5종의 보고서를 JSON·Markdown·인쇄용 HTML·CSV로 내보내고 증빙 검토 상태와 자료 누락을 분리한다. 원본 입력 재생성 및 전체 출력 파일 비교도 지원한다.

```sh
node scripts/ks.mjs report hr-review --out ../hr-review < examples/reports/hr-review.json
node scripts/ks.mjs report tax-prep-review --out ../tax-review < examples/reports/tax-prep-review.json
node scripts/ks.mjs verify-report-input ../hr-review < examples/reports/hr-review.json
```

[인사·세무 보고서 가이드](docs/hr-tax-reports.md). 실제 법정 권리·세액·지급·신고 및 증거의 진정성은 검증하지 않는다.

## v0.12 — 인사·세무 실무 도구

연차 발생·사용·소멸 기록 대조, 확인된 임금·근속일수 기준 퇴직금 예상 계산, 귀속연도별 소득세 자료 정리 도구를 추가했다. 3종 모두 기존 CLI와 read-only MCP에서 실행한다. 실제 법적 권리·세액·신고 및 지급 여부는 독립 검토가 필요하다.

```sh
node scripts/ks.mjs run kr-annual-leave < skills/kr-annual-leave/assets/example.json
node scripts/ks.mjs run kr-severance-estimate < skills/kr-severance-estimate/assets/example.json
node scripts/ks.mjs run kr-income-tax-prep < skills/kr-income-tax-prep/assets/example.json
npm run test:hr-tax
```

[인사·세무 도구 입력 가이드](docs/hr-tax-tools.md)

## v0.11 — 한국어 업무 스킬 추천

74개 스킬의 414개 별칭·업무 단서를 관리하고, 업무 문장을 기반으로 관련 스킬 후보와 근거를 제안한다. 다중 업무·초성 검색에는 선택 필요 상태를 표시하고 일치하는 업무 단서가 없으면 추천하지 않는다. 중첩 단서가 별도 위치에 반복되면 복합 업무 후보를 유지하고, 짧은 별칭의 우연한 접두어 매칭을 줄인다. 동일 단서 반복은 점수를 높이지 않는다. 자동 실행이나 공식 판단을 하지 않는다.

```sh
node scripts/ks.mjs route "스마트스토어 마진과 정산 차이를 확인하고 싶어"
node scripts/ks.mjs search "복비"
npm run test:routing
```

동일한 엔진을 CLI, MCP `kr_route_task`, 공개 사이트의 Task Finder에 적용했다. [한국어 검색·추천 가이드](docs/routing.md).

## v0.10 — 1.0 출시 준비: 스킬별 평가 및 전체 설치 검증

74개 스킬의 296개 업무별 평가 시나리오와 666개 검토 기준을 구체화했다. 31개 실행 도구의 실제 기대 출력과 연결하고, 프롬프트와 검토용 rubric, 평가 기록 템플릿, 사용자 관찰 결과 집계를 분리한다. 3개 OS의 임시 설치 폴더에서 전체 스킬 파일 일치 및 실행 테스트를 구성했다.

```sh
node scripts/evaluate.mjs summary
node scripts/evaluate.mjs packet kr-seller-profit:positive
node scripts/evaluate.mjs rubric kr-seller-profit:positive
npm run test:install
```

[평가 및 검증 가이드](docs/evaluation.md). 모델 평가 자동 실행이나 독립 전문가 인증은 제공하지 않는다. 실제 에이전트 시험은 별도 수행한다.

## v0.9 — 공개 웹사이트 및 검색 디렉터리

74개 스킬의 개별 실무 가이드, 7개 분야·7개 업무 팩, 초성·복수 검색어 검색, 실행 방식 필터, 계산기 딥링크를 제공하는 정적 사이트 생성기를 추가했다.

```sh
npm run build:site
# site-dist/index.html 열기
```

미리보기는 색인을 비활성화한다. 승인된 실제 HTTPS 주소를 지정한 운영 빌드만 canonical·sitemap을 생성한다. [배포 가이드](docs/deployment.md). 실제 운영 도메인 배포와 검색엔진 등록은 별도다.

## v0.8 — 근거 기반 업무 보고서

쇼핑몰 운영, 한국 서비스 출시, 업무일·일정의 세 가지 검토 보고서를 **JSON·Markdown·인쇄용 HTML·CSV·조건부 ICS·SHA-256 manifest**로 생성한다. 출처 참조·검토일·적용기간·누락 증빙을 연결하고, 근거가 부족한 일정은 ICS에서 제외한다. 사용자가 제공한 증빙 기록은 외부 검증이나 법적 승인과 다르다.

```sh
node scripts/ks.mjs reports
node scripts/ks.mjs report seller-review < examples/reports/seller-review.json
node scripts/ks.mjs report seller-review --out ../seller-report < examples/reports/seller-review.json
node scripts/ks.mjs verify-report ../seller-report
```

[보고서 입력 규격 및 사용법](docs/reports.md). 파일 쓰기는 명시적인 로컬 CLI에서만 허용한다. 기존 출력은 덮어쓰지 않는다.

## v0.7 — 공식 법령·공휴일 데이터와 업무 일정

국세청 상태조회에 법제처 법령 목록과 한국천문연구원 공휴일 API를 추가했다. 사용자 소유 인증키와 명시적 live 승인이 필요하다. 신규 영업일 계산 및 세무 일정 ICS 생성 도구는 사용자가 확인한 날짜를 처리한다.

```sh
node scripts/ks.mjs connectors
node scripts/ks.mjs lookup kr-law-search --dry-run < skills/kr-law-search/assets/example.json
node scripts/ks.mjs lookup kr-public-holidays --dry-run < skills/kr-public-holidays/assets/example.json
node scripts/ks.mjs run kr-business-days < skills/kr-business-days/assets/example.json
node scripts/ks.mjs run kr-tax-calendar < skills/kr-tax-calendar/assets/example.json
```

[공식 조회](docs/connectors.md) · [배포 가이드](docs/distribution.md). 실제 발급 키 호출은 미검증이며 공포일 기준 법령 목록은 실제 시행 조문의 적용 여부를 보장하지 않는다.

## v0.6 — 설치 없는 한국형 웹 계산기

**16개 브라우저 도구 · 7개 업무 팩 · 기존 CLI/MCP와 동일한 계산 코드**

[오프라인 웹 도구 사용법](docs/web-tools.md) · [웹사이트 소스](apps/website/)

저장소를 복제하고 `apps/website/index.html` 또는 `apps/website/tools.html`을 브라우저에서 연다. 판매 마진, 손익분기, 재고/발주량, 생활비, 자동차 유지비, 원화 표기, 견적, 부가세, 원천징수, 급여 계산을 입력 폼과 JSON으로 실행한다. 설치·계정·API 키·운영 서버는 필요하지 않다. 계산은 브라우저 내부에서 실행하고 입력을 저장하지 않는다. 세율·수수료는 사용자가 검증한 값을 사용한다. 현재 운영 사이트 배포는 별도이며 최신 CI에서 생성물 및 브라우저 상호작용을 검증한다.

## 빠른 시작

Agent Skills 호환 설치 도구에서 원하는 스킬을 설치할 수 있습니다. 실행 전 스킬 내용과 권한을 검토하세요.

```sh
npx skills add uulab-official/korean-skills --skill kr-service-launch
```

로컬 실행 도구와 카탈로그 CLI는 Node.js 22+만 있으면 실행됩니다. 패키지 설치 또는 자체 서버가 필요하지 않습니다.

```sh
git clone https://github.com/uulab-official/korean-skills.git
cd korean-skills
node scripts/ks.mjs list --helpers
node scripts/ks.mjs search "개인정보"
node scripts/ks.mjs info kr-privacy-audit
node scripts/ks.mjs example kr-korean-currency
node scripts/ks.mjs run kr-korean-currency < skills/kr-korean-currency/assets/example.json
npm test
```

## v0.5 — 로컬 MCP

**44개 MCP 도구**: 34개 로컬 계산·검토 도구, 3개 복합 업무, 7개 탐색·입력 검증·업무 계획 도구. Node.js 22+만으로 stdio를 통해 제공한다. 외부 API live 호출, 파일 쓰기, 임의 파일 접근, 셸 실행은 MCP로 노출하지 않는다.

```sh
codex mcp add korean-skills -- node /absolute/path/korean-skills/scripts/mcp.mjs
codex mcp list
```

[로컬 MCP 연결 및 입력 규격](docs/mcp.md). 최신 현대형 요청별 프로토콜과 이전 초기화 방식을 대상으로 한다. 실제 에이전트 클라이언트 호환성은 별도 확인한다. 전체 ZIP에도 CLI/MCP 실행에 필요한 파일을 포함한다.

## v0.4 — 업무 팩, 오프라인 설치, 복합 업무 실행

일곱 개 업무 팩으로 필요한 스킬만 선택할 수 있다. Python 3.11+ 설치 도구는 명시적 대상 폴더에 대해서만 동작하고, 미리보기·설치·검증을 분리한다. 기존 수정 파일은 덮어쓰지 않는다.

```sh
node scripts/ks.mjs packs
node scripts/ks.mjs pack seller-operations
node scripts/ks.mjs search "ㄱㅇㅈㅂ"
python scripts/install.py plan --dest /path/to/skills --pack app-launch
# 설치 내용과 경로 검토 후:
python scripts/install.py apply --dest /path/to/skills --pack app-launch
python scripts/install.py verify --dest /path/to/skills --pack app-launch
```

세 가지 복합 업무는 별도 서버 없이 입력을 계산·검토 자료로 통합한다.

```sh
node scripts/ks.mjs workflow seller-review --markdown < examples/workflows/seller-review.json
node scripts/ks.mjs workflow launch-review --markdown < examples/workflows/launch-review.json
node scripts/ks.mjs workflow pii-access-review --markdown < examples/workflows/pii-access-review.json
```

[설치 가이드](docs/install.md) · [복합 업무 가이드](docs/workflows.md)

## 프로젝트 직접 검사 및 독립 설치 ZIP

```sh
node scripts/ks.mjs audit-project /path/to/authorized/project --markdown
python scripts/bundle.py build --out dist
python scripts/bundle.py verify --out dist
```

프로젝트 직접 검사는 읽기 전용 코드 단서 수집이며 자동 준법 판정이 아니다. 배포 ZIP은 스킬별 독립 설치 구조, 고정 파일 순서, SHA-256 무결성 및 압축 해제 후 실행 검증을 지원한다. [배포 가이드](docs/distribution.md) · [CLI 가이드](docs/cli.md)

## v0.3 대표 기능

- **개인정보 권한 검증:** 사용자 × 화면 × 개인정보 항목 × 레코드 단위 정책 시뮬레이션. 거부 우선, 권한 만료, 사유코드와 감사 이벤트 확인.
- **문서 초안:** 실제 처리 목록 기반 개인정보처리방침, 미결재 공문 Markdown/A4 인쇄 HTML, 제공된 법령 조문 버전 대조.
- **HWPX:** Python 3.11+로 승인된 빈 템플릿의 ZIP/XML 구조 확인 및 단일 런 텍스트 치환. 실제 한컴 렌더링은 별도 확인.
- **국세청:** 사용자가 발급받은 API 키를 이용한 공식 사업자 상태조회 어댑터. dry-run 기본 안전 경로, 명시적 live 승인, 모의 응답 테스트.

[공식 API 및 HWPX 사용법](docs/connectors.md)

## 추천 업무 흐름

| 업무 | 스킬 |
|---|---|
| 한국 앱·웹 서비스 출시 준비 | kr-service-launch |
| 소스코드 개인정보 힌트 탐색 | kr-privacy-audit |
| 동의 이력 및 약관 버전 정리 | kr-consent-history |
| 상품정보 증빙 및 누락 검토 | kr-product-disclosure |
| 판매 마진과 정산 차이 분석 | kr-seller-profit, kr-settlement-reconcile |
| 한국 시간 및 공식 출처 적용일 관리 | kr-kst-deadline, kr-source-evidence |
| 한국어 CSV, 원화 표시 | kr-korean-csv, kr-korean-currency |

## 프로젝트 운영

- [카탈로그](docs/catalog.md), [CLI](docs/cli.md), [공식 출처 원칙](docs/sources.md)
- [사용 및 검증 가이드](docs/usage.md), [변경 이력](CHANGELOG.md), [로드맵](ROADMAP.md)
- [기여](CONTRIBUTING.md), [보안](SECURITY.md), [면책](DISCLAIMER.md), [라이선스](LICENSE)

카탈로그 JSON이 목록과 정적 웹사이트의 원본입니다. 변경 후 `npm run generate`로 다시 생성하고 `npm test`를 실행하세요. `apps/website/index.html`은 로컬에서 열 수 있습니다.

## 신뢰성 및 제한

Local-first, 공식 근거 우선, 최소 권한, 민감정보 최소화. 프리뷰는 법률·세무·노무 자문이나 규정 준수 인증을 제공하지 않습니다. 법령·요율·외부 API는 적용 시점의 공식 원문을 확인해야 합니다. 국세청 상태조회 코드는 공식 명세 및 mock 테스트 기반이며 실제 API 키를 이용한 호출은 미검증입니다. HWPX 한컴 렌더링, 에이전트별 설치·트리거 동작과 전문가 검수는 별도 검증이 필요합니다. 평가 시나리오는 모델 평가 실행 결과가 아닙니다.

Maintained by [UULAB](https://github.com/uulab-official).

웹 실무 도구는 견적·부가세·연차·소득세·정산 입력 배열 7종에 표 편집을 지원한다. 최대 100행, 적용/취소, 필수값 검증 및 null/누락/0 보존을 지원하며 대규모 데이터는 기존 JSON 모드를 유지한다.

표 편집기에서 엑셀 탭 구분 복사 데이터와 CSV를 가져올 수 있다. 헤더 매핑, 전체 행 검증, 명시적 추가·교체 및 취소를 지원하며 입력은 브라우저 메모리에만 유지한다.

7개 표 편집 배열에서 빈 CSV 템플릿 다운로드와 엑셀 열 이름 복사를 제공한다. 붙여넣기 크기를 표시하고 제한을 넘은 데이터는 일부만 가져오지 않고 전체 거부한다.

로컬 CSV·TSV 파일을 선택해 UTF-8 데이터를 미리 확인하고 표에 가져올 수 있다. 파일 크기·인코딩 제한과 늦은 읽기 결과 차단을 적용하며 서버 업로드나 자동 저장은 없다.

HWPX 단일 문서는 `fill-preview`로 파일 생성 전 해시·크기·치환 결과를 확인하고 `fill-verify`로 구조 검사와 선택적 신뢰 해시·원본 입력 재생성 대조를 수행한다. 실제 한컴 렌더링은 별도 검증한다.

HWPX 문서 일괄 생성은 템플릿에서 빈 Excel용 UTF-8 CSV 헤더를 추출하고 최대 20건을 입력받아 기존 미리보기·생성·재검증 흐름으로 실행할 수 있다. 서버와 별도 라이브러리는 필요하지 않다.

HWPX 생성 전 `fill-preview` 또는 `batch-plan`에서 출력 SHA-256을 확인하고 `--expect-sha256`으로 검토 결과와 실제 출력 바이트를 고정할 수 있다. 불일치 시 파일 쓰기를 차단한다.

HWPX `field-map`으로 문서·표 내부의 치환 필드 위치, 선언된 셀 주소와 서식 참조를 읽기 전용으로 확인할 수 있다. 기존 표 구조 보존을 합성 테스트로 검증하며 실제 한컴 렌더링은 별도다.

HWPX에서 동일 문자 서식의 연속 런에 분할된 치환 토큰을 명시적 미리보기·해시 검토 후 새 템플릿에 정규화할 수 있다. 기존 fill의 엄격한 입력 경계와 원본 보존은 유지한다.

HWPX `table-check`로 표의 선언된 행·열·병합 범위, 셀 겹침 및 누락을 로컬에서 검토할 수 있다. `--strict`로 자동화 검증 게이트에 연결하며 실제 레이아웃 검증은 별도다.

HWPX 생성·정규화·미리보기·재검증에 `--check-tables`를 적용해 잘못된 표 구조가 포함된 결과의 저장을 차단할 수 있다. 표 없는 문서는 허용하며 실제 렌더링은 별도다.

## 에이전트 실행 전 계약 및 입력 검증

74개 스킬과 3개 복합 업무의 실제 실행 경로, 지원 스키마와 합성 예제를 확인하는 `kr_skill_contract` 및 실행하지 않고 입력을 점검하는 `kr_validate_input`을 추가했다. [사용 가이드](docs/skill-contracts.md).

```sh
node scripts/ks.mjs contract kr-quotation
node scripts/ks.mjs check-input kr-quotation < skills/kr-quotation/assets/example.json
```

## 복합 업무 계획 엔진

7개 한국형 업무 레시피와 최대 20개 명시적 스킬 단계의 의존성, 입력 준비 상태를 검토한다. `kr_plan_workflow` 또는 `node scripts/ks.mjs plan-workflow < examples/plans/explicit.json`을 사용한다. 자동 실행이나 데이터 연결은 하지 않는다. [업무 계획 가이드](docs/workflow-planner.md).

## 검토 기반 복합 업무 로컬 실행

`review-workflow`에서 전체 입력·의존성·실행 범위와 해시를 검토한 뒤 `run-workflow --expect-sha256`으로 로컬 helper를 순차 실행할 수 있다. 수동/공식 API 단계와 누락 입력은 실행 전 차단하며 실패 시 후속 단계는 건너뛴다. [실행 가이드](docs/reviewed-workflow.md).

스킬 간 데이터 연결은 등록된 원화·일수·수량·날짜 포트를 명시적으로 지정하고 전체 대상 입력을 재검증한다. 예제 `examples/plans/bound-quotation.json`은 견적 합계를 원화 표기로 전달한다. 실행 전 검토 해시와 로컬 CLI 범위를 유지한다. [데이터 연결 가이드](docs/reviewed-workflow.md).

## 웹 업무 플래너 (정적 빌드)

`node scripts/build-site.mjs --out site-dist` 후 `site-dist/workflow.html`에서 스킬 선택, 레시피, 선행 관계, 동일 단위 데이터 연결 및 검증한 계획 JSON 내보내기를 사용할 수 있다. 실제 실행은 기존 로컬 CLI에서만 가능하다. [업무 계획 가이드](docs/workflow-planner.md).

업무 플래너의 연결 지도는 실제 단계와 의존 관계를 시각화하고 데이터 연결을 구분한다. 키보드 노드 선택, 순환 관계 사전 차단, 단계 순서 편집, 팩별 CLI 안내를 지원한다. 지도는 실행 상태가 아닌 구조 미리보기이다.

업무 플래너에 로컬 실행 결과 대시보드와 `verify-workflow-result` CLI를 추가했다. 완료·실패·건너뜀, 단계별 결과 해시, 데이터 연결 출처를 검토하고 선택적으로 신뢰할 수 있는 결과 해시와 대조한다. 실행 인증 및 업무상 검증은 별도다.

공공데이터 어댑터 3종의 공통 전송 제한과 안전한 오류 진단을 통일했다. 공휴일 조회는 최대 12개월 연속 범위의 명시적 dry-run/live 입력을 지원한다. 실제 발급 키 호출은 별도 검증한다.

공휴일 조회 자료를 영업일 계산에 연결하는 `holiday-business-days` CLI를 추가했다. 필요한 조회 월 준비, 제공 자료의 월별 누락·날짜 집계 확인, 중복 제외일 제거, 월별 업무일수, 선택적 스냅샷 해시 대조를 지원한다. [사용 안내](docs/holiday-business-days.md). 예제는 합성 자료이며 실제 달력 확인은 별도다.

법제처 목록의 최대 5페이지 범위 조회와 오프라인 기준일별 날짜 검토를 추가했다. 법령 ID별 버전 묶음, 공포일·시행일 구분, 불완전한 목록 표시 및 선택적 해시 대조를 지원한다. [사용법](docs/law-search-review.md). 실제 현행 법령 판단은 별도다.

국세청 조회 결과에 가명 참조를 연결하고 `review-business-status`로 이전·현재 자료의 상태 기록을 비교한다. 배열 순서 변경, 조회 누락, 추가·제외 참조, 코드 변경을 구분하며 실제 사업자 동일성이나 거래 안전성을 판단하지 않는다. [사용 안내](docs/business-status-review.md).

쇼핑몰 운영 복합 업무에 선택적 전체 상품 판매량 포트폴리오를 추가했다. 공통 고정비를 한 번 차감하고 목표 손익·최대 10개 판매량 대안·누락 입력을 검토한다. 기존 CLI/MCP와 보고서의 `portfolio.csv` 및 근거 연결을 지원한다. [가이드](docs/workflows.md).

판매량 시나리오에 가격·수수료·변동비·반올림 변경 및 정확한 손익 변화 분해를 추가했다. 명시한 기준과 대안 판매량에서 산술 기여도를 계산하며 예측이나 실현 손익은 아니다. [가이드](docs/workflows.md).

판매 목표 역산을 추가했다. 지정한 SKU 판매 구성에서 최소 정수 판매 묶음과 손익분기 조건을 계산하고, 하나의 SKU 가격 격자에서 목표 손익을 만족하는 최소 가격을 탐색한다. CSV 보고서와 근거 연결을 지원하며 실제 수요나 최적 구성을 예측하지 않는다. [가이드](docs/workflows.md).

인사 보고서에 선택적 급여 기간·직원별 지급 및 공제 항목·지급액 대사를 추가했다. 누락 자료와 실제 입력 0원을 구분하고 제공 자료 합계, 증빙 상태, `payroll-summary.csv` 및 `payroll-lines.csv`를 제공한다. [가이드](docs/hr-tax-reports.md). 법정 급여·세율 자동 산정 및 실제 지급은 지원하지 않는다.

인사 보고서에 선택적 일별 근태와 시간 기반 급여 대사를 추가했다. 사용자 지정 규칙과 중복 없는 분 배분, 지급 항목 연결, 금액 불일치 및 증빙 상태를 검토하고 두 CSV를 내보낸다. 실제 법정 근로시간 분류나 지급 의무는 판단하지 않는다. [가이드](docs/hr-tax-reports.md).

세무 보고서에 선택적 부가세 매입·매출 자료 대사를 추가했다. 명시 세율, 증감 자료, 사용자 공제 분류, 기록 세액·장부 차이, 월별 집계와 증빙 검토를 지원하며 두 CSV를 내보낸다. 공제 분류 미확인 시 산술 차액을 보류한다. [가이드](docs/hr-tax-reports.md).

세무 보고서의 입출금 장부 대사를 추가했다. 가명 계좌의 잔액 비교, 명시적 분할 배분, 내부이체 짝, 장부 미배분·초과 배분, 증빙 검토와 4개 CSV를 지원한다. 은행 연결·과세소득 인증은 하지 않는다. [가이드](docs/hr-tax-reports.md).

세무 CSV 가져오기: `tax-csv-templates`, `review-tax-csv`, `import-tax-csv --expect-sha256`로 한글/영문 헤더 5종의 자료를 검토하고 기존 세무 보고서 입력으로 변환한다. [가이드](docs/tax-csv-import.md). 자동 은행 연동이나 원본 양식 추론은 하지 않는다.

정적 웹 업무 플래너의 **세무 CSV 스튜디오**에서 5종 CSV 파일을 직접 읽고 수정·검토하고 보고서 입력 JSON으로 저장할 수 있다. CLI와 같은 검증 소스, 원문 해시, 산술 요약을 사용하며 네트워크 전송·영구 저장은 하지 않는다.
