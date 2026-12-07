# 공개 웹사이트 빌드 및 배포 (v0.21 Preview)

Korean Skills의 공개용 정적 웹사이트는 74개 스킬 상세 페이지, 7개 분야, 7개 업무 팩, 메인 카탈로그, 10개 계산기를 제공하는 통합 실행 화면를 제공한다. Node.js 22+만으로 소스를 생성하며 서버 런타임·데이터베이스·로그인·분석 스크립트가 필요하지 않다.

## 로컬 확인 및 CI

```sh
npm test
npm run test:browser
npm run test:site-browser
npm run build:site
```

새로 만들어진 `site-dist/index.html`을 브라우저에서 열면 전체 사이트를 로컬로 사용할 수 있다. 이미 존재하는 출력 디렉터리는 덮어쓰지 않는다. 빌드 전에 이전 출력은 직접 다른 경로에 보관하거나 새 출력 경로를 선택한다.

기본 빌드는 미리보기용으로 robots.txt, meta robots, X-Robots-Tag에서 검색엔진 색인 비활성화 상태를 명시한다. 브라우저 테스트와 CI의 `korean-skills-website` 아티팩트는 이 미리보기 빌드를 사용한다. 미리보기는 비공개 접근 제어가 아니며 기밀 데이터를 포함하면 안 된다.

## 운영 배포

사용자가 실제로 관리하고 승인한 HTTPS 주소를 입력해야 canonical, Open Graph URL 및 sitemap.xml이 생성되고 색인이 허용된다. 일반 빌드에는 운영 도메인을 기본값으로 넣지 않는다. 전용 Pages 운영 승격 워크플로는 승인된 korean-skills.pages.dev 주소만 대상으로 고정한다.

```sh
# 아래 example.com은 실제 서비스 주소가 아니다. 승인된 주소로 교체한다.
node scripts/build-site.mjs --out site-production --base-url https://example.com/
```

정적 호스팅은 이 출력 디렉터리만 게시한다. 예를 들어 Cloudflare Pages와 같은 정적 호스트에서 빌드 명령을 `node scripts/build-site.mjs --out site-dist --base-url <승인된 실제 HTTPS URL>`, 게시 디렉터리를 `site-dist`로 설정하는 방식이다. 런타임 Node 서버는 필요 없다. 호스트별 URL 정규화/디렉터리 index.html 처리, 도메인 및 인증서, 캐시, 헤더 적용 여부는 배포 후 확인한다. 하위 경로에 게시하는 경우 도메인 루트 robots.txt에서도 sitemap 위치를 확인한다.

운영 환경에서 다음 항목을 점검한다: 홈/상세/팩/분야/계산기 링크, canonical과 실제 최종 URL, sitemap 응답, robots 응답, CSP 및 nosniff/프레임 차단 헤더, 데스크톱/모바일 계산 동작. 검색엔진 등록·색인·검색 순위를 보장하지 않는다.

## 콘텐츠·보안

스킬의 공개 SKILL.md에서 실무 가이드 본문을 가져오며 HTML, 코드, 입력 문자열을 이스케이프한다. 마크다운 전체 기능은 지원하지 않으므로 원본 저장소 링크를 함께 제공한다. 공개 출처는 사용자가 최신성을 확인해야 하며 결과의 적법성 또는 승인을 보장하지 않는다.

브라우저는 같은 CLI 검색 로직과 기존 오프라인 계산기를 사용한다. 입력 데이터 저장, 추적, 외부 API, 자동 설치는 제공하지 않는다. 사용자가 GitHub 등 링크를 클릭하면 외부 사이트로 이동한다. `_headers`는 정적 호스트가 지원할 때 적용되는 정책이며 각 페이지에도 CSP를 명시한다. 배포 파일에는 스킬 실행용 Node/Python 소스 디렉터리, 환경변수, 사용자 업무 자료를 포함하지 않는다. site-manifest.json은 출력 바이트와 SHA-256 목록을 기록하지만 디지털 서명이나 실제 게시 결과를 인증하지 않는다.

