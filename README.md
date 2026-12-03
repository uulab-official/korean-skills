# Korean Skills 🇰🇷

**한국을 위한 AI Agent Skills — UULAB Open Source**

[![Skill validation](https://github.com/uulab-official/korean-skills/actions/workflows/ci.yml/badge.svg)](https://github.com/uulab-official/korean-skills/actions/workflows/ci.yml) [![License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)

한국의 개발·사업·법률·행정·세무·노무·셀러·생활·문서 업무를 위한 오픈소스 스킬 모음.

**70개 스킬 · 25개 독립 실행 도구 · 7개 분야 · v0.2.0 Preview**

[English](README.en.md) · [전체 카탈로그](docs/catalog.md) · [로컬 도구](docs/local-tools.md) · [CLI 사용법](docs/cli.md)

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

Local-first, 공식 근거 우선, 최소 권한, 민감정보 최소화. 프리뷰는 법률·세무·노무 자문이나 규정 준수 인증을 제공하지 않습니다. 법령·요율·외부 API는 적용 시점의 공식 원문을 확인해야 합니다. 외부 API 연동과 에이전트별 설치·트리거 동작은 별도 검증이 필요합니다. 평가 시나리오는 모델 평가 실행 결과가 아닙니다.

Maintained by [UULAB](https://github.com/uulab-official).
