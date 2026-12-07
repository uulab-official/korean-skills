# 공식 API 및 문서 어댑터

## 국세청 사업자 상태 조회 (preview)

공공데이터포털 [국세청 사업자등록정보 진위확인 및 상태조회](https://www.data.go.kr/data/15081808/openapi.do)의 공식 상태조회 엔드포인트를 사용한다. 서비스 키는 사용자 자신의 승인된 키를 환경변수 NTS_SERVICE_KEY에 설정한다. URL 인코딩 전 키를 사용한다. 계정·신청·사용량 제한은 공식 원문을 확인한다.

```sh
cd skills/kr-business-status
node scripts/status.mjs --dry-run < assets/example.json
# 승인된 번호를 공식 서비스에 전송할 때만:
node scripts/status.mjs --live < input.json
```

기본적으로 명시적 모드 선택을 요구한다. --dry-run은 외부 통신 없이 입력 형식과 건수를 확인한다. --live는 API에 사업자번호를 전송하는 작업이므로 실행 전에 사용자의 승인을 받아야 한다. 키·번호는 결과에 출력하지 않는다. 응답의 상태 코드를 제공하며 실제 진위확인이나 거래 적합성 판단은 하지 않는다. 실서비스 인증키를 통한 호출 검증은 미완료이며 테스트는 mock 기반이다.

## HWPX

[템플릿 가이드](../skills/kr-hwpx-document/references/template-guide.md). Python 표준 라이브러리로 승인된 템플릿의 ZIP/XML 기본 구조를 확인하고 새 HWPX 복사본에서 단일 런 안의 문장 내·복수·반복 토큰을 교체한다. 미지원 분할 토큰을 검사 결과에 표시하고 중복 JSON 필드를 거부한다. 독립 실행 Node 도구 34개와 별도로 제공되는 Python 도구이다. `batch-preview`와 `batch`로 동일 양식 최대 20건의 미리보기 및 SHA-256 목록을 포함한 ZIP 일괄 생성도 지원한다. 한컴 렌더링과 전체 스키마 검증은 별도 수행한다.

## 법제처 법령 검색과 한국천문연구원 공휴일 조회 (v0.7)

법제처 [공포일 기준 현행법령 목록 API](https://open.law.go.kr/LSO/openApi/guideResult.do)는 법령명·법령 버전·공포일·시행일·소관부처 등을 조회한다. `LAW_API_OC`는 승인된 인증값이다. 공포된 개정 법령의 시행일이 아직 도래하지 않았을 수 있어 실제 적용 조문과 경과조치는 공식 원문에서 확인해야 한다.

한국천문연구원 [특일 정보 API](https://www.data.go.kr/data/15012690/openapi.do)는 요청 연월의 공휴일 자료를 조회한다. `KASI_SERVICE_KEY`는 승인된 디코딩 API 키다. JSON 응답을 요청하며 XML이나 오류 응답은 성공으로 처리하지 않는다. 같은 날 여러 명칭은 보존하고 날짜 목록은 중복 제거한다. 요청 월과 응답 건수 검증은 해당 기관 데이터의 최신성·완전성을 보장하지 않는다.

```sh
node scripts/ks.mjs connectors
node scripts/ks.mjs lookup kr-law-search --dry-run < skills/kr-law-search/assets/example.json
node scripts/ks.mjs lookup kr-public-holidays --dry-run < skills/kr-public-holidays/assets/example.json
# 조회 목적, 전송값과 승인된 인증키 확인 후에만 --live 사용
```

외부 조회는 명시적인 live 모드에서만 실행된다. 공식 HTTPS 호스트 고정, 10초 타임아웃, 리다이렉트 거부, 응답 크기 제한, 응답 구조/페이지 검사, 인증키 비노출을 적용했다. 두 API는 공식 자료 및 mock 응답 기반이며 발급 키를 이용한 실제 호출은 미검증이다. 기본 로컬 MCP는 외부 API 호출을 노출하지 않는다.

## v0.16 어댑터 입력 안정성

세 공식 조회 어댑터의 CLI 입력을 최대 20,000 UTF-8 바이트 및 공통 JSON 트리 검증으로 제한한다. 원문 오류를 stderr로 전달하지 않는다. NTS 응답도 엄격한 UTF-8을 요구한다. 실제 발급 키의 실호출 검증은 별도다. [실행 경계](runtime-safety.md).

HWPX 일괄 출력은 `batch-verify`에서 내부 무결성, 선택적 신뢰된 ZIP SHA-256, 선택적 원본 템플릿·레코드 재생성 비교를 읽기 전용으로 수행할 수 있다. 내부 해시 일치만으로 진본임을 인증하지 않는다.

단일 HWPX 문서는 `fill-preview`로 파일 작성 전 실제 생성 결과의 크기·해시·치환 개수를 확인하고 `fill-verify`로 읽기 전용 기본 검사, 선택적 신뢰된 SHA-256 및 원본 템플릿·필드 재생성 바이트 대조를 수행할 수 있다. 실제 렌더링과 진본 인증은 하지 않는다.

HWPX 일괄 처리에 `batch-template` 헤더 전용 CSV 생성과 `--records-csv` 입력을 추가했다. Excel CSV UTF-8 자료를 기존 JSON과 동일한 검증·일괄 생성·원본 재대조 경로로 처리한다. 기존 출력은 덮어쓰지 않으며 XLSX와 CP949 직접 입력은 지원하지 않는다.

`batch-plan`은 최종 ZIP의 해시와 manifest를 파일 생성 없이 확인한다. 단일/일괄 생성에 `--expect-sha256`을 지정하면 검토한 출력과 실제 생성 바이트가 일치할 때만 새 파일을 쓴다. 기존 동작 및 ZIP manifest는 유지하며 실제 승인·서명·렌더링을 인증하지 않는다.

HWPX `field-map`은 치환 가능한 필드의 문단·런·표·셀 위치와 숫자 서식 참조를 읽기 전용으로 표시한다. 중첩 표 및 반복 필드의 위치를 구분하고 최대 1,000개 위치까지 반환한다. 일반 문서 원문은 출력하지 않으며 표 편집·실제 렌더링 인증을 수행하지 않는다.

HWPX `normalize-preview`와 `normalize-template`으로 동일 속성의 연속 단순 텍스트 런에 나뉜 토큰만 별도 복사본에서 정규화한다. 검토한 출력 해시가 일치해야 저장하며 혼합 콘텐츠와 다른 서식의 치환은 계속 거부한다. 실제 한컴 렌더링은 별도다.

HWPX `table-check`는 직접 행·셀의 선언 주소와 병합 범위를 검토해 겹침·누락·범위 초과를 보고한다. 중첩 표는 독립 검사하고 작업량과 상세 출력은 제한한다. `--strict`는 자동화용 실패 종료 코드를 제공하며 문서를 수정하거나 렌더링을 인증하지 않는다.

HWPX 단일·일괄 미리보기, 생성, 정규화와 재검증에 `--check-tables`를 지정해 실제 문서의 표 격자 검토를 강제할 수 있다. 오류 또는 검토 한도 초과 시 새 출력을 차단한다. 표 없는 문서는 허용하며 기존 ZIP manifest와 기본 명령은 유지한다.
