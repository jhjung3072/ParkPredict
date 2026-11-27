# ParkPredict

ParkPredict는 실시간 주차 현황, 과거 혼잡도, 예상 요금, 목적지까지의 거리를 종합해 주차장을 추천하는 지도 기반 서비스를 목표로 합니다. 3~4년차 프론트엔드 개발자의 이직을 위한 실무 수준의 풀스택 포트폴리오 프로젝트입니다.

## 개발 예정 기능

- 지도 기반 주변 주차장 탐색
- 실시간 주차 가능 대수 조회
- 주차 요금 조회 및 예상 비용 계산
- 시간대별 주차장 혼잡도 분석
- 도착 예정 시간 기준 주차 가능성 예측
- 거리 및 비용 기반 주차장 추천

## 기술 스택

| 구분 | 적용 기술 |
| --- | --- |
| 워크스페이스 | Node.js 24 LTS, pnpm 10, pnpm Workspace |
| 웹 | Next.js 16 App Router, React 19, TypeScript, Turbopack, Tailwind CSS 4, ESLint |
| API | Java 25 LTS, Spring Boot 4, Spring MVC, Actuator, Bean Validation, Spring Data JPA·Redis, Hibernate Spatial, Flyway, JUnit, Testcontainers |
| 로컬 인프라 | Docker Compose V2, PostgreSQL 18, PostGIS 3.7, Redis 8 |

향후 웹에 shadcn/ui, TanStack Query, Zustand, Kakao Maps SDK, Recharts, Sentry, Vitest, React Testing Library, Playwright를 적용할 예정입니다. API는 모듈러 모놀리스로 발전시키고 기능 요구에 따라 Querydsl, Spring Security, Spring Batch와 OpenAPI/Swagger 도입을 검토합니다. GitHub Actions는 Quality Gate에 사용합니다.

## 모노레포 구조

```text
ParkPredict/
├── .agents/skills/          # Codex 프로젝트 Skills와 Spec Kit Skills
├── .codex/                  # 프로젝트 MCP 설정
├── .specify/                # Spec Kit 헌법, 템플릿과 PowerShell 스크립트
├── apps/
│   ├── web/                 # Next.js 앱
│   └── api/                 # Spring Boot 앱과 Gradle Wrapper
├── packages/                # 공유 JavaScript·TypeScript 패키지
├── infra/                   # 인프라 구성
├── docs/
│   ├── architecture/
│   ├── engineering/
│   ├── requirements/
│   ├── adr/
│   └── api/
├── scripts/                 # 개발 및 검증 스크립트
├── compose.yaml             # 로컬 PostgreSQL·PostGIS와 Redis
├── tests/
│   └── e2e/
└── .github/
    └── workflows/
```

빈 디렉터리는 용도별 경로이며 새로 클론하면 첫 파일을 추가하는 시점에 생성됩니다. 웹 의존성은 루트의 `pnpm-lock.yaml`로 관리하고 API 의존성은 `apps/api`의 Gradle Wrapper로 관리합니다.

## 필수 개발 환경

- Git
- Node.js 24 LTS와 pnpm 10.33.4
- Java 25 JDK. Eclipse Temurin 25 LTS를 사용하고 `JAVA_HOME`을 JDK 경로로 설정합니다.
- API 실행과 통합 테스트에 사용할 Linux 컨테이너 Docker Engine 및 Docker Compose V2. Windows는 Docker Desktop의 WSL 2 백엔드를 사용합니다.

Gradle은 저장소의 Wrapper를 사용합니다. 웹 시작 화면은 인프라 없이 `pnpm dev:web`으로 실행할 수 있습니다.

## 로컬 실행

저장소 루트에서 `pnpm install --frozen-lockfile`로 의존성을 설치합니다. 아래 첫 줄은 `.env`가 없을 때 한 번 실행하고, 파일의 예시 비밀번호는 로컬 개발용 값으로 바꿉니다. macOS·Linux에서는 최초 복사에 `cp -n .env.example .env`를 사용합니다.

```powershell
if (-not (Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
pnpm infra:up
pnpm infra:check
pnpm dev
```

