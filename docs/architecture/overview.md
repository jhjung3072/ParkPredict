# 시스템 아키텍처

## 현재 구현

| 경로 | 역할과 적용 기술 |
| --- | --- |
| `apps/web` | Next.js 16.4.6 App Router의 시작 화면. React 19.3.0, TypeScript 5, Turbopack, Tailwind CSS 4.3.3, ESLint 9 |
| `apps/api` | Java 25와 Spring Boot 4.2.0의 단일 애플리케이션. Spring MVC, Bean Validation, Actuator, JUnit과 Gradle Wrapper 9.9.2 |
| 루트 | Node.js 24, pnpm 10.33.4, pnpm Workspace와 공통 lockfile. `apps/web`과 향후 `packages/*`의 JS 패키지가 워크스페이스 대상 |
| 개발 도구 | 공통 `scripts/`, `.agents/skills/`, `.specify/`, `.codex/` 및 GitHub Actions 검증 정의 |

로컬에서는 `pnpm dev`가 포트 3000의 웹과 포트 8080의 API를 함께 실행합니다. API의 Actuator는 `/actuator/health`를 제공합니다. 시작 화면과 API는 각각 독립적으로 동작하며, 현재 앱 코드에는 웹에서 호출하는 주차 API와 영속 데이터 저장소가 없습니다.

## 목표 구조와 데이터 흐름

```mermaid
flowchart LR
    Source[공공데이터 제공처] --> Collect[API 수집 모듈]
    Collect --> Store[(PostgreSQL 및 PostGIS 후보)]
    Store --> Search[API 조회 및 추천 모듈]
    Search --> Web[Next.js 지도 및 검색 화면]
```

공공데이터 출처와 갱신 주기를 검증한 뒤 식별자와 기준 시각을 보존해 정규화합니다. 위치, 요금, 가능한 경우 관측 이력을 저장하고, API가 검색·요금·혼잡도 조회와 추천의 계약을 제공합니다. 웹은 API 응답에서 관측값과 추정값을 구분해 표시합니다. 실제 제공 범위에 맞춰 명세에서 표현과 실패 상태를 정합니다.

PostgreSQL·PostGIS는 영속 데이터와 공간 검색의 후보이며 Docker Compose는 추후 로컬 인프라 후보입니다. Redis, Kafka 및 추가 인프라는 사용 사례와 운영 비용이 확인될 때 도입을 결정합니다. 저장소와 API 모듈 경계의 선택 근거는 [모노레포 ADR](../adr/0001-monorepo.md)과 [모듈러 모놀리스 ADR](../adr/0002-modular-monolith.md)에 있습니다.
