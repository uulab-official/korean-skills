# 공개 웹사이트 빌드 및 배포 (v0.9 Preview)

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

사용자가 실제로 관리하고 승인한 HTTPS 주소를 입력해야 canonical, Open Graph URL 및 sitemap.xml이 생성되고 색인이 허용된다. 운영 도메인은 저장소에 하드코딩하지 않는다.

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

이 저장소에서 빌드 및 테스트를 구성한 것이며 실제 호스트 설정이나 운영 도메인 배포를 수행한 것은 아니다.

## v0.11 Task Finder

생성된 홈의 업무 요청 폼은 같은 CLI 추천 엔진을 사용한다. 입력값은 브라우저에서만 처리하고 입력 변경 시 이전 추천을 제거한다. 결과는 공개 스킬 제목 및 별칭과 내부 상세 링크만 표시한다. 정적 CSP를 그대로 유지한다. 실제 모델을 호출하거나 사용자의 업무를 자동으로 실행하지 않는다.

## v0.19 배포 전 정적 파일 검증

`npm run verify:site`는 site-dist의 파일 목록, 크기, SHA-256을 검사한 후 현재 신뢰된 소스에서 재생성한 모든 파일과 바이트 단위로 비교한다. 단순 manifest 수정으로 변경 파일을 정상 처리하지 않는다. 운영 빌드에는 `node scripts/verify-site.mjs --dir site-production --base-url <승인된 HTTPS 주소>`를 사용한다. CI는 예시 HTTPS 주소로 운영 모드를 검사하며 해당 주소에 배포하지 않는다. 검증 대상은 동시 수정이 없는 신뢰된 로컬 폴더다. 실제 호스팅 응답과 서명된 게시자 출처는 별도 확인해야 한다.
