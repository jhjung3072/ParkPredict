# 기술 선택과 비용

버전의 기준은 [웹 패키지](../../apps/web/package.json), [pnpm 잠금 파일](../../pnpm-lock.yaml), [Gradle](../../apps/api/build.gradle.kts), [Compose](../../compose.yaml)다. 아래 대안은 ADR에 기록된 대안과 현재 설계를 해석하기 위한 비교를 포함한다.

| 문제 | 선택과 적용 | 대안과 비용 |
| --- | --- | --- |
| 검색 공유, 원격 캐시와 빠른 화면 선택 | Next.js App Router의 서버 초기 테마와 Same-Origin BFF, React·TypeScript, URL·TanStack Query·Zustand의 상태 소유권, 생성 OpenAPI 타입과 Zod | SPA가 API를 직접 호출하면 프록시 홉은 줄지만 서버 경계와 공개 계약에 대한 책임이 달라진다. 현 구조는 취소·업스트림 오류도 검증한다. [웹 ADR](../adr/0007-web-explorer-state-and-contract.md) |
| 지도 시각화와 긴 목록 | MapLibre와 OpenFreeMap 기본 지도, 선택형 Kakao Maps, UUID 레이어, TanStack Virtual | 엔진 하나면 전환 비용은 감소한다. 벡터 스타일 제어와 Kakao 사용 경로를 함께 제공하면서 두 엔진의 폐기와 좌표 동기화를 검증한다. [지도 ADR](../adr/0009-vector-map-styling.md) |
| 다크·라이트와 키보드 지원 | Tailwind CSS 4, shadcn/ui 기반 컴포넌트와 Radix 포털, 의미 토큰 | 화면별 개별 CSS만 쓰는 구성과 비교하면 토큰과 공통 상호작용의 변경 범위를 관리해야 한다. [디자인 기준](../design/design-system.md) |
| 일관된 카탈로그와 공간 필터 | Java·Spring MVC 모듈러 모놀리스, Spring Data JPA·Querydsl, PostGIS·Flyway | 서비스 분리는 배포 독립성을 주고 운영면을 늘린다. 공간 DB는 GiST·표현식 인덱스와 Import 쓰기 비용을 함께 관리한다. [서버 ADR](../adr/0002-modular-monolith.md) · [PostGIS ADR](../adr/0006-postgis-querydsl-search.md) |
| 외부 현황 갱신 경쟁 | Spring Data Redis·Lettuce로 스냅샷·잠금·실패 쿨다운을 공유 | JVM 캐시만 두면 인스턴스 간 중복 요청을 합치기 어렵다. Redis 장애 시 원천 호출 대신 상태를 표시한다. [캐시 ADR](../adr/0010-seoul-availability-cache.md) |
| 행동 기록과 조회의 독립성 | Spring Kafka와 PostgreSQL 멱등 저장, 실제 시설 관계의 사전 계산 | 단순 동기 DB 쓰기는 구조를 줄이지만 전송·소비 검증을 별도로 할 수 없다. Kafka는 파티션·Lag·재처리 운영이 필요하고 사전 관계는 쓰기 비용을 더한다. [이벤트 ADR](../adr/0014-kafka-interaction-events.md) · [분석 ADR](../adr/0015-exploration-analytics.md) |
| 로컬 재현과 진단 | Docker Compose, Actuator·Micrometer, Prometheus·Grafana, 선택형 Sentry | 컨테이너와 관측에 자원 비용이 따른다. Sentry는 샘플링과 데이터 제거 및 번들 비용을 관리한다. [관측 ADR](../adr/0016-local-observability-performance.md) · [추적 ADR](../adr/0017-sentry-error-tracing.md) |
| API·UI 회귀의 재현 | JUnit·Testcontainers, Vitest·React Testing Library·MSW, Playwright·axe, Storybook과 고정 Linux 시각 비교, GitHub Actions | Fixture는 빠르고 안정적이며 실제 외부 서비스와 브로커의 동작을 대신하지 않는다. 실제 통합과 기준선 변경 승인을 별도로 수행한다. [통합 CI ADR](../adr/0018-integration-ci.md) · [시각 검증 ADR](../adr/0019-storybook-visual.md) |

Codex·Spec Kit·Agent Skills·MCP, Hallmark·Impeccable은 개발과 리뷰에 사용한다. 적용 결과는 같은 검증 명령과 개발자 검토를 거친다. [AI Harness](../engineering/harness.md)
