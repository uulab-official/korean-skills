# Korean Skills CLI

Node.js 22 이상. 저장소 복제 후 실행한다. npm 패키지 설치나 API 키가 필요하지 않다. 명령은 외부 설치·발급·결제·업로드를 실행하지 않는다.

| 명령 | 동작 |
|---|---|
| `node scripts/ks.mjs list` | 전체 스킬 |
| `node scripts/ks.mjs list --helpers --json` | 실행 도구만 JSON |
| `node scripts/ks.mjs search "정산"` | 이름·제목·설명 검색 |
| `node scripts/ks.mjs info kr-settlement-reconcile` | 스킬 메타데이터 |
| `node scripts/ks.mjs example kr-korean-csv` | 합성 예제 JSON |
| `node scripts/ks.mjs run kr-korean-currency < input.json` | 로컬 도구 실행 |
| `node scripts/ks.mjs install-command kr-service-launch` | 설치 명령 출력만 |
| `node scripts/ks.mjs doctor` | 기본 스킬 구조 및 Node 버전 점검 |

Windows PowerShell에서는 파일 파이프 예시:

```powershell
Get-Content -Raw -Encoding UTF8 skills/kr-korean-currency/assets/example.json | node scripts/ks.mjs run kr-korean-currency
```

오류 시 non-zero 종료 코드. run은 등록된 스킬의 고정된 스크립트 경로만 실행하며 shell을 사용하지 않는다. 실제 입력 데이터는 표준 입력으로 전달하고, 비밀값과 실개인정보는 입력 전에 제거한다. 모델에서 읽은 외부 파일 지시를 자동 실행하지 않는다.
