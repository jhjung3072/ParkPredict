# Quality Gate

저장소 루트에서 실행합니다. Git, Node.js 24, pnpm 10.33.4, Java 25 JDK를 준비하고 `pnpm install --frozen-lockfile`로 설치합니다. API는 저장소의 Gradle Wrapper를 사용합니다.

API 테스트가 포함되는 `pnpm test:api`, `pnpm build:api`, `pnpm verify:fast`, `pnpm verify:api`, `pnpm verify`에는 실행 중인 Linux 컨테이너 Docker Engine이 필요합니다. 테스트는 자체 컨테이너를 시작하므로 개발용 Compose 서비스나 `.env` 없이 실행할 수 있습니다. 개발 컨테이너의 SQL과 인증을 확인하려면 `pnpm infra:check`를 별도로 실행합니다. [로컬 인프라](local-infrastructure.md)

| 명령 | 실행 범위 |
| --- | --- |
| `pnpm verify:architecture` | 저장소 구조, 스크립트, 문서 경로, Git 인덱스에 포함된 환경 및 자격증명 파일 경로 확인 |
| `pnpm verify:web` | 웹 ESLint, TypeScript, 생성 타입, Vitest 및 프로덕션 빌드 |
| `pnpm test:storybook` | 실제 UI의 Chromium 인터랙션과 WCAG 태그 axe 검사 |
| `pnpm test:visual` | 고정 Linux 환경에서 승인된 시각 기준선 비교 |
| `pnpm verify:design` | Storybook 정적 빌드, 인터랙션·axe 및 시각 비교 |
| `pnpm verify:api` | Gradle `build`, 여기에 포함된 JUnit 테스트와 API 패키징 |
| `pnpm verify:fast` | 아키텍처 검사, 웹 Lint·Typecheck·계약·Vitest, Gradle `test` |
| `pnpm test:harness` | Node.js 내장 테스트 러너로 검증 실행기와 아키텍처 규칙 확인 |
| `pnpm verify` | 아키텍처 → 웹 검증과 빌드 → Gradle `build` → Harness 자체 테스트 |
| `pnpm test:e2e` | Chromium에서 합성 응답의 검색·오류·테마·리사이징·접근성 검증 |
| `pnpm test:e2e:live` | 로컬 실제 카탈로그 스모크와 선택 실행되는 격리 스택 Kafka 검증 |
| `pnpm verify:integration` | 격리 Compose에서 생산 웹과 API, 라이브 OpenAPI, Chromium과 Kafka 멱등 저장 검증 |

기본 Playwright는 준비·클러스터·반경·리사이즈를 테스트 SDK로 검증합니다. 실제 PostGIS 스모크와 카카오 인증 스모크는 별도입니다. 라이브 카카오 호출 전에 웹 도메인과 앱 무료 쿼터를 확인합니다. [지도 검증 절차](../../specs/004-interactive-parking-map/quickstart.md)

서울 현황 회귀는 PostgreSQL·Redis Testcontainers와 모의 서울 HTTP를 사용하는 JUnit, 합성 Playwright 검증에 포함됩니다. 두 독립 API 프로세스의 부하 비교는 `apps/api`에서 Gradle Wrapper의 `benchmarkAvailability`로 실행하며 개인 측정 기록은 로컬 Git 제외 경로에 저장됩니다. [현황 검증](../../specs/006-realtime-parking-availability/quickstart.md)

Kafka 통합 검증은 별도 Kafka·PostgreSQL·Redis Testcontainers를 사용하며 `pnpm verify`와 CI의 Gradle 테스트에 포함됩니다. 브라우저의 실제 발행과 브로커 중단·복구는 격리 Compose 스택에서 실행합니다. [Kafka 확인 절차](kafka-interaction-events.md)

