# 독립 설치 패키지 및 배포 검증

Korean Skills는 저장소 전체를 설치할 필요 없이 개별 스킬 폴더를 복사해서 사용할 수 있다. Python 3.11+ 표준 라이브러리만으로 버전이 지정된 배포용 ZIP을 생성한다. ZIP은 UTF-8 텍스트 소스, 고정 타임스탬프, 정렬된 파일 순서, ZIP_STORED 방식으로 재현 가능하도록 구성한다.

```sh
python scripts/bundle.py build --out dist
python scripts/bundle.py verify --out dist
```

출력에는 전체 카탈로그, 팩 메타데이터 및 스킬이 들어 있는 버전 ZIP, 각 스킬의 독립 ZIP, manifest.json, SHA256SUMS.txt가 포함된다. 개별 ZIP을 풀면 SKILL.md가 있는 스킬 폴더와 실행 도구·참고자료·라이선스가 함께 나온다. 기존 출력 폴더는 덮어쓰지 않는다. 검증은 ZIP 목록, 안전 경로, CRC, SHA-256, 카탈로그 커버리지 및 전체/개별 패키지 일치를 확인한다.

## 설치

1. 신뢰할 수 있는 UULAB 저장소의 CI 아티팩트 또는 직접 빌드한 ZIP을 확보한다.
2. 전체 출력 디렉터리에서 verify를 수행한다. SHA-256은 파일 일치 검증이며 게시자 서명이나 출처 인증은 아니다.
3. 필요한 스킬만 압축을 풀고 SKILL.md 및 스크립트를 검토한다.
4. 사용하는 에이전트의 공식 설치 안내에 따라 해당 폴더를 복사한다. 덮어쓰거나 전역 설치하기 전에 승인한다.

CI의 bundle 작업은 Node 및 HWPX 테스트 성공을 전제로 생성 및 검증을 수행한다. 테스트는 압축을 푼 각 Node 실행 도구의 합성 입력/기대 출력과 별도 어댑터의 로컬 명령을 점검한다. 라이브 API, 한컴 렌더링, Claude Code/Codex/Cursor 실제 동작은 별도 검증이 필요하다. CI 아티팩트는 정식 GitHub Release가 아니며 보존 기간 후 만료될 수 있다.

현재 체크아웃에서 스킬을 직접 복사하는 경우 [오프라인 설치 가이드](install.md)의 plan/apply/verify를 사용한다.

## v0.5 전체 ZIP 실행

전체 ZIP에는 고정 목록의 CLI 및 MCP 실행 파일과 복합 업무 예제가 포함된다. 압축 해제 위치에서 `node scripts/ks.mjs list`를 실행하거나, [MCP 연결 안내](mcp.md)에 따라 `node scripts/mcp.mjs`를 stdio 서버로 등록한다. 개별 스킬 ZIP은 여전히 독립 설치용이다. CI는 압축을 푼 전체 ZIP의 CLI와 MCP 요청도 테스트한다. 설치·빌드·전체 테스트 소스가 필요한 경우 Git 저장소를 복제한다.

## v0.6 정적 웹 도구

전체 ZIP의 `apps/website/`에 카탈로그와 오프라인 계산기 파일이 포함된다. 압축을 푼 뒤 `apps/website/index.html`을 연다. CI의 browser 작업이 실제 Chrome 상호작용 테스트를 통과하면 별도 `korean-skills-website` 아티팩트를 업로드한다. 정적 호스팅에 파일 그대로 배포할 수 있으나 운영 호스트·도메인·배포는 별도다. [웹 도구 안내](web-tools.md)

## v0.7 GitHub Release 초안

[릴리스 준비 가이드](release.md)의 수동 워크플로를 사용한다. 해당 main 커밋의 성공한 CI에서 내려받은 아티팩트와 동일 커밋의 재빌드 결과를 비교한 뒤에만 프리릴리스 초안을 생성한다. 실제 공개는 메인테이너 검토 후 별도로 진행한다.

## v0.8 보고서 실행 환경

전체 ZIP에는 세 가지 보고서 합성 예제와 로컬 실행 코드가 포함된다. 압축을 풀고 `node scripts/ks.mjs report seller-review --out ../seller-report < examples/reports/seller-review.json`을 실행한다. 기존 파일을 덮어쓰지 않으며 출력 폴더는 압축을 푼 런타임 밖에 지정한다. [보고서 가이드](reports.md).

## v0.10 평가 키트

전체 ZIP에도 평가 CLI, 296개 사례 및 합성 fixture를 포함한다. 별도 CI 아티팩트 `korean-skills-evaluation-kit`에는 미실행 평가 템플릿, 사례 목록, 검토 기준과 사용법이 포함된다. 실제 AI 모델 평가 결과와 구분한다. [평가 가이드](evaluation.md).

## v0.13 통합 보고서

전체 ZIP에 인사·세무 보고서 실행 코드, 두 가지 합성 예제 및 문서가 포함된다. 압축 해제 후 다섯 보고서 생성·파일 검증을 시험한다. 원본 입력 대조는 같은 런타임 버전에서 `verify-report-input` 명령을 사용한다.

## v0.14 압축 해제 후 오프라인 설치

전체 ZIP에 설치 및 버전 이전 도구가 포함된다. 압축을 해제하고 `python scripts/install.py plan --dest /path/to/skills --pack app-launch`로 준비한 뒤 명시적 apply/verify를 사용한다. [설치](install.md) · [버전 이전](migration.md). 전체 ZIP 추출 후 실제 installer 프로세스를 검증하는 회귀 테스트를 포함한다.

## v0.15 ZIP 하나만 검사하고 추출하기

`python scripts/bundle.py inspect --archive <zip> --sha256 <expected-sha256>` 및 `extract --archive <zip> --sha256 <expected-sha256> --dest <new-folder>`를 지원한다. 신뢰된 해당 릴리스 검증기와 외부에서 확인한 해시를 사용한다. 검증 전 파일을 쓰지 않고 허용 구조만 새 폴더에 추출한다. [검사 및 추출 가이드](unpacking.md).

## v0.16 실행 경계

독립 ZIP의 실행 진입점은 공통 생성 규격을 포함해 별도의 루트 모듈 없이 동작한다. 전체 ZIP에는 상위 CLI/MCP의 공통 JSON 경계 모듈과 [실행 보안 규격](runtime-safety.md)을 포함한다. 신뢰된 코드를 검토한 뒤 실행한다.

## v0.17 릴리스 후보

[릴리스 검증 가이드](release.md)의 출처 증명과 원본 빌드 대조를 적용한다. 자동화는 명시적으로 요청된 버전의 프리릴리스 초안까지만 준비하며 실제 공개는 별도 검토 대상이다. 서명과 첨부 파일 다운로드 검증 성공은 실제 CI 결과로 확인한다.

## v0.18 로컬 클라이언트 연결

전체 ZIP에 클라이언트 설정 예시 생성 및 프로세스 검사 도구를 포함한다. [연결 가이드](client-setup.md). 이전 v0.17.0의 실제 서명된 릴리스 초안 생성과 12개 CI 작업 전체 성공은 https://github.com/uulab-official/korean-skills/actions/runs/47522528856 에서 확인할 수 있다. 초안 공개와 실제 앱 검증은 별도다.
