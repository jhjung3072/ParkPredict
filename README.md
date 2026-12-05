# ParkPredict

[![Quality Gate](https://github.com/jhjung3072/ParkPredict/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/jhjung3072/ParkPredict/actions/workflows/ci.yml)

**지도 기반 주차장 탐색 및 맞춤형 추천 플랫폼**

목적지 주변 주차장의 위치, 예상 요금, 운영 시간, 주차 현황을 한 화면에서 비교할 수 있는 개인 풀스택 프로젝트입니다. 지도 중심의 사용자 경험을 설계하고, 공간 데이터 검색부터 외부 API 연동, 탐색 행동 분석까지 구현했습니다.

Next.js · React · TypeScript · Spring Boot · PostgreSQL/PostGIS · Redis · Apache Kafka

![목적지 반경 검색과 주차장 추천·예상 요금을 함께 제공하는 실제 서비스 화면](docs/assets/service/recommendation.webp)

## 주요 구현 내용

| 영역 | 구현 및 검증 |
| --- | --- |
| 지도·프론트엔드 | MapLibre와 Kakao Maps, 지도·목록·상세 선택 동기화, 목록 가상화, URL·TanStack Query·Zustand 상태 분리 |
| 공간 데이터 | 전국 주차장 약 17,600개를 대상으로 PostGIS 영역·반경 검색, Querydsl 복합 필터 및 안전한 데이터 갱신 구현 |
| 주차 현황 | Redis 캐싱 및 동시 갱신 제어. 로컬 동시 Cache Miss 100건 시험에서 모의 원천 갱신 호출 **회차당 1회** |
| 탐색 분석 | Kafka로 사용자 행동 이벤트 수집, PostgreSQL 저장 및 시설·시간대별 분석 화면 |
| 개발 품질 | Spec Kit·Codex 기반 명세 개발, 실제 인프라 통합 테스트 및 UI 회귀 검증을 CI에 연결 |

## 주요 서비스 기능

| 기능 | 설명 |
| --- | --- |
| 공간 탐색 | 지도 영역·목적지 반경·이름·주소 검색과 필터 |
| 비용 및 추천 | 체류 시간별 예상 요금, 규칙 기반 추천 및 최대 3개 시설 비교 |
| 주차 현황 | 사용자 요청 시 현황 정보, 출처와 관측 시각 표시 |
| 탐색 분석 | 기간·출처별 탐색 행동 통계, 시설 순위 및 공간 관심도 |

<details open>
<summary>서비스 화면 · 예상 요금, 시설 비교 및 탐색 분석</summary>

| 예상 요금 | 시설 비교 |
| --- | --- |
| ![예상 요금 그래프](docs/assets/service/fee-chart.webp) | ![시설 비교](docs/assets/service/comparison.webp) |

[탐색 분석 화면](docs/assets/service/analytics-demo.webp) · [모니터링 대시보드](docs/assets/service/grafana.webp)

</details>

<details open>
<summary>테마, 모바일 화면 및 Storybook</summary>

[다크 테마](docs/assets/service/explorer-dark.webp) · [라이트 테마](docs/assets/service/explorer-light.webp)

| 모바일 지도 | 모바일 상세 |
| --- | --- |
| ![모바일 지도](docs/assets/service/mobile-map.webp) | ![모바일 상세 시트](docs/assets/service/mobile-detail.webp) |

![Storybook의 주차 현황 상태](docs/assets/service/storybook.webp)

</details>

## 시스템 아키텍처

```mermaid
flowchart LR
    B["Browser · 지도·목록·상세"] --> W["Next.js · Same-Origin BFF"]
    W --> A["Spring Boot · 모듈러 모놀리스"]
    A --> P[("PostgreSQL · PostGIS")]
    A --> R[("Redis · 현황 캐시")]
    A -->|갱신 필요 시| E["외부 주차 현황 API"]
    A -->|행동 이벤트| K["Kafka"]
    K --> C["Spring Kafka Consumer"]
    C -->|이벤트 저장| P
    I["개발자 수동 Import"] --> P
```

Spring Boot API와 Kafka Consumer는 같은 애플리케이션에 속합니다. 검색·요금·추천과 이벤트 수집 경로를 분리했으며, 전국 기본정보는 수동 Import하고 외부 현황은 사용자 요청 시 조회합니다.

[시스템 아키텍처](docs/architecture/overview.md) · [주요 요청 흐름](docs/architecture/request-flows.md) · [기술 선택 근거](docs/architecture/technology-decisions.md)

## 주요 기술 설계

### 1. 지도 및 프론트엔드 설계

Next.js App Router에서 서버·클라이언트의 책임을 나누고 Same-Origin BFF로 API 요청 및 오류 처리를 통합했습니다. OpenAPI 기반 TypeScript 타입 생성과 Zod 런타임 검증으로 프론트엔드와 백엔드의 API 계약을 관리합니다.

| 상태·구조 | 설계 |
| --- | --- |
| 확정 검색 | URL에 검색 조건·필터·영역을 저장하고 지도 이동과 확정 검색을 분리 |
| 서버 상태 | TanStack Query의 조건별 캐시·커서·요청 취소 |
| UI 상태 | Zustand의 선택 시설·패널·지도 표시 모드 |
| 렌더링 | TanStack Virtual 목록 가상화와 MapLibre의 선택 레이어·Feature State를 활용해 시설 선택 및 현황 변경 시 갱신 범위를 줄임 |
| 계층 | app → widgets → features → entities → shared, Harness에서 역방향 참조 검사 |

동일한 시설 ID를 기준으로 지도·목록·상세의 선택 상태를 동기화하고, 지도 이동과 검색 확정을 분리해 불필요한 조회를 줄였습니다. 실제 Chromium에서 상태 동기화와 요청 흐름을 검증했습니다.

[프론트엔드 설계](docs/architecture/frontend.md) · [상태와 API 계약 ADR](docs/adr/0007-web-explorer-state-and-contract.md)

### 2. 공공데이터와 공간 검색

전국 주차장 약 17,600개의 기본정보를 PostgreSQL에 구축했습니다. 공간 검색과 데이터 갱신의 안정성을 중심으로 설계했습니다.

- PostGIS와 Geometry·Geography GiST 인덱스를 활용해 지도 영역 검색과 목적지 반경·거리 검색을 구현했습니다.
- Querydsl로 검색어·시설 유형·요금 등 복합 조건과 커서 페이지네이션을 구성했습니다.
- 공공 API의 페이지 수집 중 오류로 일부 데이터만 갱신되는 상황을 방지하기 위해 임시 테이블에 수집·검증한 후 UPSERT로 반영합니다. 기존 시설 식별자는 유지합니다.

[데이터 모델](docs/architecture/database.md) · [공간 검색 설계](docs/adr/0006-postgis-querydsl-search.md) · [수동 Import](docs/architecture/data-ingestion.md)

### 3. Redis 기반 주차 현황 캐싱

외부 주차 현황 API는 응답 지연과 호출 한도가 있으므로 사용자 요청 시 조회하고 Redis에 캐싱합니다. Single Flight와 Redis 갱신 잠금으로 동시에 들어온 요청의 중복 원천 호출을 줄입니다. 수신 시각과 원천 업데이트 시각을 구분하여 오래된 관측값은 현재 가용면에서 제외합니다.

API 인스턴스 2개와 실제 Redis/PostGIS, 모의 외부 API(응답 65ms)를 사용한 로컬 동시 Cache Miss 100건 실험에서 3회 모두 원천 갱신 호출이 1회였습니다. Redis 장애 시 현황 조회를 제한하고 기본 주차장 검색은 유지합니다.

[캐시 설계](docs/adr/0010-seoul-availability-cache.md) · [현황 조회 흐름](docs/architecture/data-ingestion.md)

### 4. Kafka 기반 탐색 행동 분석

주차장 검색·선택, 현황 조회, 요금 계산, 추천, 비교 등의 행동 이벤트를 별도 API로 전달합니다. Kafka Producer와 Consumer를 통해 이벤트 수집과 DB 저장을 비동기로 분리하고, 이벤트 ID 기반 중복 저장 방지 및 실패 메시지 재처리를 구성했습니다.

PostgreSQL에 저장한 이벤트는 탐색 분석 페이지에서 시설별 관심도, 시간대별 활동, 추천 선호 기준 등의 통계로 제공합니다. Kafka 중단 시에도 기본 검색·요금·추천과 기존 분석 조회가 동작하는 것을 로컬에서 확인했습니다.

![탐색 분석 화면 · 합성 DEMO 데이터](docs/assets/service/analytics-demo.webp)

[이벤트 수집 설계](docs/adr/0014-kafka-interaction-events.md) · [이벤트 처리 및 검증](docs/engineering/kafka-interaction-events.md) · [탐색 분석](docs/engineering/exploration-analytics.md)

### 5. 관측성과 장애 확인

Sentry와 X-Request-ID로 브라우저·BFF·Spring Boot의 요청 및 오류를 추적하고, Actuator·Micrometer·Prometheus·Grafana로 HTTP 응답과 DB·Redis·Kafka 상태를 확인하도록 구성했습니다. 세부 부하 실험과 장애 복구 절차는 기술 문서에서 확인할 수 있습니다.

[관측성 및 실험 기록](docs/engineering/observability.md) · [Sentry 검증](docs/engineering/sentry.md)

## AI Harness Engineering 및 품질 자동화

Codex가 프로젝트의 개발 규칙과 기능 명세를 참고해 작업하고, 테스트 결과를 바탕으로 코드를 수정하도록 개발 환경을 구성했습니다.

```mermaid
flowchart LR
    R["요구사항 · Spec Kit"] --> C["Codex · AGENTS · Skills · MCP"]
    C --> V["테스트 · 디자인 검토"]
    V -->|실패| C
    V -->|통과| Q["로컬 Quality Gate"]
    Q --> A["개발자 검토·승인"]
    A --> G["GitHub Actions"]
```

- Spec Kit로 기능 명세와 구현 계획, 작업 목록을 작성합니다. AGENTS.md와 Agent Skills로 개발 규칙을 관리하고 OpenAI Docs MCP를 연결해 공식 문서를 참고하도록 했습니다.
- UI 변경 시 Hallmark·Impeccable로 디자인을 리뷰하고 Playwright와 axe로 동작과 접근성을 확인합니다.
- JUnit·Testcontainers, Vitest·MSW·Playwright로 단위·통합·브라우저 검증을 수행합니다.
- Storybook에서 로딩·오류·빈 결과 등 상태별 화면을 검증하고 고정 Linux 환경에서 승인된 기준 이미지와 비교합니다. 허용치를 넘는 시각 차이와 접근성 오류는 CI에서 검출하며 기준 이미지 변경은 개발자가 승인합니다.
- 실제 PostgreSQL·Redis·Kafka를 사용하는 통합 E2E를 CI에 연결해 검색부터 이벤트 저장·분석 조회까지 검증합니다.

[실제 원격 Quality Gate #22](https://github.com/jhjung3072/ParkPredict/actions/runs/46793426790) · [AI Harness](docs/engineering/harness.md) · [Storybook 검증](docs/design/storybook.md) · [CI](docs/engineering/ci.md)

## 기술 스택

| 영역 | 기술 |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript, TanStack Query, Zustand, TanStack Virtual, Tailwind CSS, Radix UI, MapLibre GL JS, OpenFreeMap, Kakao Maps |
| Backend | Java 25, Spring Boot 4, Spring MVC, Spring Data JPA, Querydsl, Hibernate Spatial, Flyway, OpenAPI |
| Data & Messaging | PostgreSQL, PostGIS, Redis, Spring Kafka, Apache Kafka |
| Observability | Actuator, Micrometer, Prometheus, Grafana, Sentry |
| Testing & DevOps | JUnit, Testcontainers, Vitest, MSW, Playwright, Storybook, axe, Docker Compose, GitHub Actions |
| AI Engineering | Codex, Spec Kit, Agent Skills, MCP, Hallmark, Impeccable |

## Windows에서 실행

Git, Node.js 24, pnpm 10.33.4, Java 25 JDK, Linux 컨테이너 모드 Docker Desktop이 필요합니다.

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

웹: `http://localhost:3000` · API: `http://localhost:8080`

새 DB의 전국 카탈로그는 승인된 공공데이터 키로 `pnpm data:import`를 실행해 준비합니다. 외부 키 없이 UI를 보려면 `pnpm storybook` 실행 후 `http://127.0.0.1:6006`을 엽니다. [전체 실행 가이드](docs/engineering/runbook.md)

```powershell
pnpm --filter web exec playwright install chromium
pnpm verify
pnpm verify:integration
pnpm verify:design
```

[문서 색인](docs/README.md) · [REST API](docs/api/overview.md)

## 데이터 및 검증 범위

Windows 로컬에서 필요할 때 실행하는 프로젝트입니다. 전국 주차장 기본정보는 수동 Import하고 현황은 사용자 요청 시 조회합니다. 공단의 관측 시각이 없는 보고 잔여면은 현재 가용면과 구분해 표시합니다. 서울시 현황의 승인 키 기반 공식 HTTPS 연동 검증은 남아 있습니다. 추천은 직선거리·요금·검증된 주차 현황과 운영 조건을 기준으로 계산합니다. 분석 DEMO와 성능 실험에는 합성 데이터를 사용했습니다. 운영 부하와 다중 브로커 장애조치는 향후 검증 과제로 남겨두었습니다.

[개발 상태와 제한 사항](docs/engineering/roadmap.md)
