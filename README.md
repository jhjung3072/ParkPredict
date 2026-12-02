# ParkPredict

[![Quality Gate](https://github.com/jhjung3072/ParkPredict/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/jhjung3072/ParkPredict/actions/workflows/ci.yml)

**지도 기반 주차장 탐색 및 맞춤형 추천 플랫폼**. 목적지 주변에서 주차장을 찾고, 예정 요금·운영 시간·확인 가능한 현황을 비교하는 개인 프로젝트입니다.

지도·목록·상세를 한 작업공간에서 동기화합니다. Windows 로컬 생산 빌드의 360×800 Chromium에서 첫 화면 지도 높이를 **16.4%에서 60.8%로** 늘렸고, **Storybook 27개와 승인 시각 비교 17개**로 UI를 검증했습니다.

![서울 목적지 반경에서 선택한 주차장과 추천 순위, 근거, 예상 요금을 함께 보여 주는 ParkPredict 화면](docs/assets/service/recommendation.webp)

## 주요 기능

| 사용자 작업 | 제공하는 기능 |
| --- | --- |
| 가까운 시설 찾기 | 지도 영역·목적지 반경·이름과 주소 검색, 필터와 커서 목록 |
| 주차 조건 비교 | 체류 시간별 예상 요금, 운영 여부와 최대 세 시설 비교. 추천은 거리·요금·운영 조건과 사용자 선호를 반영하는 규칙 기반 평가 |
| 요청 시 현황 확인 | 연결된 시설의 서울 관측과 교통안전공단 보고값을 출처·시각에 따라 표시 |
| 탐색 행동 살펴보기 | 기간·출처별 통계, 시설 순위와 공간 관심도. 합성 이벤트는 화면에 DEMO로 표시 |

| 체류 시간별 예상 요금 | 시설 비교 |
| --- | --- |
| ![선택한 시설의 시간별 예상 요금 그래프와 체류 시간 조작 막대](docs/assets/service/fee-chart.webp) | ![두 주차장의 거리, 예상 요금, 운영과 추천 근거를 나란히 보여 주는 비교 표](docs/assets/service/comparison.webp) |

<details>
<summary>모바일 지도와 상세 시트, 데스크톱 테마</summary>

같은 서울 반경에서 시설 마커와 상세를 확인했습니다. [다크 테마](docs/assets/service/explorer-dark.webp) · [라이트 테마](docs/assets/service/explorer-light.webp)

| 모바일 지도 | 모바일 상세 시트 |
| --- | --- |
| ![360×800 모바일의 지도 중심 탐색과 검색·필터·확대 도구](docs/assets/service/mobile-map.webp) | ![360×800 모바일의 선택 시설과 운영·요금 정보를 담은 상세 시트](docs/assets/service/mobile-detail.webp) |

</details>

<details>
<summary>탐색 분석 · 합성 DEMO 1,000건</summary>

![합성 DEMO 1,000건을 사용한 탐색 분석의 공간 관심도, 시설 순위와 시간별 집계](docs/assets/service/analytics-demo.webp)

</details>

## 주요 기술 결정

- 확정 검색은 URL, 서버 응답은 TanStack Query, 선택과 패널은 Zustand에 둡니다. 지도 이동과 확정 검색을 분리하고, 별도 선택 레이어와 가상 목록으로 지도와 목록을 연결합니다. [프론트엔드 구조](docs/architecture/frontend.md)
- PostGIS의 영역·미터 반경을 분리하고 각 조건에 GiST를 적용합니다. 전국 카탈로그는 완전성을 확인한 수동 Import만 게시하고, 현황 갱신은 Redis에 합쳐 외부 요청 경쟁을 줄입니다. [데이터 모델](docs/architecture/database.md) · [수동 Import와 현황](docs/architecture/data-ingestion.md)
- Kafka에 명시적인 탐색 행동을 기록하고 PostgreSQL에서 이벤트 ID로 중복 저장을 막습니다. 공간 분석은 미리 저장한 시설 관계를 조회하며, 브로커 전송 경로는 시설 검색·요금·Import와 독립합니다. [이벤트 처리](docs/engineering/kafka-interaction-events.md) · [탐색 분석](docs/engineering/exploration-analytics.md)

### 로컬 검증 결과

| 항목 | 측정 결과와 조건 |
| --- | --- |
| 모바일 지도 | 생산 Chromium의 첫 화면 지도 높이. 360×800에서 **131.5→486.3px (16.4→60.8%)**, 390×844에서 **20.8→62.8%**, 430×932에서 **28.3→64.0%**. [측정 기준](docs/design/interaction-guidelines.md#모바일-지도-검증) |
| Redis 현황 캐시 | 로컬 API 2개·실제 Redis/PostGIS·65ms 고정 모의 원천에서 Cache Hit HTTP p50 **85.16→7.23ms**. 동시 Miss 100건 시험 3회에서 회차당 모의 원천 호출 **1회**, 병합 대기로 Miss p95 증가. [현황 캐시 설계](docs/adr/0010-seoul-availability-cache.md) |
| 공간 분석 | 합성 100,000건의 동일 지도 SQL **97.6→31.8ms**, `EXPLAIN (ANALYZE, BUFFERS)` 각 1회 비교. 별도 요약 API p95 **1,086.6→690.8ms**, 재실행 **923.0ms**, 목표 500ms 미달. [측정 조건과 관측성](docs/engineering/observability.md#측정-재현) |

## 구성

```mermaid
flowchart LR
    B["브라우저 · 지도·목록·상세"] --> W["Next.js App Router · Same-Origin BFF"]
    W --> A["Spring Boot · 단일 API"]
    A --> P["PostgreSQL · PostGIS"]
    A --> R["Redis · 온디맨드 현황"]
    A --> K["Kafka · 탐색 이벤트"]
    K --> A
```

| 영역 | 기술과 역할 |
| --- | --- |
| 웹 | Next.js 16·React 19·TypeScript, Tailwind CSS 4와 Radix UI, MapLibre·OpenFreeMap 및 선택형 Kakao Maps |
| API | Java 25·Spring Boot 4, Spring MVC·JPA·Querydsl, Flyway·PostGIS, Redis와 Spring Kafka |
| 관측성 | Actuator·Micrometer를 Prometheus·Grafana로 조회하고, 필요할 때 Sentry 오류·분산 추적을 활성화 |
| 검증 | JUnit·Testcontainers, Vitest·MSW·Playwright, Storybook·axe·고정 환경 시각 비교, GitHub Actions |

[시스템 아키텍처](docs/architecture/overview.md) · [기술 선택 근거](docs/architecture/technology-decisions.md)

## 개발 및 UI 검증

Codex는 Spec Kit의 명세·계획·작업 목록과 작업별 Agent Skills를 사용합니다. Hallmark·Impeccable 검토를 실제 Chromium과 axe 결과와 대조합니다. 결정론적 테스트와 Quality Gate를 거쳐 개발자가 변경과 시각 기준선을 승인합니다. [AI Harness 검증·승인 흐름](docs/engineering/harness.md#검증과-승인-흐름) · [디자인 검증](docs/design/storybook.md) · [원격 실행 기록](docs/engineering/ci.md)

![Storybook에 재현한 주차 현황의 여유·혼잡·만차·오래됨·미지원 다섯 상태](docs/assets/service/storybook.webp)

## Windows에서 실행

Git, Node.js 24, pnpm 10.33.4, Java 25 JDK, Linux 컨테이너 모드 Docker Desktop이 필요합니다. 저장소 루트에서 실행합니다.

```powershell
pnpm install --frozen-lockfile
if (-not (Test-Path -LiteralPath '.env')) {
    Copy-Item -LiteralPath '.env.example' -Destination '.env'
}
# .env에서 PostgreSQL과 Redis의 로컬 비밀번호를 설정한 뒤 실행
pnpm infra:up
pnpm infra:check
pnpm dev
```

웹은 `http://localhost:3000`, API는 `http://localhost:8080`에서 확인합니다. 개발 서버를 따로 시작하려면 두 터미널에서 `pnpm dev:api`와 `pnpm dev:web`을 실행합니다. 새 DB의 전국 카탈로그에는 승인된 공공데이터 키로 `pnpm data:import`를 수행합니다. 외부 키 없이 UI를 보려면 `pnpm storybook`을 실행하고 `http://127.0.0.1:6006`을 엽니다. [데이터 준비, 선택형 관측성 및 종료](docs/engineering/runbook.md)

```powershell
pnpm --filter web exec playwright install chromium
pnpm verify
pnpm verify:integration
pnpm verify:design
```

`apps/web`은 웹, `apps/api`는 API 및 DB 마이그레이션, `infra`는 관측 설정, `scripts`는 자동화, `specs`와 `docs`는 명세·결정을 관리합니다. [문서 색인](docs/README.md) · [REST API](docs/api/overview.md)

## 데이터와 운영 범위

Windows 로컬에서 필요할 때 실행하며, 전국 기본정보는 수동 Import 판본을 사용합니다. 현황은 사용자 요청과 연결이 검증된 시설 범위에서 제공합니다. 공단 원천의 보고 잔여면에는 확인 가능한 관측 시각이 없어 현재 가용면과 구분합니다. 검색 거리는 직선거리입니다. 운영 트래픽·주차 수요 예측·상용 운영은 범위 밖입니다. [검증 범위와 제한](docs/engineering/roadmap.md)
