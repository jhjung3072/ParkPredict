# 시스템 아키텍처

## 현재 구현

| 경로 | 역할과 적용 기술 |
| --- | --- |
| `apps/web` | Next.js 16.4.6 App Router의 시작 화면. React 19.3.0, TypeScript 5, Turbopack, Tailwind CSS 4.3.3, ESLint 9 |
| `apps/api` | Java 25와 Spring Boot 4.2.0의 단일 애플리케이션. Spring MVC, Bean Validation, Actuator, JUnit과 Gradle Wrapper 9.9.2 |
| 루트 | Node.js 24, pnpm 10.33.4, pnpm Workspace와 공통 lockfile. `apps/web`과 향후 `packages/*`의 JS 패키지가 워크스페이스 대상 |
| 개발 도구 | 공통 `scripts/`, `.agents/skills/`, `.specify/`, `.codex/` 및 GitHub Actions 검증 정의 |
| 로컬 데이터 인프라 | Docker Compose의 PostgreSQL 18·PostGIS 3.7과 Redis 8. API는 JPA·Hibernate Spatial, Flyway, Lettuce로 연동하며 테스트는 Testcontainers로 실행 |

로컬에서는 인프라를 시작한 뒤 `pnpm dev`로 포트 3000의 웹과 포트 8080의 API를 함께 실행합니다. API의 `/actuator/health`는 연결 상태를 반영합니다. Flyway는 `parkpredict` 스키마의 변경 이력을 관리하며 `public`의 PostGIS 확장을 확인합니다. [로컬 인프라](../engineering/local-infrastructure.md)

## 목표 구조와 데이터 흐름

```mermaid
flowchart LR
    Source[공공데이터 제공처] --> Collect[API 수집 모듈]
    Collect --> Store[(PostgreSQL 및 PostGIS)]
    Store --> Search[API 조회 및 추천 모듈]
    Search --> Web[Next.js 지도 및 검색 화면]
```

공공데이터 출처와 갱신 주기를 검증한 뒤 식별자와 기준 시각을 보존해 정규화합니다. 위치, 요금, 가능한 경우 관측 이력을 저장하고, API가 검색·요금·혼잡도 조회와 추천의 계약을 제공합니다. 웹은 API 응답에서 관측값과 추정값을 구분해 표시합니다. 실제 제공 범위에 맞춰 명세에서 표현과 실패 상태를 정합니다.

PostgreSQL·PostGIS는 영속 데이터와 공간 검색을 담당합니다. Redis의 실제 캐시 용도와 데이터 만료 정책은 해당 기능에서 정의합니다. 저장소와 API 모듈 경계의 선택 근거는 [모노레포 ADR](../adr/0001-monorepo.md), [모듈러 모놀리스 ADR](../adr/0002-modular-monolith.md), [데이터 인프라 ADR](../adr/0004-data-infrastructure.md)에 있습니다.

## 공간과 시간 기준

- 위치는 WGS84(EPSG:4326)를 사용하고 `ST_MakePoint(경도, 위도)` 순서로 생성합니다.
- 미터 단위 거리와 반경은 `geography` 또는 미터 단위의 적절한 투영 좌표계로 계산합니다. 예를 들어 `ST_DWithin(a::geography, b::geography, 100)`은 100m 반경을 의미합니다. SRID 4326의 `geometry` 연산 단위는 도입니다.
- 시스템 시점은 UTC를 기준으로 처리하고 PostgreSQL의 `timestamptz`와 Java `Instant`를 사용합니다. 사용자에게 표시하는 시각은 `Asia/Seoul`로 변환합니다.
