# Quality Gate

저장소 루트에서 실행합니다. Git, Node.js 24, pnpm 10.33.4, Java 25 JDK를 준비하고 `pnpm install --frozen-lockfile`로 설치합니다. API는 저장소의 Gradle Wrapper를 사용합니다.

API 테스트가 포함되는 `pnpm test:api`, `pnpm build:api`, `pnpm verify:fast`, `pnpm verify:api`, `pnpm verify`에는 실행 중인 Linux 컨테이너 Docker Engine이 필요합니다. 테스트는 자체 컨테이너를 시작하므로 개발용 Compose 서비스나 `.env` 없이 실행할 수 있습니다. 개발 컨테이너의 SQL과 인증을 확인하려면 `pnpm infra:check`를 별도로 실행합니다. [로컬 인프라](local-infrastructure.md)

| 명령 | 실행 범위 |
| --- | --- |
| `pnpm verify:architecture` | 저장소 구조, 스크립트, 문서 경로, Git 인덱스에 포함된 환경 및 자격증명 파일 경로 확인 |
| `pnpm verify:web` | 웹 ESLint, Next.js 타입 생성과 TypeScript 검사, Next.js 프로덕션 빌드 |
| `pnpm verify:api` | Gradle `build`, 여기에 포함된 JUnit 테스트와 API 패키징 |
| `pnpm verify:fast` | 아키텍처 검사, 웹 Lint·Typecheck, Gradle `test` |
| `pnpm test:harness` | Node.js 내장 테스트 러너로 검증 실행기와 아키텍처 규칙 확인 |
| `pnpm verify` | 아키텍처 → 웹 Lint·Typecheck·빌드 → Gradle `build` → Harness 자체 테스트 |

검증 실행기는 기존 pnpm 스크립트를 순차 실행하고 명령, 출력, 소요 시간과 `PASS`, `FAIL`, `SKIPPED`를 표시합니다. 첫 실패 후 해당 프로필의 남은 단계는 `SKIPPED`로 기록되며 전체 종료 코드는 0이 아닙니다. 프로필에 포함된 모든 단계가 성공하면 0을 반환합니다. 전체 검증에서 Gradle `test`는 `build`에 포함되며, 웹 Typecheck와 Next.js 빌드는 각각 기존 명령을 사용합니다. Next.js가 빌드 중 내부에서 수행하는 타입 검사도 적용됩니다.

## 세부 완료 기준

| 항목 | 완료 기준 |
| --- | --- |
| 웹 Lint | `pnpm lint:web`의 ESLint 검사가 성공합니다. |
| 웹 Typecheck | `pnpm typecheck:web`에서 Next.js 라우트 타입 생성과 `tsc --noEmit`이 성공합니다. |
| 웹 Build | `pnpm build:web`에서 정적 라우트 생성과 프로덕션 빌드가 성공합니다. 기존 시작 화면의 `next/font` 빌드는 환경에 따라 Google Fonts에 네트워크 접근이 필요할 수 있습니다. |
| API Test·Build | `pnpm test:api`에서 실제 PostgreSQL·PostGIS와 Redis의 컨텍스트, 마이그레이션, 공간 연산, Redis TTL과 Actuator를 검증합니다. Docker 연결 실패도 검증 실패로 처리합니다. `pnpm build:api`는 테스트와 Spring Boot 패키징을 실행합니다. |
| 아키텍처 | 필수 파일과 현재 앱 디렉터리가 있고 루트 및 웹의 지정 스크립트가 정의되어 있습니다. Gradle Wrapper, AGENTS.md, Harness, Compose, 환경변수 예시와 초기 마이그레이션 파일을 확인합니다. 중첩 Git 메타데이터와 pnpm 작업공간 내 중복 lockfile을 검사하고, 직접 작성한 안내 문서의 저장소 상대 링크 경로를 확인합니다. 의존성, 캐시와 빌드 산출물은 제외합니다. |
| 민감한 정보 | 아키텍처 검사는 Git 인덱스에서 환경 파일, 로컬 Spring 설정, 키 파일과 에이전트 인증 파일의 이름을 확인합니다. `.env.example`과 환경변수 참조를 담은 API의 `application-local.yml`을 허용합니다. 변경 코드와 문서에 담긴 자격증명, 개인정보 및 외부 공개 범위는 diff에서 검토합니다. |
| Git 변경사항 | `git diff --check`, `git diff --cached --check`, `git status --short`, `git diff`, `git diff --cached`를 확인합니다. 새 파일은 `git status`에서 찾아 직접 검토하고, 의도한 범위에 해당하는지 확인합니다. |

GitHub Actions는 Push와 Pull Request에서 Linux 러너로 같은 `pnpm verify`를 실행합니다. 러너의 Docker Engine에서 Testcontainers를 실행하고 작업 제한 시간은 20분입니다. `.nvmrc`와 `packageManager`에서 Node.js 및 pnpm 버전을 가져오고 Temurin 25와 Gradle Wrapper를 사용합니다. 워크플로는 저장소 읽기 권한만 사용하며 pnpm 스토어와 Gradle 의존성을 캐시합니다. [CI 정의](../../.github/workflows/ci.yml)

Vitest, React Testing Library, Playwright Test와 ArchUnit 또는 ESLint 의존성 규칙 검사는 각각 검증할 요구사항이 생길 때 추가합니다. 새 단계는 도입 시 실행할 프로필과 완료 조건을 함께 기록합니다.
