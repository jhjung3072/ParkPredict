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
| API | Java 25 LTS, Spring Boot 4, Spring MVC, Actuator, Bean Validation, Gradle Wrapper와 Kotlin DSL, JUnit |

향후 웹에 shadcn/ui, TanStack Query, Zustand, Kakao Maps SDK, Recharts, Sentry, Vitest, React Testing Library, Playwright를 적용할 예정입니다. API는 모듈러 모놀리스로 발전시키고 Spring Data JPA, Querydsl, Spring Security, Spring Batch, Flyway, OpenAPI/Swagger, Testcontainers를 단계적으로 추가할 예정입니다. 인프라 도입 후보는 PostgreSQL, PostGIS, Redis, Kafka, Docker Compose, Nginx, GitHub Actions, Prometheus, Grafana입니다.

## 모노레포 구조

```text
ParkPredict/
├── apps/
│   ├── web/                 # Next.js 앱
│   └── api/                 # Spring Boot 앱과 Gradle Wrapper
├── packages/                # 공유 JavaScript·TypeScript 패키지
├── infra/                   # 인프라 구성
├── docs/
│   ├── architecture/
│   ├── requirements/
│   ├── adr/
│   └── api/
├── scripts/                 # 개발 및 검증 스크립트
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

Gradle은 저장소의 Wrapper를 사용합니다. 현재 앱은 Docker, 데이터베이스 및 외부 API 키 없이 실행할 수 있습니다.

## 로컬 실행

Windows, macOS, Linux에서 저장소 루트를 열고 의존성을 설치한 뒤 두 개발 서버를 함께 시작합니다.

```sh
pnpm install
pnpm dev
```

웹은 `http://localhost:3000`에서 열고, API는 `http://localhost:8080/actuator/health`에서 `{"status":"UP"}` 응답을 확인합니다. 콘솔 로그에는 `[web]`과 `[api]`가 표시됩니다. 한 서버가 종료되면 다른 서버도 함께 종료됩니다. 두 서버를 정지하려면 `Ctrl+C`를 누릅니다.

개별 서버를 시작할 때는 다음 명령을 사용합니다.

```sh
pnpm dev:web
pnpm dev:api
```

API 명령은 `apps/api`에서 Windows의 `gradlew.bat` 또는 macOS·Linux의 `gradlew`를 실행합니다.

## 검증

저장소 루트에서 웹과 API를 순서대로 빌드하고 개별 검사를 실행할 수 있습니다.

```sh
pnpm build
pnpm test:api
pnpm lint:web
pnpm typecheck:web
```

웹 또는 API만 빌드할 때는 각각 `pnpm build:web`, `pnpm build:api`를 사용합니다.

## AI Harness Engineering 적용 계획

AI는 개발 과정에 사용합니다. `AGENTS.md`에 저장소 작업 규칙을 정리하고 GitHub Spec Kit으로 요구사항·명세·구현 작업을 연결할 예정입니다. Agent Skills와 MCP로 반복 작업에 필요한 도구를 연결하고, 테스트 결과와 코드 검토를 다음 작업에 반영하는 피드백 루프를 구성할 계획입니다. 명세와 중요한 변경 사항은 사람이 검토합니다. 서비스는 주차 가능성 예측에 AI나 LLM을 사용하지 않는 방향으로 설계합니다.

## 현재 진행 상태

STEP 1에서 모노레포, Next.js 시작 페이지, Spring Boot 애플리케이션과 Actuator 상태 확인 경로를 구성했습니다. 주차 기능의 구현은 공공데이터 API의 제공 범위, 갱신 주기, 과거 데이터 수집 가능 여부를 확인한 뒤 진행합니다.
