# 공휴일 자료 연결형 영업일 검토 (Preview)

기존 `kr-public-holidays`의 조회 결과를 `kr-business-days` 계산에 연결하는 읽기 전용 로컬 CLI이다. 새 외부 호출이나 인증키 읽기를 수행하지 않으며, 공휴일 적용 여부와 법정 마감일은 자동 판정하지 않는다.

## 1. 조회 범위 준비

```json
{
  "start": "2026-12-24",
  "end": "2027-01-04",
  "weekendIsoDays": [6, 7],
  "additionalExcludedDates": ["2027-01-04"]
}
```

```sh
node scripts/ks.mjs holiday-business-days < calendar-input.json
```

`holidayResponse`가 없으면 계산하지 않고 `lookup-required` 및 `lookupRequest`를 반환한다. 시작·종료를 포함한 실제 날짜와 ISO 요일, 사용자 확인 추가 제외일을 검증하며 필요한 연속 연월(1900~2100년, 최대 12개월)을 제시한다. 해당 요청 객체를 별도 JSON으로 만들어 공식 어댑터의 dry-run을 사용한다. 사용자 승인 및 본인 키를 확보한 경우에만 기존 lookup --live를 호출한다.

## 2. 조회 결과 연결

기존 단일 월 또는 기간 조회의 **전체 정규화 결과 객체**를 입력의 `holidayResponse`에 넣는다. dry-run 응답, 임의 날짜 배열, 부분 월 응답, 선언 월 누락, 잘못된 날짜/중복 기록, 기록에서 재구성한 날짜와 불일치하는 집계는 거부한다. 원본 모드·출처·시각 필드는 응답 형식에 맞는지 검사할 뿐 진위를 확인하지 않는다. 조회 결과 범위가 더 넓으면 필요한 날짜만 선택한다.

```sh
node scripts/ks.mjs holiday-business-days < examples/calendar/holiday-business-days.json
node scripts/ks.mjs holiday-business-days --sha256 TRUSTED_RESPONSE_SHA256 < calendar-input.json
```

제공 예제의 공휴일 명칭과 날짜는 **합성 테스트 자료**이며 공식 조회 결과가 아니다. 실제 일정에는 사용하지 않는다. 선택한 날짜/주말/추가 제외일에 따라 전체 영업일수와 월별 세부 내역, 중복 제외일, 범위 밖 날짜 수를 반환한다. `businessDaysInput`은 기존 CLI `run kr-business-days` 또는 MCP `kr_business_days`에 전달할 수 있다. 원본 공휴일 명칭은 결과에 다시 출력하지 않는다.

`sourceResponseSha256`은 파싱된 응답 객체의 키 순서를 유지한 compact JSON UTF-8 해시이다. 독립적으로 보관한 해당 해시가 있으면 `--sha256`으로 대조한다. 원본 파일 바이트의 해시가 아니며 해시 비교만으로 실제 조회나 기관 출처를 인증할 수 없다. `sourceMonthCoverageComplete`는 제공된 스냅샷이 요청 월을 포함한다는 구조 검사 결과다. 실제 공휴일 최신성, 임시공휴일, 사업장 근무 규칙, 법정 기한은 검증하지 않으므로 `calendarCoverageVerified`, `sourceAuthenticityVerified`, `legalDeadlineDetermined`는 false로 유지한다.

입력 최대 1,000,000 UTF-8 바이트 및 공통 JSON 트리 제한. 성공한 계획 또는 계산은 종료 코드 0, 잘못된 입력·범위·해시는 1이며 성공 JSON을 출력하지 않는다. 명시적인 로컬 입력만 처리하며 원본 파일을 수정하지 않는다.
