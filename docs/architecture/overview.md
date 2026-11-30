# 시스템 아키텍처

ParkPredict는 **실시간 주차 정보 및 맞춤형 주차장 추천 플랫폼**입니다. 목적지 주변 주차장의 실시간 주차 현황, 예상 주차 요금, 거리 및 운영 정보를 종합하여 사용자에게 적합한 주차장을 추천하는 지도 기반 웹 서비스입니다.

## 기술 적용 현황

| 구분 | 현재 저장소에 적용 | 기능 단계에서 적용 예정 |
| --- | --- | --- |
| 웹 | Next.js 16.4.6 App Router, React 19.3.0, TypeScript 5, Tailwind CSS 4.3.3, Turbopack, shadcn/ui 기반 UI, TanStack Query, Zustand, Zod, 타입 안전한 OpenAPI Client, MapLibre GL JS, OpenFreeMap, Kakao Maps JavaScript SDK, TanStack Virtual, 추천 지도 레이어와 탐색 분석 화면 | |
| API | Java 25, Spring Boot 4.2.0, Spring MVC, Bean Validation, Actuator, Micrometer, Spring Data JPA, Hibernate Spatial, Flyway, Spring Data Redis·Lettuce, Gradle Wrapper 9.9.2, Querydsl JPA, springdoc OpenAPI, Spring Kafka 4.2.0, 탐색 분석 집계 | |
| 인프라 | PostgreSQL 18.7·PostGIS 3.7.0, Redis 8.12.0, Kafka 4.4.0 단일 KRaft 브로커, Docker Compose, GitHub Actions 정의, 선택형 Prometheus·Grafana | 운영 관측 확장 |
| 테스트·개발 | JUnit, Testcontainers, Vitest, React Testing Library, MSW, Playwright·axe, Node.js 24, pnpm 10.33.4, AI Harness, Agent Skills, Spec Kit 1.4.5, MCP 설정 | 지도 인터랙션 검증 |

현재 전국 기본정보 수동 Import, 공간 검색·시설 상세, 벡터 관제 지도와 카카오 목적지 검색, 명시적 현황·캐시, 전국 시간제 예상 요금·운영 시간과 설명 가능한 추천·비교를 제공합니다. [프론트엔드](frontend.md) · [수동 Import와 현황](data-ingestion.md) · [API 계약](../api/overview.md)

탐색 이벤트가 Kafka를 거쳐 PostgreSQL에 저장되며 웹 분석에서 조회할 수 있습니다. 로컬 관측 프로필에서는 API 관리 포트의 메트릭을 Prometheus가 수집하고 Grafana에서 조회합니다. [탐색 활동 분석](../engineering/exploration-analytics.md) · [로컬 관측성](../engineering/observability.md)

## 운영과 데이터 흐름

```mermaid
flowchart LR
    Browser[사용자 브라우저] --> Web[Next.js 웹]
    Web --> API[Spring Boot API]
    Browser -->|MapLibre 벡터 지도| Tiles[OpenFreeMap]
    Browser -->|일반지도 선택| Maps[Kakao 지도 SDK]
    API -->|실시간 장소 검색| Places[Kakao Local API]
    API --> DB[(PostgreSQL과 PostGIS)]
    API --> Cache[(Redis 최신 스냅샷)]
    API -->|명시 현황 요청 및 유효 캐시 없음| Seoul[서울 OA-21709]
    Dev[개발자 수동 명령] --> Import[같은 API 코드의 일회성 Import]
    Import --> Nationwide[전국 표준 API]
    Import --> DB
```

1. 앱은 로컬에서 필요할 때 실행합니다. 웹/API 기동, 종료 중, 사용자가 조작하지 않는 시간에는 주차 원천 호출을 발생시키는 작업이 없습니다.
2. 일반 검색과 상세는 PostgreSQL의 마지막 완전 Import 결과를 사용합니다. 공간 검색과 확정된 요금 계산 결과를 화면에 전달합니다.
3. 사용자가 현황을 명시적으로 요청하면 API가 검증된 시설을 선별하고 Redis 스냅샷을 확인합니다. 캐시를 사용할 수 없는 경우에만 한 번의 원천 스냅샷 요청을 공유합니다.
4. 추천은 거리, 예상 요금, 예정 구간 운영 여부와 요청 시점의 관측을 조합합니다. 사용자에게 관측과 계산의 기준 시각을 각각 표시합니다.
5. 개발자가 명시적으로 실행하는 Import는 사용자 검색과 독립적으로 시작하고, 전체 범위 검사 후 결과를 반영한 뒤 종료합니다.

분석 API는 명시적인 탐색 행동을 Kafka에 발행하고, 소비자는 승인된 이벤트를 PostgreSQL에 멱등 저장합니다. 핵심 사용자 응답과 수동 Import는 이 처리 흐름과 독립적입니다. [Kafka ADR](../adr/0014-kafka-interaction-events.md)

현재 범위에서 제외하는 기술과 기능은 상시 서버·전용 워커, Scheduler, Spring Batch, SSE 및 과거 주차 현황 저장·예측입니다. 서비스에는 AI나 LLM을 사용하지 않습니다. [운영 모델 ADR](../adr/0005-on-demand-parking-data.md)

## 공간과 시간 기준

- 확인된 원천 좌표는 WGS84(EPSG:4326)로 정규화하고 `경도, 위도` 순서로 다룹니다. 영역 검색은 geometry, 미터 반경과 거리 계산은 geography를 사용합니다. 사용자는 결과를 직선거리로 확인합니다. [데이터베이스와 공간 검색](database.md)
- 수집 시간·응답 수신·캐시 저장 같은 시스템 시점은 UTC로 기록합니다. 출처의 행 기준일과 운영요일은 지역 달력 기준을 유지합니다. 도착·주차 시간과 사용자 표시는 `Asia/Seoul`을 기준으로 해석하고 관측 시각의 원천 시간대도 검증합니다.

[백엔드](backend.md) · [프론트엔드](frontend.md) · [수동 Import와 온디맨드 현황](data-ingestion.md) · [REST 계약](../api/overview.md)
