# 로컬 오프라인 설치 가이드

Python 3.11+ 표준 라이브러리로 신뢰할 수 있는 현재 저장소의 스킬을 사용자가 지정한 폴더에 복사한다. 외부 다운로드, 모델 실행, 스크립트 실행, 자동 전역 설치를 수행하지 않는다. 먼저 사용 중인 에이전트의 공식 설치 경로를 확인하고, 전용 스킬 폴더를 지정한다.

```sh
# 1. 미리보기: 파일을 만들지 않음
python scripts/install.py plan --dest /path/to/skills --pack app-launch

# 2. 내용과 설치 위치 확인 후 실행
python scripts/install.py apply --dest /path/to/skills --pack app-launch

# 3. 설치 후 현재 체크아웃의 파일과 비교
python scripts/install.py verify --dest /path/to/skills --pack app-launch
```

개별 스킬과 여러 팩을 함께 선택할 수 있다.

```sh
python scripts/install.py plan --dest /path/to/skills --skill kr-korean-csv --pack seller-operations
```

팩 목록은 [packs.json](../packs.json) 또는 `node scripts/ks.mjs packs`에서 확인한다. 중복 선택은 한 번만 설치한다. 현재 파일과 동일한 폴더는 건너뛰며, 기존 수정 사항 또는 추가 파일이 있으면 충돌로 표시하고 전체 설치를 중단한다. 대소문자 충돌과 심볼릭 링크를 거부하며 출력에 SHA-256 파일 목록을 포함한다. 검증은 현재 체크아웃 기준 일치 여부이지 디지털 서명 또는 배포자 인증은 아니다.

이미 설치된 스킬을 자동 업데이트/삭제하지 않는다. 새로운 버전을 사용하려면 기존 파일을 별도로 백업하고 사용자가 승인한 신규 폴더를 지정한다. 목적지가 없다면 부모 폴더를 먼저 만들고 마지막 폴더만 생성하도록 지정한다. 동시에 다른 프로세스가 수정하지 않는 신뢰된 로컬 디렉터리에서만 실행한다. 설치 도구의 복사 검증은 Codex·Claude Code·Cursor의 실제 스킬 인식 및 동작 확인을 대체하지 않는다.

## v0.14 전체 선택 및 버전 이전

전체 ZIP을 압축 해제한 폴더에서도 동일한 설치 도구를 실행할 수 있다. `python scripts/install.py plan --dest /path/to/skills --all`은 전체 스킬을 선택한다. `apply` 및 `verify`도 같은 옵션을 지원한다. 기존 설치를 교체할 때는 [비파괴 버전 이전 가이드](migration.md)의 plan/stage를 사용한다. 기존 폴더와 사용자 수정 파일을 그대로 남기고 선택한 신규 스킬만 별도 폴더에 복사한다.

## v0.15 검증 후 설치

개별/전체 ZIP 하나를 받을 때는 신뢰된 SHA-256을 확인하고 [ZIP 검사·추출 가이드](unpacking.md)의 명시적 검사 및 새 폴더 추출 명령을 사용한다. 전체 ZIP에서 설치 도구를 실행하기 전에 코드 내용을 검토한다.

## v0.18 MCP 연결 준비

전체 ZIP 또는 소스 폴더에서 `node scripts/ks.mjs setup profiles`와 `setup plan --client codex --pack app-launch`를 실행할 수 있다. [클라이언트 설정 가이드](client-setup.md). 기존 설정은 사용자 검토 후 직접 병합한다.
