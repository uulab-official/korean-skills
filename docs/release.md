# 검증된 프리뷰 릴리스 준비

정식 안정판으로 표시하지 않고, 현재 main의 성공한 CI 아티팩트만 GitHub Release 초안으로 준비한다. 실제 공개는 메인테이너가 별도로 검토해 결정한다.

## 실행 절차

1. main의 최신 커밋과 [Skill validation](https://github.com/uulab-official/korean-skills/actions/workflows/ci.yml)에서 완료된 성공 push 실행 ID를 확인한다.
2. GitHub Actions의 **Prepare reviewed preview release** 워크플로에서 main을 선택하고 정확한 catalog 버전과 CI 실행 ID를 입력해 수동 실행한다.
3. 워크플로는 버전 일치, 대상 커밋, main push, 원래 검증 워크플로 및 성공 상태를 확인한다. 해당 CI의 ZIP 아티팩트만 다운로드한다.
4. SHA-256·ZIP 구조·카탈로그 일관성을 검사하고 동일 커밋에서 패키지를 다시 빌드해 모든 파일을 바이트 단위로 비교한다.
5. 기존 태그/릴리스가 없는 경우에만 vX.Y.Z 프리뷰 **초안**을 만든다. 스킬 ZIP, 전체 실행 환경 ZIP, manifest 및 체크섬이 첨부된다.
6. 초안의 대상 커밋, 첨부 파일, 릴리스 노트를 사람이 검토하고 공개한다.

권한은 해당 작업에만 contents:write, actions:read를 부여한다. 외부 배포 토큰이나 별도 서버가 필요하지 않다. 아티팩트가 만료되었거나 CI가 실패/미완료이면 릴리스 초안을 만들지 않는다. 기존 릴리스나 태그를 덮어쓰지 않는다.

현재 워크플로는 수동 실행용으로 구성한 것이다. 실제 초안 생성·태그 공개 및 운영 도메인 배포는 확인된 실행 결과로만 기록한다. SHA-256과 재빌드는 파일 일치 검증이며 디지털 서명 또는 전문가 인증을 대체하지 않는다.
