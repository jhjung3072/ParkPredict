# ParkPredict

**실시간 주차 정보 및 맞춤형 주차장 추천 플랫폼**

목적지 주변 주차장의 실시간 주차 현황, 예상 주차 요금, 거리 및 운영 정보를 종합하여 사용자에게 적합한 주차장을 추천하는 지도 기반 웹 서비스.

로컬 Windows에서 필요할 때 실행하는 풀스택 포트폴리오입니다. 전국 기본정보는 개발자가 명시적으로 Import하고 서울 현황은 사용자 요청에 따라 조회합니다. [시스템 아키텍처](docs/architecture/overview.md)

## 현재 기능과 후속 개발

- MapLibre·Kakao 지도에서 전국 주차장 기본정보와 공간 검색을 제공
- 서울시와 한국교통안전공단의 연동 시설을 명시적으로 조회하고, 검증된 가용면과 원천 보고 잔여면을 구분해 표시
- 도착 시각과 체류 시간을 확정해 예상 요금을 지도·목록·상세에서 확인하고, 시설별 시간제 계산 근거와 계단형 그래프를 탐색
- 목적지 반경과 예정 조건에서 거리·예상 요금·검증된 최신 현황을 기준으로 추천하고, 최대 3개 시설을 비교

## 기술 스택

| 구분 | 적용 기술 |
| --- | --- |
| 워크스페이스 | Node.js 24 LTS, pnpm 10, pnpm Workspace |
| 웹 | Next.js 16 App Router, React 19, TypeScript, Turbopack, Tailwind CSS 4, ESLint |
| API | Java 25 LTS, Spring Boot 4, Spring MVC, Actuator, Bean Validation, Spring Data JPA·Redis, Hibernate Spatial, Flyway, Spring Kafka, JUnit, Testcontainers |
| 로컬 인프라 | Docker Compose V2, PostgreSQL 18, PostGIS 3.7, Redis 8, Kafka 4.4 |

