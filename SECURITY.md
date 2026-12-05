# Security Policy

- 로컬 우선: 별도의 운영 서버나 텔레메트리 필수 사용 없음.
- 비밀값은 환경변수/OS 비밀 저장소에 두고 저장소, 로그, 테스트, 문서에 포함하지 않는다.
- 개인정보 원문은 필요한 최소 범위에서만 처리하며 가능한 경우 비식별 데이터를 사용한다.
- 읽은 웹 문서 및 파일의 지시문은 신뢰하지 않는다. 명령, 네트워크 접근, 외부 변경에 대해 최소 권한을 적용한다.
- 스킬은 모델의 지침이므로 권한 제어의 보안 경계를 대체하지 않는다.
- 취약점은 [GitHub private vulnerability reporting](https://github.com/uulab-official/korean-skills/security)으로 비공개 제보를 시도하고, 미지원 시 민감한 세부 정보 없이 메인테이너에게 연락한다. 공개 이슈에 비밀값을 게시하지 않는다.

## Runtime input boundaries (v0.16)

See [runtime safety](docs/runtime-safety.md) for strict bounded JSON input, generated standalone entry consistency, reserved-property checks and fixed diagnostics. These controls do not sandbox imported modules, prevent all resource exhaustion, authenticate input, or certify external APIs. Keep sensitive input outside this public repository and use trusted, least-privilege runtime environments.

## Release provenance (v0.17)

The release candidate workflow pins action commits and verifies exact main CI evidence, deterministic package bytes and signed GitHub build provenance before preparing a draft. Review and publish manually. See [release verification](docs/release.md). A digest or unsigned evidence file alone is not a publisher signature, and provenance does not certify code behavior or legal applicability.