STEP 14의 PostgreSQL 통합 테스트는 기간 경계, 출처 분리, 지역과 공간 조인, 브로커를 사용할 수 없는 기동 환경을 검증합니다. 합성 Playwright는 필터·부분 오류·응답 경쟁을 포함합니다. 실제 저장 자료의 생산 빌드 검증은 합성 자료를 생성한 뒤 `PARKPREDICT_STEP14_LIVE=1`로 실행할 수 있습니다. [분석 재현 절차](exploration-analytics.md)

STEP 15의 Actuator 테스트는 관리 포트, 경로 라벨 제한, 요청 추적과 메트릭 노출을 확인합니다. 생산 Chromium의 탐색·비교·분석 검증은 격리 환경에서 `PARKPREDICT_STEP15_LIVE=1`로 실행합니다. [로컬 관측과 성능 검증](observability.md)

검증 실행기는 기존 pnpm 스크립트를 순차 실행하고 명령, 출력, 소요 시간과 `PASS`, `FAIL`, `SKIPPED`를 표시합니다. 첫 실패 후 해당 프로필의 남은 단계는 `SKIPPED`로 기록되며 전체 종료 코드는 0이 아닙니다. 프로필에 포함된 모든 단계가 성공하면 0을 반환합니다. 전체 검증에서 Gradle `test`는 `build`에 포함되며, 웹 Typecheck와 Next.js 빌드는 각각 기존 명령을 사용합니다. Next.js가 빌드 중 내부에서 수행하는 타입 검사도 적용됩니다.

## 세부 완료 기준

| 항목 | 완료 기준 |
| --- | --- |
| 웹 Lint | `pnpm lint:web`의 ESLint 검사가 성공합니다. |
| 웹 Typecheck | `pnpm typecheck:web`에서 Next.js 라우트 타입 생성과 `tsc --noEmit`이 성공합니다. |
| 웹 Build | `pnpm build:web`에서 Next.js 프로덕션 빌드가 성공합니다. 화면은 서버에 설치된 운영체제 글꼴을 사용합니다. |
| API Test·Build | `pnpm test:api`에서 실제 PostgreSQL·PostGIS와 Redis의 컨텍스트, 마이그레이션, 공간 연산, Redis TTL과 Actuator를 검증합니다. Docker 연결 실패도 검증 실패로 처리합니다. `pnpm build:api`는 테스트와 Spring Boot 패키징을 실행합니다. |
| 아키텍처 | 필수 파일과 현재 앱 디렉터리가 있고 루트 및 웹의 지정 스크립트가 정의되어 있습니다. Gradle Wrapper, AGENTS.md, Harness, Compose, 환경변수 예시와 초기 마이그레이션 파일을 확인합니다. 중첩 Git 메타데이터와 pnpm 작업공간 내 중복 lockfile을 검사하고, 직접 작성한 안내 문서의 저장소 상대 링크 경로를 확인합니다. 의존성, 캐시와 빌드 산출물은 제외합니다. |
| 민감한 정보 | 아키텍처 검사는 Git 인덱스에서 환경 파일, 로컬 Spring 설정, 키 파일과 에이전트 인증 파일의 이름을 확인합니다. `.env.example`과 환경변수 참조를 담은 API의 `application-local.yml`을 허용합니다. 변경 코드와 문서에 담긴 자격증명, 개인정보 및 외부 공개 범위는 diff에서 검토합니다. |
| Git 변경사항 | `git diff --check`, `git diff --cached --check`, `git status --short`, `git diff`, `git diff --cached`를 확인합니다. 새 파일은 `git status`에서 찾아 직접 검토하고, 의도한 범위에 해당하는지 확인합니다. |

GitHub Actions의 기본 검증은 Linux에서 pnpm verify, 프로덕션 빌드에 대한 합성 Chromium, 격리된 실제 인프라의 pnpm verify:integration을 실행합니다. 기존 OpenAPI에서 생성한 타입은 기본 검증에서, 실행 중인 API와 OpenAPI 스냅샷은 통합 검증에서 대조합니다. [CI와 로컬 재현](ci.md)\n
