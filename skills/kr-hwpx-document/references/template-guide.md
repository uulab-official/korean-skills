# HWPX 템플릿 채우기 (preview)

한컴이 공개한 [HWPX 구조 설명](https://tech.hancom.com/hwpxformat/) 및 [HWP/OWPML 형식 공개](https://www.hancom.co.kr/support/downloadCenter/hwpOwpml)를 참고한다. HWPX는 ZIP/XML 패키지이다. 이 구현은 범용 HWPX 편집기나 KS X 6101 전체 스키마 검증기가 아니다.

## 준비

1. 사용 권한이 있는 빈 HWPX 서식을 복제한다. 민감한 실제 내용, 서명, 스크립트, 매크로, 캐시 이미지가 없는 템플릿을 사용한다.
2. 한글에서 바꿀 텍스트를 `{{TITLE}}`, `{{RECIPIENT}}`처럼 한 개의 단순 텍스트 런 안에 작성한다. `수신: {{RECIPIENT}} / 제목: {{TITLE}}`처럼 앞뒤 일반 문장, 여러 토큰, 같은 토큰의 반복을 허용한다. 토큰 내부의 스타일을 섞거나 여러 런으로 나누지 않는다.
3. 캐시 이미지가 있으면 승인된 빈 템플릿의 복사본에서 처리하고 구조/매니페스트를 점검한다. 이 도구는 캐시 이미지가 있는 파일을 안전하게 거부한다.
4. Python 3.11+에서 다음 명령을 실행한다.

```sh
python scripts/hwpx.py inspect template.hwpx
python scripts/hwpx.py fill template.hwpx --fields assets/fields.example.json --out result.hwpx
```

Windows에서는 필요하면 `py -3`을 사용한다. 출력 파일은 새 파일만 생성하며 원본을 덮어쓰지 않는다. ZIP 경로 순회, 암호화/중복 엔트리, DTD/엔티티 선언, 비정상 크기, 미충족 플레이스홀더를 거부한다. 지원 범위는 UTF-8 XML 및 단일 텍스트 런 교체에 한정된다. 실제 문단 길이 변경, 표·이미지·머리글·수식, 글꼴, 레이아웃, 서명, 미리보기 갱신은 한글에서 열어 확인해야 한다. 내장 테스트는 합성 ZIP 구조 테스트이며 한컴 실렌더링 테스트가 아니다.

## 검사 및 재현성

검사 결과는 `placeholderCounts`와 `unsupportedPlaceholderCounts`를 구분한다. 같은 문단에서 여러 런으로 분리된 토큰, 혼합 콘텐츠나 문단 밖 토큰은 안전하게 편집하지 않는다. 문단 경계를 넘어 분리된 텍스트는 토큰으로 간주하지 않는다. 모든 토큰이 공급된 필드와 일치해야 하며 JSON 중복 키는 거부한다. 한 텍스트 런의 기존 속성·서식 참조와 일반 문구를 보존하고, 교체한 문단의 `linesegarray`만 제거한다. ZIP의 엔트리 시간과 기본 모드를 고정해 동일한 Python/zlib 런타임에서 바이트 재현성을 높인다. 한컴 실제 렌더링, 전체 스키마, 모든 템플릿 종류 호환성은 보장하지 않는다.

## 일괄 문서 자동화

같은 승인된 빈 템플릿에 최대 20개 가명 레코드를 채운다. 각 레코드는 `ref`와 `fields`만 포함하며, 참조는 영문·숫자로 시작하는 1–40자의 영문·숫자·하이픈·밑줄이다. 대소문자만 다른 참조도 중복으로 거부한다. 예제는 템플릿 토큰에 맞춰 조정한다.

```sh
python scripts/hwpx.py batch-preview template.hwpx --records assets/batch.example.json
python scripts/hwpx.py batch template.hwpx --records assets/batch.example.json --out documents.zip
```

미리보기는 실제 문서를 메모리에서 생성·검사하지만 파일을 쓰지 않는다. 일괄 출력은 모든 문서가 성공한 뒤 새 ZIP 하나를 생성한다. ZIP에는 `doc-REF.hwpx` 파일들과 크기·SHA-256·교체 개수·템플릿 해시가 있는 `manifest.json`이 포함된다. 필드 원문은 manifest에 기록하지 않지만 HWPX 본문에는 포함되므로 공유 전에 검토한다. 기존 출력 및 템플릿을 덮어쓰지 않는다. 입력 JSON 512 KiB, 템플릿 누적 작업량 128 MiB, 생성 문서 합계 32 MiB 제한을 적용한다. 큰 치환은 XML 생성 전에 보수적으로 차단한다. 신뢰하는 로컬 디렉터리에서만 실행한다. 해시는 무결성 비교용이며 서명·출처 인증이 아니다. 동일 Python/zlib 환경에서 재현 가능하며 실제 한컴 렌더링·표 레이아웃 및 문서 효력은 별도 검증한다.

## 일괄 출력 재검증

```sh
python scripts/hwpx.py batch-verify documents.zip
python scripts/hwpx.py batch-verify documents.zip --template template.hwpx --records assets/batch.example.json
# 신뢰된 별도 경로에서 전달받은 64자리 소문자 SHA-256이 있을 때 --sha256 옵션 사용
```

검증은 파일 추출·수정 없이 ZIP 멤버 목록, 크기, 문서별 SHA-256, HWPX 기본 구조 및 미치환 토큰을 확인한다. `manifestIntegrityVerified`는 내부 목록과 문서가 일치했다는 의미이며, 공격자가 문서와 manifest를 함께 바꾸면 이 확인만으로는 진본 여부를 판단할 수 없다. 별도 신뢰 경로의 ZIP SHA-256을 제공하면 전체 파일의 일치를 검사하고, 원본 템플릿과 레코드 JSON을 함께 제공하면 동일 런타임에서 재생성한 개별 HWPX 바이트 및 manifest를 비교한다. 외부 ZIP 메타데이터는 재생성 비교 대상이 아니다. `inputRebuildMatched`가 false이면 원본 대조를 수행하지 않은 상태이다. 어떤 모드도 서명·진본·한컴 렌더링·법적 효력을 인증하지 않는다. 템플릿과 입력 레코드는 로컬에서 안전하게 관리한다.


## 단일 문서 생성 미리보기 및 검증

```sh
python scripts/hwpx.py fill-preview template.hwpx --fields assets/fields.example.json
python scripts/hwpx.py fill template.hwpx --fields assets/fields.example.json --out result.hwpx
python scripts/hwpx.py fill-verify result.hwpx --template template.hwpx --fields assets/fields.example.json
# 별도 신뢰 경로로 받은 SHA-256이 있으면 fill-verify에 --sha256 값 추가
```

`fill-preview`는 실제 치환과 구조 검사를 메모리에서 수행하고 파일을 생성하지 않는다. 생성 예정 문서의 SHA-256, 크기, 템플릿 해시, 교체 개수와 미검증 상태를 반환한다. 필드 원문은 결과 JSON에 포함하지 않는다. `fill-verify`는 파일 수정 없이 기본 ZIP/XML 구조와 섹션·미리보기 텍스트의 남은 지원 형식 토큰을 검사한다. `--sha256`으로 별도 신뢰된 해시와 비교할 수 있고, `--template`과 `--fields`를 함께 지정하면 동일 Python/zlib 환경에서 재생성한 전체 문서 바이트를 대조한다. 원본 대조를 생략하면 `inputRebuildMatched`는 false이다. 해시 일치는 진본·서명·법적 효력 인증이 아니며 실제 한컴 렌더링 및 전체 OWPML 스키마 검증은 별도다. 입력 필드에 민감한 실데이터 대신 가명 값을 사용하고 생성 파일을 공유하기 전에 검토한다.


## 엑셀 CSV 기반 문서 일괄 생성

```sh
python scripts/hwpx.py batch-template template.hwpx --out records.csv
# Excel에서 records.csv의 헤더를 유지하고 최대 20개 가명 레코드를 입력한 뒤 CSV UTF-8로 저장
python scripts/hwpx.py batch-preview template.hwpx --records-csv records.csv
python scripts/hwpx.py batch template.hwpx --records-csv records.csv --out documents.zip
python scripts/hwpx.py batch-verify documents.zip --template template.hwpx --records-csv records.csv
```

`batch-template`은 승인된 빈 템플릿에서 지원되는 필드 이름만 추출하여 `ref`와 정렬된 영문 필드 이름으로 UTF-8 BOM/CRLF 헤더 한 줄을 생성한다. 문서 본문과 레코드 값은 내보내지 않는다. 기존 파일을 덮어쓰지 않는다. CSV는 UTF-8(BOM 선택), 쉼표 구분, 첫 열 `ref`, 최대 100개 필드·20개 레코드·512 KiB이며 모든 데이터 행의 열 개수가 헤더와 일치해야 한다. 첫 열의 가명 참조는 기존 일괄 처리 규칙을 따른다. 필드 값은 숫자·날짜·수식으로 해석하지 않고 원문 문자열로 사용하며 빈 값도 빈 문자열로 보존한다. Excel 자체의 날짜·숫자 자동 변환을 피하려면 해당 열을 텍스트로 지정한다. 줄바꿈·제어 문자·미지원 치환 토큰·잘못된 인코딩은 거부한다. `--records` JSON과 `--records-csv` 중 하나만 사용한다. 동일 데이터는 동일한 생성·검증 엔진을 사용한다. XLSX/CP949 직접 입력, 수식 실행, 자동 업로드 및 한컴 실렌더링은 지원하지 않는다.


## 검토한 생성 결과만 파일로 저장하기

```sh
python scripts/hwpx.py fill-preview template.hwpx --fields fields.json
python scripts/hwpx.py fill template.hwpx --fields fields.json --out result.hwpx --expect-sha256 REVIEWED_DOCUMENT_SHA256

python scripts/hwpx.py batch-plan template.hwpx --records-csv records.csv
python scripts/hwpx.py batch template.hwpx --records-csv records.csv --out documents.zip --expect-sha256 REVIEWED_ARCHIVE_SHA256
```

예제의 `REVIEWED_DOCUMENT_SHA256`은 검토한 `fill-preview` 결과의 `documentSha256`, `REVIEWED_ARCHIVE_SHA256`은 검토한 `batch-plan` 결과의 `archiveSha256`(각각 소문자 64자리)을 직접 대입한다. `batch-plan`은 최종 ZIP 전체를 메모리에서 재현하고 해시·크기·기존 manifest를 반환하지만 파일은 작성하지 않는다. JSON과 CSV 입력을 모두 지원한다. `--expect-sha256`을 지정한 생성은 실제 출력 바이트의 해시를 파일 쓰기 전에 비교한다. 내용이나 일괄 처리 순서, 템플릿 등이 바뀌어 생성 결과가 달라지면 실패하며 새 출력 파일을 생성하지 않는다. 기존 파일도 덮어쓰지 않는다. 성공한 명령은 `expectedOutputSha256Matched: true`를 결과 JSON에 반환한다. 이 옵션을 생략한 기존 명령의 동작과 배치 ZIP 내부 manifest 형식은 유지된다.

동일 Python/zlib 환경에서 비교해야 한다. 해시는 검토한 바이트를 고정하는 수단이지 사람의 승인 여부, 문서 내용의 정확성, 서명 또는 실제 한컴 렌더링을 인증하지 않는다. 미리보기 JSON에는 가명 참조와 해시가 포함되므로 로컬에서 안전하게 보관한다. 변경된 입력은 새 계획을 생성해 다시 검토한다.


## 표 셀과 서식의 치환 위치 확인

```sh
python scripts/hwpx.py field-map template.hwpx
```

`field-map`은 파일을 수정하지 않고 각 지원 필드가 있는 섹션, 문단, 런과 가장 가까운 표·셀을 확인한다. 같은 텍스트 노드에서 반복되는 필드는 하나의 위치에 개수로 기록한다. 문단·런·표·셀 순번은 섹션 내 XML 탐색 순서(1부터 시작하며 셀은 해당 표 기준), 셀 주소는 XML의 0부터 시작하는 행·열 선언값이다. 셀 병합 범위와 문자·문단·스타일 참조는 유효한 제한 범위의 숫자만 표시하며 누락 또는 잘못된 속성은 null이다. 중첩 표는 별도 표 순번과 셀 카운터를 사용한다.

전체 필드 개수와 미지원 필드 개수는 유지하지만 위치 목록은 문서당 최대 1,000개로 제한한다. `locationsTruncated`가 true이면 `locationCount`와 `returnedLocationCount`를 확인한다. 일반 문서 텍스트와 임의 속성 문자열은 출력하지 않는다. 필드 이름·위치·해시는 로컬에서 검토한다. 기존 단일 런 치환은 표 안의 문단에서도 사용할 수 있으며 셀 구조와 기존 서식 참조를 유지하는 합성 회귀 테스트가 있다. 표 추가·삭제·병합 변경, 분할 런 치환, 표 격자·스타일 유효성 및 실제 한컴 렌더링 검증은 지원하지 않는다.


## 동일 서식 분할 필드 정규화

```sh
python scripts/hwpx.py normalize-preview template.hwpx
python scripts/hwpx.py normalize-template template.hwpx --out normalized.hwpx --expect-sha256 REVIEWED_NORMALIZED_SHA256
python scripts/hwpx.py field-map normalized.hwpx
```

한글 편집 과정에서 하나의 치환 토큰이 여러 런으로 나뉜 경우, 기존 `fill`은 계속 거부한다. 명시적인 정규화 단계는 같은 문단의 연속된 단순 텍스트 런 중 숫자 문자 서식 참조가 명시되고 런·텍스트 속성이 정확히 같은 경우만 지원한다. 토큰 내부 런 경계를 이동해 토큰 전체를 첫 런에 배치하며 일반 문장, 런 구조와 속성, 문단 서식 및 표 구조를 유지한다. 변경된 문단의 레이아웃 캐시만 제거한다. 서로 다른 서식, 혼합 콘텐츠, 제어 요소, 다른 문단/셀을 가로지르는 치환은 지원하지 않는다. 미지원 토큰이 하나라도 남거나 필드 전체 개수가 달라지면 결과를 거부한다.

`normalize-preview`는 쓰기 없이 정규화한 HWPX의 해시와 필드 개수를 제공한다. 검토한 `normalizedSha256` 값을 `REVIEWED_NORMALIZED_SHA256` 자리에 대입해야 새 파일을 저장할 수 있다. 해시가 다르거나 기존 출력이 있으면 쓰지 않는다. 원본은 보존하고 새 템플릿에 기존 단일·일괄 생성 명령을 적용한다. 정규화할 필드가 없는 템플릿은 실패한다. 결과의 구조 검사는 한컴의 실제 레이아웃·렌더링, 전체 OWPML 스키마 및 문서 효력 확인을 대체하지 않는다.


## 표의 선언된 격자 검토

```sh
python scripts/hwpx.py table-check template.hwpx
python scripts/hwpx.py table-check template.hwpx --strict
```

`table-check`는 각 섹션의 표를 읽기 전용으로 검토한다. 직접 행·셀과 선언된 행/열 크기, 셀 주소 및 병합 범위를 대조하고 격자 밖 셀, 주소/범위 누락·오류, 행 주소 불일치, 중첩된 셀 범위, 비어 있는 격자 칸을 표시한다. 중첩 표는 독립적으로 계산한다. 잘못된 선언 때문에 완전한 격자 검토를 할 수 없는 경우 `coverageChecked`는 false이고 `uncoveredSlots`는 null이다. 작업량 제한으로 격자를 검사하지 못하면 `grid-review-work-limit`를 기록한다.

표당 최대 100,000 격자 칸, 200,000 격자·범위 방문 작업 및 문서당 1,000,000 작업 한도를 적용한다. 표 요약과 상세 이슈는 각각 최대 1,000개이며 전체 건수와 잘림 상태를 별도로 반환한다. 본문, 치환값 또는 임의 속성 문자열을 출력하지 않는다. 기본 모드는 보고서를 출력하고, `--strict`는 표가 하나 이상 있고 모든 선언 격자 검사가 통과한 경우에만 종료 코드 0을 반환한다. 검토할 표가 없거나 이슈가 있으면 종료 코드 1을 반환하되 JSON 보고서는 유지한다. 잘못된 패키지 자체는 기존 오류 경계를 따른다.

이 검사는 직접 `hp:tr`/`hp:tc`와 주소·병합 선언을 대상으로 한 제한적 검토이며 완전한 OWPML 스키마, 화면상 셀 크기·페이지 넘침, 서식 및 실제 한컴 렌더링을 인증하지 않는다. 문서나 표를 자동 수정하지 않으며 기존 생성 명령의 동작은 변경하지 않는다.


## 문서 생성·검증의 표 구조 품질 게이트

```sh
python scripts/hwpx.py fill-preview template.hwpx --fields fields.json --check-tables
python scripts/hwpx.py fill template.hwpx --fields fields.json --out result.hwpx --check-tables --expect-sha256 REVIEWED_DOCUMENT_SHA256
python scripts/hwpx.py batch-plan template.hwpx --records-csv records.csv --check-tables
python scripts/hwpx.py batch template.hwpx --records-csv records.csv --out documents.zip --check-tables --expect-sha256 REVIEWED_ARCHIVE_SHA256
python scripts/hwpx.py fill-verify result.hwpx --check-tables
python scripts/hwpx.py batch-verify documents.zip --check-tables
```

선택적 `--check-tables`는 단일/일괄 생성과 미리보기, 정규화 및 결과물 재검증에 적용한다. 실제 생성하거나 읽은 HWPX 바이트의 모든 표를 기존 제한된 선언 격자 검토로 검사한다. 겹침·누락·범위 오류 또는 작업량 제한으로 검토를 완료하지 못한 표가 하나라도 있으면 종료 코드 1을 반환하며 새 출력은 쓰지 않는다. 일괄 검증은 각 HWPX 멤버를 검사하므로 ZIP과 내부 manifest의 해시가 일치하더라도 잘못된 표를 통과시키지 않는다. 실패 시 `table-check`의 상세 결과로 원인을 확인한다. 표가 없는 문서는 이 게이트에서 허용한다. 표가 반드시 필요하면 별도로 `table-check --strict`를 사용한다.

옵션을 사용한 단일 성공 결과는 `tableGate`에 표 개수·검토 상태(passed 또는 not-applicable)와 검사한 문서 해시를 반환한다. 일괄 성공은 정책 통과와 검사한 문서 수를 반환한다. 기존 문서 바이트, 일괄 ZIP 내부 manifest 및 옵션을 생략한 명령의 결과는 바꾸지 않는다. 예제 해시 이름은 검토한 미리보기 값으로 대체한다. 이 게이트는 전체 OWPML 스키마, 서식과 화면 배치, 전자서명 또는 한컴 실렌더링을 인증하지 않는다.
