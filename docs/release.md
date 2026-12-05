# 검증된 프리릴리스 배포 후보 (v0.21 Preview)

공개 저장소의 GitHub Actions에서 검증된 배포 후보를 만들고 서명된 빌드 출처를 제공한다. `release-request.json`의 명시적인 버전별 draft 요청이 있는 경우에만 실행된다. 자동으로 안정판 또는 공개 Release로 승격하지 않는다.

## 1. 빌드 및 검증 게이트

- main push의 12개 필수 작업(Node.js 22/24 × 3 OS, Python/HWPX/전체 설치 × 3 OS, Chrome, bundle, production_site)이 성공해야 한다.
- GitHub API의 정확한 저장소, main push, 커밋 SHA, 실행 ID 및 시도 번호, 각 필수 작업의 성공 상태를 대조한다. 전체 CI가 아직 실행 중인 마지막 release_candidate 작업에서는 필수 작업들의 완료를 확인한다. 수동 실행에서는 성공적으로 완료된 CI 실행을 요구한다.
- 해당 CI의 ZIP 아티팩트를 다운로드하고 동일 소스에서 다시 빌드한다. 전체 파일 목록 및 바이트가 모두 일치해야 한다.
- 검증된 75개 ZIP(현재 74개 개별 및 전체 1개), 기존 manifest.json, SHA256SUMS.txt, 독립 실행 검증기 verify-bundle.py와 release-evidence.json을 준비한다. 개수는 실제 카탈로그에 따른다.
- GitHub의 공식 actions/attest를 커밋 SHA로 고정하여 서명된 빌드 출처 증명을 만든다. proof 파일은 provenance.sigstore.jsonl이다. 서명된 evidence의 해시는 모든 배포 파일과 검증기 바이트를 연결한다.
- GitHub CLI의 attestation 검증에서 저장소, 서명 워크플로, main ref 및 정확한 소스 커밋을 요구한다. 서명 검증과 동일 소스 재빌드 확인을 모두 통과한 경우에만 릴리스 초안을 만든다.
- 초안의 대상 SHA, draft/prerelease 여부를 확인하고 다운로드한 전체 자산과 준비한 파일을 다시 비교한다.

기존 버전의 Release나 tag는 덮어쓰지 않는다. 이미 Release가 존재하거나 main이 변경된 경우 새 초안을 만들지 않는다. 새 버전에 대한 명시적인 요청 파일이 없으면 건너뛴다. 서명 또는 다운로드 검증이 실패하면 공개하지 말고 실패 로그와 초안을 검토한다. 중간 실패한 초안은 자동 삭제·덮어쓰기하지 않는다. CI 아티팩트는 30일 보존되므로 만료 전에 사용한다.

## 2. 검토 및 공개

GitHub Releases의 초안에서 대상 커밋, 첨부 파일, CI 실행, 한계를 검토한다. 실제 공개는 메인테이너가 직접 선택한다. v0.x 프리릴리스 상태를 유지한다. 새로운 버전의 초안이 필요하면 release-request.json의 version과 catalog/package 버전을 일치시키고 main에서 검증한다. 기존 초안을 덮어쓰지 않는다.

수동 재시도는 **Prepare reviewed preview release** 워크플로에서 현재 main과 정확히 일치하는 완료된 성공 CI 실행 ID를 지정한다. 동일한 검증/서명 단계가 적용된다. 자동 재시도나 부분 실패한 릴리스 변경은 수행하지 않는다.

## 3. 소비자 확인

GitHub Releases에서 검토·공개된 배포본만 사용한다. 다음 예시는 실제 태그와 커밋을 검토 후 바꿔 실행한다. 먼저 GitHub CLI로 검증기 자체의 출처를 확인한 후 코드를 검토하고 실행한다.

```sh
gh release download v0.21.0 --repo uulab-official/korean-skills --dir verified-release
cd verified-release
gh attestation verify verify-bundle.py \
  --bundle provenance.sigstore.jsonl \
  --repo uulab-official/korean-skills \
  --signer-workflow uulab-official/korean-skills/.github/workflows/release-preview.yml \
  --source-ref refs/heads/main --source-digest <검토한-40자리-커밋> \
  --deny-self-hosted-runners
```

release-evidence.json과 korean-skills-v0.21.0.zip도 같은 서명 검증을 할 수 있다. 신뢰된 해시를 얻은 후 검증된 verify-bundle.py의 inspect/extract 명령을 사용한다. 별도로 확인한 원본 해시 없이 ZIP 내부의 스크립트를 먼저 실행하지 않는다.

## 4. 의미와 한계

release-evidence.json은 CI 메타데이터, 필수 작업 목록, 재빌드 일치, 파일 해시를 기록한다. Python 검증기는 해시와 구조를 확인할 뿐 GitHub 서명을 직접 검증하지 않는다. provenance 파일의 존재만으로 출처를 인증하지 않는다. 별도의 gh attestation verify가 필요하다. GitHub 서명은 특정 빌드 출처 및 파일을 연결하지만 코드 무결점, 전문가 인증, 실제 모델 평가, 실제 공식 API 인증키 호출, 운영 사이트 배포를 보장하지 않는다.

CI의 공식 Actions를 전체 커밋 SHA에 고정했다. 변경 시 공식 배포 경로에서 확인하고 재검증한다. 런타임에는 새 외부 라이브러리나 필수 서버가 추가되지 않는다. GitHub의 호스팅/서명 기능을 사용하므로 관련 권한이나 서비스가 제한되면 초안 준비가 실패할 수 있다.

```sh
npm run test:release
```

[GitHub 출처 증명 공식 문서](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations) · [gh attestation verify](https://cli.github.com/manual/gh_attestation_verify) · [ZIP 검사](unpacking.md)

이전 v0.17.0의 서명된 Release 초안과 다운로드 검증은 [CI 47522528856](https://github.com/uulab-official/korean-skills/actions/runs/47522528856)에서 성공했다. v0.18.0의 결과는 해당 새 커밋의 실행으로 별도 확인한다.

## v0.21 운영 사이트 별도 출처 증명

릴리스 초안 준비 전에 production_site 작업이 실제 운영 origin의 CI 정적 아티팩트를 다시 확인하고 promotion.json의 GitHub 출처 증명을 생성·검증해야 한다. 별도의 시도별 korean-skills-production-site-<attempt> CI 아티팩트에 site/와 promotion.json, provenance.sigstore.jsonl을 포함한다. 기존 스킬 릴리스 첨부물은 유지한다. 운영 파일은 별도의 수동 승격 워크플로에서 배포한다. 서명된 운영 후보 파일과 실제 서비스의 게시 성공은 다른 상태다. [운영 가이드](deployment.md).