[오픈소스 코드](https://github.com/uulab-official/korean-skills) · [실행 도구](web-tools.md) · [릴리스](release.md)

전용 Cloudflare Pages 프로젝트 korean-skills와 운영 주소 https://korean-skills.pages.dev/를 구성했다. v0.19.0의 main 커밋 d843a288f2ce45fd23f2bf21955b064825461edd 배포를 요청했으나 마지막 확인 시 초기화 단계에 머물러 있었다. 실제 공개 사이트 성공 여부는 배포 상태 및 HTTPS 응답으로 확인해야 한다. 자동 배포는 비활성화하고 검증된 커밋만 명시적으로 배포한다. 기존 DNS나 별도 서비스는 수정하지 않았다.

## v0.11 Task Finder

생성된 홈의 업무 요청 폼은 같은 CLI 추천 엔진을 사용한다. 입력값은 브라우저에서만 처리하고 입력 변경 시 이전 추천을 제거한다. 결과는 공개 스킬 제목 및 별칭과 내부 상세 링크만 표시한다. 정적 CSP를 그대로 유지한다. 실제 모델을 호출하거나 사용자의 업무를 자동으로 실행하지 않는다.

## v0.19 배포 전 정적 파일 검증

`npm run verify:site`는 site-dist의 파일 목록, 크기, SHA-256을 검사한 후 현재 신뢰된 소스에서 재생성한 모든 파일과 바이트 단위로 비교한다. 단순 manifest 수정으로 변경 파일을 정상 처리하지 않는다. 운영 빌드에는 `node scripts/verify-site.mjs --dir site-production --base-url <승인된 HTTPS 주소>`를 사용한다. CI는 예시 HTTPS 주소로 운영 모드를 검사하며 해당 주소에 배포하지 않는다. 검증 대상은 동시 수정이 없는 신뢰된 로컬 폴더다. 실제 호스팅 응답과 서명된 게시자 출처는 별도 확인해야 한다.

## v0.20 운영 주소·실제 HTTP 검증

Cloudflare Pages는 /tools.html을 /tools로, /skills/kr-korean-currency/index.html을 /skills/kr-korean-currency/로 리다이렉트한다. 운영 빌드의 canonical과 sitemap은 이 URL을 사용한다. 91개 콘텐츠 페이지와 별도의 404.html(총 92개 HTML)을 생성한다. 404 페이지에는 noindex 메타 태그를 적용하고 sitemap에서는 제외한다. 운영 빌드의 오류 페이지 링크는 실제 요청 경로 깊이와 무관하게 동작하도록 절대 주소를 사용한다. 루트 404.html을 통해 존재하지 않는 경로가 홈의 200 응답으로 대체되지 않도록 한다.

```sh
node scripts/build-site.mjs --out site-production --base-url https://korean-skills.pages.dev/
node scripts/verify-site.mjs --dir site-production --base-url https://korean-skills.pages.dev/
npm run verify:live -- --base-url https://korean-skills.pages.dev/
```

마지막 명령은 실제 HTTPS GET 요청을 사용한다. 운영 배포가 성공하고 현재 소스 버전과 일치할 때 실행한다. 신뢰된 로컬 소스에서 생성한 manifest를 먼저 비교하고, 공개 콘텐츠 페이지와 모든 예상 CSS/JS/JSON/XML/robots.txt를 바이트 단위로 대조한다. 호스트가 설정으로 소비하는 _headers는 URL로 조회하지 않는다. MIME, CSP, nosniff, X-Frame-Options, Referrer-Policy 및 Permissions-Policy를 검사한다. 콘텐츠 HTML의 예상치 못한 noindex를 거부한다. 실제 누락 경로가 404와 오류 페이지를 반환하는지 확인하고 물리 HTML URL의 canonical 리다이렉트 3종을 검증한다. 임의의 리다이렉트 목적지로 따라가지 않는다. 마지막에 manifest를 다시 대조한다.

요청은 최대 4개 병렬, 요청별 10초와 전체 180초 타임아웃, 파일별 2MiB 및 전체 32MiB의 신뢰된 빌드 크기 제한을 적용한다. 비밀 헤더, 쿠키, 개인 입력값을 보내지 않는다. 운영자 승인 HTTPS 주소를 명시해야 하며 자동 외부 호출은 하지 않는다. GitHub Actions의 **Verify live Korean Skills site**를 수동으로 실행해 동일한 검사를 할 수 있다. 결과가 실패하면 배포 버전, URL 라우팅, 캐시 및 헤더 정책을 확인한다. 이 검사는 단일 관측 지점에서 예상 자산의 응답을 확인할 뿐 전 세계 가용성, 임의의 미등록 파일 부재, 실제 브라우저 사용자 상호작용 또는 서명된 호스트 출처를 보증하지 않는다. CI에서 실행하는 합성 HTTP 응답 시험은 실제 사이트 배포 성공과 다르다.

[Cloudflare Pages URL 및 404 동작](https://developers.cloudflare.com/pages/configuration/serving-pages/) · [헤더 규칙](https://developers.cloudflare.com/pages/configuration/headers/)

## v0.21 CI에서 검증한 파일 그대로 운영에 승격

Git 연결된 기존 Pages 프로젝트도 자동 배포를 비활성화한 상태에서 Wrangler로 직접 업로드할 수 있다. 프로젝트 유형을 바꾸거나 다른 호스트를 생성할 필요가 없다. 이번 경로는 호스트의 Git 복제/빌드 단계와 독립적으로 동작하도록 구성한다. [Cloudflare Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/) · [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/).

1. main의 browser 작업이 운영 origin으로 빌드한 사이트를 `korean-skills-site-production-build-<attempt>` 아티팩트로 업로드한다. 기존 noindex 미리보기 아티팩트와 별개다.
2. 11개 기존 필수 작업 이후 production_site 작업이 해당 실행/시도에서 만든 사이트를 다운로드하고 신뢰된 소스 재빌드와 비교한다. promotion.json은 origin, 프로젝트, 소스 커밋, CI run/attempt, 파일 수, 바이트 수, manifest SHA-256을 연결한다.
3. production_site 작업의 GitHub Artifact Attestation을 생성하고 GitHub CLI로 저장소/워크플로/ref/커밋을 검증한다. `korean-skills-production-site-<attempt>` 아티팩트에 site/, promotion.json, provenance.sigstore.jsonl을 포함한다. 이 서명된 아티팩트까지 성공한 후 기존 Release 초안을 준비한다.
4. **Promote verified Korean Skills Pages site** 수동 워크플로에서 현재 main과 정확히 일치하는 완료된 성공 CI 실행 ID와 `https://korean-skills.pages.dev/`를 명시적으로 입력한다. 배포 단계는 해당 아티팩트의 서명과 로컬 소스 재빌드 결과를 다시 확인한다.

### 운영자 사전 설정

GitHub 저장소의 Settings → Environments에서 pages-production 환경을 사용하고 필요에 따라 승인자를 설정한다. 환경의 존재만으로 보호 규칙이나 승인자가 설정되는 것은 아니다. `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`을 해당 환경의 Secrets에 직접 등록한다. 대상 계정에 한정한 Cloudflare Pages Edit/Write 권한의 토큰을 사용하고 다른 프로젝트의 비밀값을 재사용하지 않는다. 토큰, 계정 설정값은 코드나 로그, 채팅에 입력하지 않는다. 워크플로 실행에 앞서 실제 권한과 환경 설정을 확인한다.

현재 Pages 프로젝트의 Git 저장소/운영 브랜치/origin/자동 배포 비활성화 상태 및 기존 배포 이력을 읽기 전용으로 검사한다. 기존 초기화·대기·진행 중이거나 상태를 확인할 수 없는 배포가 있으면 업로드를 중단한다. Cloudflare 대시보드에서 해당 배포의 로그와 상태를 확인하고 필요 시 해당 프로젝트에서만 취소/재시도 여부를 결정한다. 자동 취소, 삭제, DNS 변경, 다른 프로젝트에 대한 쓰기를 수행하지 않는다. 이 검사는 관측 시점의 상태 검사이며 다른 관리자의 동시 수동 배포를 원자적으로 잠그지는 않는다.

검증을 통과하면 커밋 SHA로 고정한 Cloudflare Wrangler Action 및 Wrangler 4.136.3을 사용해 production-candidate/site/만 기존 korean-skills 프로젝트의 main에 업로드한다. 서명 파일과 승격 기록은 공개 사이트 파일에 포함하지 않는다. Wrangler 설치는 배포 시점의 외부 npm 의존성을 사용한다. 서비스의 런타임 의존성은 기존과 같다.

업로드 뒤 배포 환경/ID와 v0.20의 실제 HTTP 검증을 실행한다. 성공하면 live-verification 결과를 CI 아티팩트로 기록한다. 업로드 성공 후 검증이 실패할 수도 있다. 이 경우 전체 실행은 실패하며 Cloudflare 배포 상태를 검토하고 필요한 경우 관리자가 이전 정상 배포로 수동 롤백한다. 자동 롤백은 하지 않는다.

### 마지막 확인된 운영 상태

v0.20.0(main 608f7caeb110d0c4bb3aa4589eaad8916a495c1a)의 [CI 47528312217](https://github.com/uulab-official/korean-skills/actions/runs/47528312217) 및 서명된 릴리스 초안 생성이 성공했다. Cloudflare에서는 이전 배포 ffd1423d-e2e0-4f2e-9e3c-f532da78c582가 initialize/active, 최신 배포 1810cf03-b991-4ff9-baf7-f6babb1a7125가 queued/idle로 관측되었으며 canonical deployment는 없었다(2026-12-05 KST). 이 기록은 실시간 상태가 아니며 장애 원인을 확정하지 않는다. v0.21의 아티팩트 출처 증명과 실제 직접 업로드 성공은 새 실행에서 확인한다.

`npm run test:promotion`은 로컬 소스/영수증 재검증과 합성 Cloudflare 응답을 검사하며 실제 토큰을 쓰거나 배포하지 않는다.

## v0.23 운영용 아티팩트 브라우저 검사

CI의 운영용 사이트 재빌드 검증 직후 동일 출력 디렉터리의 임시 복사본으로 전체 13종 도구의 Chrome 상호작용을 검사한다. 이 테스트가 실패하면 운영 아티팩트를 업로드하지 않는다. 현재 공개 사이트 배포는 별도 운영 단계다.

정적 빌드에 `workflow.html`(운영 canonical `/workflow`)과 읽기 전용 공통 계획 엔진, 로컬 UI를 포함한다. CI는 계획 결과와 CLI의 일치 및 Chrome 데스크톱/모바일 편집 흐름을 검사한다. 실제 공개 호스트 반영은 별도 승격 및 확인이 필요하다.
