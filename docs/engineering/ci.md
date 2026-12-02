# GitHub Actions와 로컬 통합 검증

`Quality Gate`는 `main` 푸시, Pull Request, 수동 실행에서 Ubuntu 24.04, Node.js 24, pnpm 10과 Temurin 25를 사용합니다. Gradle은 저장소의 Wrapper로 실행합니다. 동일 브랜치의 이전 검증은 새 실행이 시작되면 취소됩니다. Actions 권한은 `contents: read`이며, 외부 Action은 커밋 SHA로 고정합니다. 기본 검증에 Sentry, Kakao 또는 공공데이터 서비스의 자격증명이 필요하지 않습니다. [워크플로](../../.github/workflows/ci.yml) · [GitHub Actions 보안 지침](https://docs.github.com/en/actions/reference/security/secure-use)

## 검사 구성

독립 `Design Quality Gate`는 Storybook 정적 빌드, Chromium 컴포넌트 테스트와 axe, 고정 Linux Docker 환경의 승인 기준선 비교를 필수로 실행합니다. 기준선 누락과 허용치를 넘는 시각 차이는 실패로 처리합니다. [시각 기준선 승인](../design/storybook.md)

## 확인한 원격 실행

| 범위 | 커밋 및 결과 |
| --- | --- |
| STEP 16 통합 | `82ac712` · verify 성공. [Run #17](https://github.com/jhjung3072/ParkPredict/actions/runs/46613779856) |
| STEP 16-0 디자인 개선 | `da27b5a` · verify 성공. [Run #18](https://github.com/jhjung3072/ParkPredict/actions/runs/46649017188) |
| STEP 16-1 | `cfb3c1a` · 2026-12-02 기준 verify 및 Design Quality Gate 성공. 전체 실행 5분 11초, Storybook 27개와 승인 기준 17개 통과. [Run #21](https://github.com/jhjung3072/ParkPredict/actions/runs/46783579167) |

Run #20은 시각 비교 17개가 통과한 뒤 Linux 정리 단계에서 종료 코드 1로 실패했습니다. Run #21에서는 Linux 실행자의 UID·GID로 컨테이너를 실행한 수정 후 `Compare approved visual baselines`가 성공했습니다. 선택적 Sentry Source Maps는 원격 실행 기록을 확인한 시점에 0건이었습니다. [Run #20](https://github.com/jhjung3072/ParkPredict/actions/runs/46782323875)

## 깨끗한 체크아웃에서 실행

Docker Engine을 시작하고 저장소 루트에서 실행합니다. 로컬 Spec Kit 작성에는 PowerShell과 Python 및 uv가 필요하며, CI의 기존 명세 구조 검증은 Node.js로 실행됩니다.

```powershell
pnpm install --frozen-lockfile
pnpm verify
pnpm --filter web exec playwright install chromium
$env:PARKPREDICT_E2E_PRODUCTION = '1'
pnpm test:e2e
Remove-Item Env:PARKPREDICT_E2E_PRODUCTION
pnpm verify:integration
```

Linux CI에서 Chromium은 `playwright install --with-deps chromium`으로 설치합니다. `pnpm verify`는 Harness와 명세 구조, 웹과 API 빌드 및 단위·통합 테스트, 커밋된 OpenAPI에서 생성한 타입을 확인합니다. `pnpm verify:integration`은 해당 빌드의 웹과 API를 시작하고, 실행 중인 API의 OpenAPI를 저장소 스냅샷과 대조합니다. Chromium은 두 합성 주차장을 사용한 공간 검색, 상세, 무료 요금, 추천·비교 및 실제 Kafka→PostgreSQL→분석 화면 경로를 확인합니다. Kafka에 동일한 ID로 두 번 발행해 저장소 행이 하나인지 검사합니다. 지도 타일은 고정 응답을 사용합니다.

통합 실행에는 PostgreSQL `25432`, Redis `26379`, Kafka `29092`, API `28080`, 웹 `3316` 포트가 필요합니다. 각 실행은 새 Compose 프로젝트와 합성 자료를 생성하며, 종료 시 자체 컨테이너와 볼륨을 정리합니다. 개발용 Compose와 `.env`의 카탈로그 또는 DEMO 데이터에 접근하지 않습니다. 개발 서비스의 실제 타일·현황은 [로컬 인프라](local-infrastructure.md)의 별도 환경에서 검증합니다.

기능 변경은 Spec Kit에 수용 기준과 구현 작업을 기록한 뒤 진행합니다. 에이전트와 개발자가 사용하는 `pnpm verify`를 CI에서도 같은 진입점으로 실행합니다. 리뷰에서는 명세 충족 여부, 실제 사용자 흐름과 외부 서비스의 인증이 필요한 검증 결과를 확인합니다. [개발 워크플로](workflow.md)

## 수동 Sentry 소스맵 업로드

GitHub의 `Settings → Environments`에서 `sentry-source-maps` 환경을 만들고 배포 허용 브랜치를 기본 브랜치로 제한합니다. 추가 승인 검토자가 필요한 팀은 환경 보호 규칙으로 지정합니다. 환경에는 대상 조직이 발행한 `org:ci` 권한의 토큰을 `SENTRY_AUTH_TOKEN` 비밀로 넣고, `SENTRY_ORG`, `SENTRY_PROJECT`, `NEXT_PUBLIC_SENTRY_DSN`을 변수로 설정합니다. 현재 워크플로는 미국 Sentry 리전을 사용합니다. [Sentry API 권한](https://docs.sentry.io/api/permissions/)

검증된 변경을 기본 브랜치에 올린 뒤 `Actions → Sentry Source Maps → Run workflow`에서 실행합니다. 저장소와 기본 브랜치 조건을 통과한 실행만 업로드하며, 토큰은 해당 빌드 단계에만 전달됩니다. Git SHA와 실행 ID로 릴리스를 식별하고, Next.js 공개 빌드에서 `.map` 파일이 남아 있는지 검사합니다. 업로드 성공은 Sentry의 웹 프로젝트 Artifact Bundles에서 릴리스와 연결된 번들로 확인합니다. [수동 워크플로](../../.github/workflows/sentry-source-maps.yml) · [Sentry Next.js 소스맵](https://docs.sentry.io/platforms/javascript/guides/nextjs/sourcemaps/)

## 성능 재측정

프로덕션 모드의 웹과 API를 시작하고 `PARKPREDICT_WEB_URL`에 대상 웹 주소를 지정합니다. `PARKPREDICT_SENTRY_PERFORMANCE=1`, `PARKPREDICT_PERF_SAMPLES=10`으로 `pnpm test:e2e:live sentry-performance-live`를 실행합니다. `PARKPREDICT_PERF_TILES=fixture`는 고정 타일을 사용합니다. 실제 타일의 응답 상태와 LCP 요소, 첫 심볼 시간, JavaScript 바이트, API 응답 및 메인 스레드 타이밍을 동일한 조건에서 비교합니다.

`PARKPREDICT_STEP15_LIVE=1`과 `PARKPREDICT_STEP16_MEMORY=1`로 `pnpm test:e2e:live service-performance-live`를 실행하면 탐색과 분석 화면을 75회 왕복하며 가비지 컬렉션 뒤 힙, 분리된 DOM 루트와 리스너를 기록합니다. 이 검증은 고정 지도 타일과 실제 DEMO 조회 API를 사용하고, 새 탐색 이벤트는 테스트에서 응답합니다. Chromium 관찰값과 상세 측정 자료는 Git 제외 경로에 보관합니다. [로컬 관측성](observability.md)
