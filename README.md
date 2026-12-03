# Korean Skills 🇰🇷

한국의 개발, 사업, 법률·행정, 세무·노무, 쇼핑몰, 생활, 문서 업무를 위한 오픈소스 Agent Skills 프로젝트.

This is an open-source collection of Korea-specific workflows for AI agents. See the [English guide](README.en.md).

> Local-first · 공식 출처 우선 · 검토 가능한 결과 · 사용자 승인 없는 외부 변경 금지

초기 개발 버전입니다. 64종 업무 스킬 중 13종은 외부 API 없이 실행 가능한 로컬 도구를 포함합니다. 한국 법령·요율·서비스 API는 계속 변경되므로 작업 시점의 공식 자료를 확인해야 합니다. 법률·세무·노무 관련 결과는 참고용 초안이며 전문가 검토를 대체하지 않습니다.

## 설치

Agent Skills 호환 클라이언트에서 원하는 스킬만 설치할 수 있습니다.

```sh
npx skills add uulab-official/korean-skills --skill kr-service-launch
```

설치 전 스킬 내용을 검토하세요. 또는 원하는 `skills/<name>` 디렉터리 전체를 사용하는 에이전트의 스킬 경로로 복사하세요. 클라이언트별 설치 경로는 해당 공식 문서를 따릅니다.

## 문서

- [스킬 카탈로그](docs/catalog.md)
- [로컬 도구 목록](docs/local-tools.md)
- [실행 및 검증 가이드](docs/usage.md)
- [공식 출처 관리 원칙](docs/sources.md)
- [개발 로드맵](ROADMAP.md)
- [기여 가이드](CONTRIBUTING.md)
- [보안](SECURITY.md)
- [라이선스](LICENSE)

## 원칙

독립 설치 가능한 스킬, 모델/서버 종속 최소화, 민감정보 최소 수집, 계산 로직의 재현 가능성, 근거 확인 실패 시 명시적인 보류. 공개 저장소에 실사용자 개인정보·인증정보·계약 원문을 올리지 마세요.

Maintained by [UULAB](https://github.com/uulab-official).
