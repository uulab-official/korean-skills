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