웹은 `http://localhost:3000`에서 열고, API는 `http://localhost:8080/actuator/health`에서 전체와 `db`, `redis` 상태가 `UP`인지 확인합니다. 콘솔 로그에는 `[web]`과 `[api]`가 표시됩니다. 한 서버가 종료되면 다른 서버도 함께 종료됩니다. 두 서버를 정지하려면 `Ctrl+C`를 누릅니다. 이후 `pnpm infra:down`으로 개발 컨테이너를 제거해도 데이터 볼륨은 유지됩니다. [로컬 인프라 사용법](docs/engineering/local-infrastructure.md)

개별 서버를 시작할 때는 다음 명령을 사용합니다.

```sh
pnpm dev:web
pnpm dev:api
```

API 명령은 루트 `.env`를 읽고 Spring `local` 프로파일로 `apps/api`의 Gradle Wrapper를 실행합니다.

## 검증

저장소 루트에서 웹과 API를 순서대로 빌드하고 개별 검사를 실행할 수 있습니다.

```sh
pnpm build
pnpm test:api
pnpm lint:web
pnpm typecheck:web
```

웹 또는 API만 빌드할 때는 각각 `pnpm build:web`, `pnpm build:api`를 사용합니다.

| 명령어 | 검증 범위 |
| --- | --- |
| `pnpm verify:web` | 웹 Lint, Typecheck, 프로덕션 빌드 |
| `pnpm verify:api` | Gradle 테스트와 API 빌드 |
| `pnpm verify:architecture` | 저장소 구조, 문서 링크 및 Git에서 추적하는 민감 파일 경로 |
| `pnpm verify:fast` | 아키텍처, 웹 Lint·Typecheck, API 테스트 |
| `pnpm verify` | 전체 Quality Gate |
| `pnpm test:harness` | 검증 스크립트 자체 테스트 |

API 테스트는 Docker Engine으로 독립적인 PostgreSQL·PostGIS와 Redis 컨테이너를 시작합니다. GitHub Actions는 Push와 Pull Request에서 Linux 러너로 `pnpm install --frozen-lockfile`과 `pnpm verify`를 실행합니다. [검증 기준](docs/engineering/quality-gates.md)

## AI Harness Engineering

[루트 AGENTS.md](AGENTS.md)는 저장소 작업 규칙과 문서 진입점을 제공합니다. 웹과 API 지침은 각 앱에서 적용합니다. Codex는 `.agents/skills/`에서 구현, 검증, 코드 리뷰와 명세 작성에 필요한 Skills를 찾습니다. 인증 정보가 필요 없는 OpenAI Docs MCP는 신뢰한 Codex 프로젝트에서 공식 문서를 조회하는 데 사용합니다.

GitHub Spec Kit v1.4.5는 Codex Skills와 PowerShell 스크립트를 사용합니다. 기능 개발 시 Codex 대화에서 `$speckit-specify` → `$speckit-plan` → `$speckit-tasks` → `$speckit-implement` 순으로 실행하고, 검증과 리뷰 결과를 확인한 뒤 사용자 승인을 받습니다. 작은 수정은 범위 확인, 수정, 관련 검증과 결과 보고로 진행합니다. [개발 워크플로 및 Spec Kit 명령](docs/engineering/workflow.md)

작업 유형별 문서는 [문서 색인](docs/README.md)에서, Codex 설정과 Skills는 [Harness 안내](docs/engineering/harness.md)에서 확인합니다. AI는 개발 과정에 사용하며 주차 가능성 예측은 관측 데이터와 별도로 정의할 계산 로직을 기반으로 설계합니다.

## 현재 진행 상태

STEP 1에서 모노레포, Next.js 시작 페이지, Spring Boot 애플리케이션과 Actuator 상태 확인 경로를 구성했습니다. STEP 2에서 명세 기반 워크플로, 로컬 검증과 GitHub Actions Quality Gate 정의를 추가했습니다. STEP 3에서 로컬 데이터 인프라, Flyway 초기 마이그레이션과 Testcontainers 통합 테스트를 구성했습니다. STEP 4에서 공공데이터 제공 범위와 서울 공개 샘플을 조사하고 서비스 요구사항, MVP 출시 조건과 첫 기능 명세를 작성했습니다. [데이터 소스](docs/research/parking-data-sources.md) · [MVP 범위](docs/requirements/mvp-scope.md)