API는 OpenFeign Querydsl과 springdoc OpenAPI를 사용합니다. 웹 탐색은 shadcn/ui 기반 컴포넌트, Lucide, TanStack Query, Zustand, Zod, MapLibre GL JS, Kakao Maps Web SDK와 TanStack Virtual을 사용합니다. [기술 적용 현황](docs/architecture/overview.md#기술-적용-현황)

Apache Kafka는 명시적인 주차장 탐색 행동을 받아 PostgreSQL 분석 원본을 생성합니다. 로컬 수동 Import는 PostgreSQL·PostGIS에서 독립적으로 실행합니다. [Kafka 운영 절차](docs/engineering/kafka-interaction-events.md)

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
├── compose.yaml             # 로컬 PostgreSQL·PostGIS, Redis, Kafka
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

Gradle은 저장소의 Wrapper를 사용합니다. `pnpm dev:web`으로 탐색 화면을 실행할 수 있으며 실제 목록과 상세는 Spring Boot와 PostgreSQL을 사용합니다.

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

웹은 `PARKPREDICT_API_ORIGIN`의 서버 설정으로 Same-Origin API를 사용합니다. 기본값은 `http://127.0.0.1:8080`입니다. 브라우저에서 이름·주소, 복합 필터와 커서 목록을 탐색하고 시설을 선택해 상세를 확인할 수 있습니다. 모바일은 지도를 먼저 열며 목록과 상세 시트에서 같은 시설을 선택할 수 있습니다. [프론트엔드](docs/architecture/frontend.md)

### 전국 주차장 기본정보 갱신

공공데이터포털에서 전국주차장정보표준데이터 활용 승인을 받고 루트 `.env`에 `PUBLIC_DATA_SERVICE_KEY`를 설정합니다. 저장소 루트에서 PostgreSQL을 시작하고 Import를 실행합니다. Redis와 웹·API 서버는 Import에 필요하지 않습니다. [전국주차장정보표준데이터](https://www.data.go.kr/data/15012896/standard.do)

```sh
docker compose up --wait --wait-timeout 180 postgres
pnpm data:import
```

성공하면 `IMPORT_RESULT`에서 `SUCCEEDED`와 신규·갱신·유지 건수를 확인할 수 있습니다. 공식 제공 표준에서 확인한 WGS84 점을 검색에 사용하고, 누락·무효 좌표는 상태로 구분합니다. [Import 검증 절차](specs/001-import-parking-basics/quickstart.md)

### 주차 현황

공단 서비스 승인이 있는 포털 키로 `pnpm data:link:ts`를 실행하면 시군구별 시설 연결 후보를 확인할 수 있습니다. 승인된 후보는 명시적으로 적용합니다. 공단 값은 관측 시각이 확인되지 않은 보고 잔여면입니다. [공단 연결 절차](specs/008-ts-parking-availability/quickstart.md)

검색 결과의 **주차 현황 조회**를 눌러 현재 범위의 연동 여부와 원천 갱신 시각을 확인합니다. 실제 현황은 검증 연결이 있는 서울시 시영주차장에 한정합니다. 공식 목록과 현황 API의 HTTPS 경로가 확인되면 `pnpm data:link:seoul`로 후보를 검토하고 `--apply`를 붙여 검증된 연결을 기록합니다. 현재 공식 명세는 HTTP를 안내하므로 승인 키 검증은 보류 상태입니다. [실행·검증 절차](specs/006-realtime-parking-availability/quickstart.md)

### 주차장 검색 API

API 실행 후 `GET /api/v1/parking-lots`에서 기본 목록, `/map`에서 지도 영역, `/nearby`에서 미터 반경, `/{id}`에서 시설 상세를 조회합니다. Swagger UI는 `http://localhost:8080/swagger-ui/index.html`, OpenAPI JSON은 `http://localhost:8080/v3/api-docs`에서 확인합니다. [검색 계약](specs/002-parking-spatial-search/contracts/search.md)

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
| `pnpm test:web` | Vitest, React Testing Library, MSW 및 프록시 통합 검증 |
| `pnpm test:e2e` | 합성 응답 기반 Chromium 흐름과 axe 접근성 |
| `pnpm test:e2e:live` | 현재 전국 기본정보로 실제 웹·API 연동을 확인 |
| `pnpm api:types:check` | 저장한 OpenAPI와 생성 타입 비교 |
| `pnpm verify:api` | Gradle 테스트와 API 빌드 |
| `pnpm verify:architecture` | 저장소 구조, 문서 링크 및 Git에서 추적하는 민감 파일 경로 |
| `pnpm verify:fast` | 아키텍처, 웹 Lint·Typecheck, API 테스트 |
| `pnpm verify` | 전체 Quality Gate |
| `pnpm test:harness` | 검증 스크립트 자체 테스트 |

Chromium은 `pnpm --filter web exec playwright install chromium`으로 설치합니다. `pnpm test:e2e`는 테스트 전용 개발 서버를 시작합니다. 이미 실행 중인 웹에 연결하려면 `PARKPREDICT_E2E_URL`을 설정합니다. 실제 데이터 검증은 DB와 양쪽 앱을 실행한 뒤, 기본 웹 주소가 다르면 `PARKPREDICT_WEB_URL`을 설정하고 `pnpm test:e2e:live`를 실행합니다. [검증 기준](docs/engineering/quality-gates.md)

API 테스트는 Docker Engine으로 독립 PostgreSQL·PostGIS, Redis 및 Kafka를 시작합니다. GitHub Actions는 Linux에서 전체 Gate와 합성 E2E를 실행합니다.

## AI Harness Engineering

[루트 AGENTS.md](AGENTS.md)는 저장소 작업 규칙과 문서 진입점을 제공합니다. 웹과 API 지침은 각 앱에서 적용합니다. Codex는 `.agents/skills/`에서 구현, 검증, 코드 리뷰와 명세 작성에 필요한 Skills를 찾습니다. 인증 정보가 필요 없는 OpenAI Docs MCP는 신뢰한 Codex 프로젝트에서 공식 문서를 조회하는 데 사용합니다.

GitHub Spec Kit v1.4.5는 Codex Skills와 PowerShell 스크립트를 사용합니다. 기능 개발 시 Codex 대화에서 `$speckit-specify` → `$speckit-plan` → `$speckit-tasks` → `$speckit-implement` 순으로 실행하고, 검증과 리뷰 결과를 확인한 뒤 사용자 승인을 받습니다. 작은 수정은 범위 확인, 수정, 관련 검증과 결과 보고로 진행합니다. [개발 워크플로 및 Spec Kit 명령](docs/engineering/workflow.md)

작업 유형별 문서는 [문서 색인](docs/README.md)에서, Codex 설정과 Skills는 [Harness 안내](docs/engineering/harness.md)에서 확인합니다. AI는 개발 도구로 사용하며 서비스 추천은 확인된 데이터에 대한 규칙과 사용자 선호를 적용합니다.

## 현재 진행 상태

STEP 1에서 모노레포, Next.js 시작 페이지, Spring Boot 애플리케이션과 Actuator 상태 확인 경로를 구성했습니다. STEP 2에서 명세 기반 워크플로, 로컬 검증과 GitHub Actions Quality Gate 정의를 추가했습니다. STEP 3에서 로컬 데이터 인프라, Flyway 초기 마이그레이션과 Testcontainers 통합 테스트를 구성했습니다. STEP 4에서 공공데이터 제공 범위와 서울 공개 샘플을 조사하고 서비스 요구사항, MVP 출시 조건과 첫 기능 명세를 작성했습니다. [데이터 소스](docs/research/parking-data-sources.md) · [MVP 범위](docs/requirements/mvp-scope.md)

STEP 5에서 수동 Import와 온디맨드 현황을 기준으로 요구사항·구조·계약을 개정하고 첫 Import의 구현 계획을 준비했습니다. [MVP 출시 조건](docs/requirements/mvp-scope.md) · [첫 기능 계획](specs/001-import-parking-basics/plan.md)

STEP 6에서는 명시적 전국 기본정보 Import, 영속 데이터 제약, 원자적 게시와 실패 검증을 구현했습니다. [Import와 현황 흐름](docs/architecture/data-ingestion.md)

STEP 7에서는 공식 원천 좌표를 근거로 위치를 게시하고 PostGIS 공간 검색, Querydsl 복합 필터, 목록·상세 및 OpenAPI 계약을 구현했습니다. [공간 검색 기능](specs/002-parking-spatial-search/spec.md)

STEP 8에서는 검색·필터·커서 목록·시설 상세를 관제형 웹에 연결했습니다. 다크·라이트, 가변 패널, 모바일 상세 시트와 지도 연결 영역을 제공합니다. [웹 탐색 기능](specs/003-frontend-foundation/spec.md)

STEP 9에서는 실제 카카오맵, 지도 영역 검색, 목적지와 반경 조회, 마커·목록 동기화를 추가했습니다. `pnpm dev:web`과 `pnpm build:web`은 루트 `.env`의 `KAKAO_JS_KEY`를 Next.js 공개 설정으로 전달합니다. `KAKAO_REST_API_KEY`는 `pnpm dev:api`가 시작한 Spring에만 전달됩니다. 실제 개발 서버 주소와 무료 적용 상태는 카카오 앱 설정에서 확인합니다. [지도 실행과 검증](specs/004-interactive-parking-map/quickstart.md) · [카카오맵 이용 조건](docs/research/kakao-maps.md)

STEP 9-1의 기본 지도는 MapLibre 및 OpenFreeMap입니다. Fiord 기반 ParkPredict Dark, Positron 기반 ParkPredict Light와 선택형 Kakao Standard를 제공합니다. MapLibre의 주차장 GeoJSON, 클러스터와 2D/3D는 기존 PostGIS 카탈로그를 사용합니다. 지도 스타일과 앱 테마는 쿠키로 복원하며 카카오 검색에서 선택한 장소는 현재 탐색에서만 표시합니다. [벡터 지도 기능](specs/005-vector-map-styling/spec.md) · [데이터와 출처](docs/research/vector-maps.md)

STEP 10은 일괄 주차 현황 조회, 시설 검증 연결, Redis 스냅샷과 장애 격리, 지도·목록·상세의 상태 표시를 추가했습니다. 실제 서울시 승인 호출과 시설 등록은 공식 HTTPS 경로 확인이 필요합니다. [시설 연결과 캐시](docs/architecture/data-ingestion.md) · [검증 상태](specs/006-realtime-parking-availability/tasks.md)
