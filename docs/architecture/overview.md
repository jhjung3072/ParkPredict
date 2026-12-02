# 시스템 아키텍처

ParkPredict는 Windows 로컬에서 실행하는 모노레포다. Next.js 웹과 단일 Spring Boot API를 두고 PostgreSQL·PostGIS, Redis, Kafka KRaft를 Docker Compose로 시작한다.

```mermaid
flowchart LR
    B["Browser · React 탐색과 분석"] --> W["Next.js App Router · BFF"]
    B --> M["MapLibre GL JS · OpenFreeMap / Kakao Maps"]
    W --> A["Spring MVC · Java 25 단일 API"]
    A --> P["PostgreSQL · PostGIS · Flyway"]
    A --> R["Redis · 현황 스냅샷"]
    A --> E["서울 · 교통안전공단 · Kakao Local"]
    A --> K["Kafka KRaft · 탐색 Topic"]
    K --> C["같은 API 프로세스의 Consumer"]
    C --> P
    I["개발자 수동 Import"] --> N["전국 표준 원천"]
    I --> P
    A --> O["Actuator · Micrometer"]
    O --> G["Prometheus → Grafana"]
    B -.-> S["선택형 Sentry"]
    W -.-> S
    A -.-> S
```

최초 HTML의 테마는 서버 컴포넌트가 쿠키에서 결정한다. 클라이언트 작업공간이 URL, TanStack Query, Zustand를 연결하고 MapLibre를 기본으로 마운트한다. Kakao는 선택할 때 로드한다. 가상 목록, 지도, 상세 시트는 시설 UUID를 공유한다. API Route Handler는 생성 OpenAPI 계약과 고정 업스트림을 사용한다. [웹 구조](frontend.md)

Spring MVC는 검색, 장소, 요금, 현황, 추천 및 분석을 제공한다. Querydsl과 PostGIS가 공간 조회를 담당하고 Redis는 외부 현황 갱신을 묶는다. 확정 탐색 행동의 Kafka 처리와 PostgreSQL 집계는 별도 경로를 사용한다. 카탈로그 Import의 게시 트랜잭션은 PostgreSQL에서 완료된다. [API 모듈](backend.md) · [ERD](database.md) · [요청 흐름](request-flows.md)

Actuator의 Core Health는 필수 의존성 상태를 확인한다. Prometheus와 Grafana는 관리 포트를 통해 관측한다. `X-Request-ID`는 한 HTTP 요청을 웹·API 로그와 연결하고 Sentry trace는 여러 span의 부모·자식 관계를 표현한다. [관측성](../engineering/observability.md) · [Sentry 검증 범위](../engineering/sentry.md)

## 개발 및 검증

Spec Kit·Agent Skills·MCP는 Codex의 개발 문맥을 제공한다. Hallmark·Impeccable은 디자인 검토에, Storybook·Vitest·axe와 Playwright는 컴포넌트와 브라우저 검사에 쓴다. 실제 데이터 계층의 계약은 Testcontainers와 격리 스택에서 검증하며 두 Quality Gate를 GitHub Actions에서 실행한다. [개발 흐름 다이어그램](../engineering/harness.md) · [CI 결과](../engineering/ci.md)
