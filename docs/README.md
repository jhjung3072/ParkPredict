# ParkPredict 문서 색인

작업에 해당하는 문서부터 읽습니다. 세션의 출발점과 공통 작업 규칙은 [루트 작업 지침](../AGENTS.md)에서 확인합니다.

| 작업 | 읽을 문서 |
| --- | --- |
| 앱 실행과 개발 환경 준비 | [프로젝트 README](../README.md), [Windows 실행과 검증](engineering/runbook.md) |
| PostgreSQL·PostGIS, Redis 설정과 문제 해결 | [로컬 인프라](engineering/local-infrastructure.md) |
| 기능 명세, 구현 계획 또는 소규모 수정 | [개발 워크플로](engineering/workflow.md), [프로젝트 헌법](../.specify/memory/constitution.md) |
| 웹 또는 API 변경 | [웹 지침](../apps/web/AGENTS.md), [API 지침](../apps/api/AGENTS.md) 중 해당 영역 |
| 데이터 흐름과 앱 사이의 관계 | [아키텍처 개요](architecture/overview.md), [요청 흐름](architecture/request-flows.md), [백엔드와 계산](architecture/backend.md), [프론트엔드](architecture/frontend.md) |
| 기술별 책임과 대안 | [기술 선택과 비용](architecture/technology-decisions.md) |
| 저장 구조와 외부 연동 | [ERD·공간 검색](architecture/database.md), [수동 Import·온디맨드 현황](architecture/data-ingestion.md), [REST 계약](api/overview.md) |
| 공공 API와 지도 제공 범위 | [주차 데이터 소스](research/parking-data-sources.md), [데이터 타당성](research/data-feasibility.md), [카카오맵](research/kakao-maps.md), [벡터 지도](research/vector-maps.md) |
| 서비스 요구사항과 출시 조건 | [서비스 요구사항](requirements/product-requirements.md), [MVP 범위](requirements/mvp-scope.md) |
| 최종 구현·검증 범위와 남은 과제 | [개발 상태](engineering/roadmap.md), [최종 문서 수용 기준](../specs/017-final-documentation/spec.md) |
| 첫 기능 설계 | [수동 Import 명세](../specs/001-import-parking-basics/spec.md), [계획](../specs/001-import-parking-basics/plan.md), [작업 목록](../specs/001-import-parking-basics/tasks.md) |
| 공간 검색과 기본정보 조회 | [검색 명세](../specs/002-parking-spatial-search/spec.md), [REST 계약](../specs/002-parking-spatial-search/contracts/search.md), [검증 절차](../specs/002-parking-spatial-search/quickstart.md) |
| 서울 현황과 Redis | [현황 명세](../specs/006-realtime-parking-availability/spec.md), [REST 계약](../specs/006-realtime-parking-availability/contracts/availability.md), [캐시 ADR](adr/0010-seoul-availability-cache.md) |
| 한국교통안전공단과 다중 원천 | [명세](../specs/008-ts-parking-availability/spec.md), [연동 확인](../specs/008-ts-parking-availability/quickstart.md), [ADR](adr/0012-ts-availability.md) |
| 예상 주차 요금과 운영 시간 | [요금 명세](../specs/007-parking-fee-estimation/spec.md), [REST 계약](../specs/007-parking-fee-estimation/contracts/fees.md), [요금 ADR](adr/0011-parking-fee-estimation.md) |
| 설명 가능한 추천과 비교 | [추천 명세](../specs/009-parking-recommendation/spec.md), [REST 계약](../specs/009-parking-recommendation/contracts/recommendations.md), [추천 ADR](adr/0013-explainable-parking-recommendation.md) |
| Kafka 탐색 행동 기록 | [명세](../specs/010-kafka-interaction-events/spec.md), [운영 절차](engineering/kafka-interaction-events.md), [이벤트 ADR](adr/0014-kafka-interaction-events.md) |
| 지도 기반 탐색 활동 분석 | [명세](../specs/011-exploration-analytics/spec.md), [재현 및 집계 기준](engineering/exploration-analytics.md), [분석 ADR](adr/0015-exploration-analytics.md) |
| 서비스 관측과 분석 성능 | [명세](../specs/012-observability-performance/spec.md), [모니터링 및 재현](engineering/observability.md), [관측 ADR](adr/0016-local-observability-performance.md) |
| 풀스택 오류 추적 | [명세](../specs/013-sentry-error-tracing/spec.md), [Sentry 실행과 검증](engineering/sentry.md), [오류 추적 ADR](adr/0017-sentry-error-tracing.md) |
| 프론트엔드 탐색 UI | [시각 방향](design/visual-direction.md), [디자인 시스템](design/design-system.md), [인터랙션](design/interaction-guidelines.md), [기본 탐색](../specs/003-frontend-foundation/spec.md), [지도 탐색](../specs/004-interactive-parking-map/spec.md) |
| 디자인 스킬과 브라우저 검토 | [디자인 품질 검토](design/review-workflow.md), [제품 문맥](../PRODUCT.md), [디자인 문맥](../DESIGN.md) |
| Storybook과 시각 회귀 | [카탈로그와 기준선 승인](design/storybook.md), [명세](../specs/016-storybook-visual/spec.md), [ADR](adr/0019-storybook-visual.md) |
| Codex, Skills 또는 MCP 설정 | [AI Harness](engineering/harness.md) |
| 실행할 검사와 완료 기준 | [Quality Gate](engineering/quality-gates.md) |
| GitHub Actions, 격리된 통합 검증과 Sentry 업로드 | [CI 실행 지침](engineering/ci.md), [통합 검증 명세](../specs/014-integration-ci/spec.md), [CI ADR](adr/0018-integration-ci.md) |
| 웹의 상태와 API 연동 결정 | [탐색 웹 ADR](adr/0007-web-explorer-state-and-contract.md) |
| 구조적 결정 검토 | [모노레포](adr/0001-monorepo.md), [모듈러 모놀리스](adr/0002-modular-monolith.md), [AI Harness](adr/0003-ai-harness.md), [데이터 인프라](adr/0004-data-infrastructure.md), [수동 Import·온디맨드 현황](adr/0005-on-demand-parking-data.md), [공간 검색](adr/0006-postgis-querydsl-search.md) |
