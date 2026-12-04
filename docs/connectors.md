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

[템플릿 가이드](../skills/kr-hwpx-document/references/template-guide.md). Python 표준 라이브러리로 승인된 템플릿의 ZIP/XML 기본 구조를 확인하고 새 HWPX 복사본의 단일 런을 교체한다. 독립 실행 Node 도구 29개와 별도로 제공되는 Python 도구이다. 한컴 렌더링과 전체 스키마 검증은 별도 수행한다.
