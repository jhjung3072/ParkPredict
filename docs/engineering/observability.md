# 로컬 서비스 관측과 성능 검증

일반 개발은 `pnpm infra:up`, `pnpm dev`로 시작합니다. 관측할 때는 API를 실행할 PowerShell에서 관리 프로필을 함께 선택합니다.

```powershell
pnpm infra:up
pnpm monitoring:up
$env:PARKPREDICT_MONITORING_ENABLED = 'true'
pnpm dev:api
```

| 주소 | 확인 항목 |
| --- | --- |
| [Prometheus Targets](http://localhost:9090/targets) | `parkpredict-api` 스크레이프 가능 여부 |
| [Actuator Health](http://127.0.0.1:9091/actuator/health) | API와 기본 데이터 의존성 |
| [Actuator Prometheus](http://127.0.0.1:9091/actuator/prometheus) | Micrometer 원시 메트릭 |
| [분석 Health](http://127.0.0.1:9091/actuator/health/analytics) | Kafka 이벤트 처리 경로 |
| [Application Overview](http://localhost:3001/d/pp-application/application-overview) | HTTP, JVM, CPU, 커넥션 풀 |
| [Kafka Event Pipeline](http://localhost:3001/d/pp-kafka/kafka-event-pipeline) | 발행 확인, 소비·DB 저장, Lag, 재시도, DLT |
| [Database and Cache](http://localhost:3001/d/pp-storage/database-and-cache) | PostgreSQL, SQL과 디코딩, Redis 상태·스냅샷 |
| [ParkPredict API Performance](http://localhost:3001/d/pp-api/parkpredict-api-performance) | 기능별 HTTP 지연, 상태 코드, 외부 API 호출 |

Grafana는 로컬 읽기 전용 Viewer로 접속합니다. Prometheus가 Windows Docker Desktop의 `host.docker.internal:9091`을 10초마다 조회하고 Grafana는 Compose 내부에서 Prometheus를 조회합니다. 포트는 루프백에 바인딩합니다. 대시보드 파일을 바꿨다면 30초를 기다리거나 `docker compose --profile monitoring restart grafana`를 실행합니다. 대시보드 시간 범위는 브라우저 시간대를 사용합니다.

`pnpm monitoring:status`로 두 컨테이너를 확인하고 `pnpm monitoring:down`으로 두 컨테이너만 정지합니다. API의 별도 계측까지 끄려면 API를 종료하고 `Remove-Item Env:PARKPREDICT_MONITORING_ENABLED -ErrorAction SilentlyContinue` 후 다시 실행합니다. 기본 모드의 Health는 서비스 포트 8080에 있습니다. Prometheus 보존 설정은 48시간과 256MB이며, 볼륨은 Compose로 관리합니다.

## 그래프 해석과 장애 확인

- HTTP 5xx PromQL은 전체 응답 대비 0–1 비율을 반환합니다. Grafana의 `percentunit`이 이 값을 0–100%로 표시합니다. 자동 축에서 10,000% 상한이 나타나 패널의 필드 범위를 0–1로 지정했습니다. 최근 5분에 요청 표본이 없는 구간은 비워 둡니다.
- 의존성 도달 상태는 즉시 조회한 정상·중단·미수집을 각각 녹색·빨강·회색과 텍스트로 표시합니다. Kafka 시계열이 없으면 패널 쿼리에서 표시용 값 `-1`을 사용해 Kafka 항목을 미수집으로 표시합니다.

- HTTP는 정해진 경로 템플릿, 메서드, 상태 코드로 집계합니다. `OTHER`는 미등록 경로입니다. p50·p95·p99는 최근 5분 고정 버킷의 추정치이며 요청 건수와 함께 해석합니다.
- 카카오, 서울, 공단 메트릭은 애플리케이션이 실제로 외부 호출을 시도할 때 생성됩니다. Redis 적중률은 `HIT / (HIT + MISS)`입니다. 손상된 스냅샷과 캐시 오류는 `INVALID`와 `ERROR`로 집계합니다. 표본이 오기 전에는 해당 패널이 비어 있습니다.
- Kafka 커밋 Lag는 파티션 로그 끝 오프셋과 DB 처리가 끝난 그룹 커밋 오프셋의 차이입니다. 클라이언트 fetch lag는 별도 선으로 표시합니다. 커밋 위치를 읽을 수 없으면 Lag가 비고, 로그 끝 오프셋을 조회하지 못하면 브로커 상태가 0으로 표시됩니다. 파티션은 현재 Compose 토픽의 3개를 추적합니다.
- Kafka 장애는 분석 Health와 발행 결과에서 확인합니다. 검색·요금·추천과 저장된 분석은 서비스 포트에서 검증합니다. 재시도 및 DLT는 Kafka 대시보드에서 확인하고, 재처리는 기존 절차를 따릅니다. [Kafka 운영 절차](kafka-interaction-events.md)
- API 오류의 `X-Request-ID`와 표준 오류의 `requestId`는 API가 만든 같은 값입니다. 웹 프록시가 헤더를 전달합니다. 5xx 경고에 요청 ID와 분류가 기록됩니다. Kafka는 이벤트 ID와 파티션·오프셋으로 조회합니다.

## 검증 범위

Actuator는 관리 포트의 상태를 제공하고 Micrometer는 HTTP·JVM·HikariCP·PostgreSQL·Redis·Kafka 지표를 구성합니다. Prometheus는 지표를 주기적으로 수집하고, Grafana의 네 대시보드에서 조회합니다. Sentry는 개별 오류와 샘플링한 요청 경로에 사용합니다. [오류 추적의 경계](sentry.md)

아래 화면은 로컬 서비스 검증 요청을 수집한 결과입니다. 당시 5xx는 0%였고 API·Kafka·PostgreSQL·Redis는 정상으로 표시됐습니다. 격리 Prometheus 평가에서는 0%·25%·100%와 요청 표본이 없는 경우를 확인했습니다. 격리 Chromium에서는 쿼리에서 Kafka 시계열을 제외하고 Redis를 0으로 평가해 미수집·중단의 표시를 확인했습니다.

![로컬 검증 메트릭의 의존성 정상 카드와 0–100% 범위의 HTTP 5xx 비율 축](../assets/service/grafana.webp)

격리 검증에서 Kafka를 정지한 동안 검색·요금·추천과 이미 저장된 분석을 확인하고, 브로커 재기동 이후 발행을 검증했습니다. 중복 저장과 Retry·DLT는 별도로 유도한 통합 실패를 포함합니다. 관측 프로세스는 핵심 요청 경로 밖에 있으며, Sentry 전송 실패는 로컬 수신기 연결 거부로 검증했습니다. PostgreSQL은 시설과 분석의 필수 의존성입니다. [이벤트 검증](kafka-interaction-events.md)

## 측정 재현

1. Compose 프로젝트 `parkpredict-step14`의 PostgreSQL을 로컬 15434에 열고 Flyway를 적용합니다. 기존 카탈로그와 지역 테이블을 읽기 전용 덤프에서 복원하거나 카탈로그를 수동 Import 합니다. 기본 프로젝트의 이벤트 테이블은 복사 범위에서 제외합니다. [탐색 활동 분석](exploration-analytics.md)
2. 격리 DB에 연결한 API를 `SERVER_PORT=18084`로 실행합니다. 비교 양쪽에서 `PARKPREDICT_ANALYTICS_ENABLED=false`와 모니터링 해제를 유지합니다. STEP 14 기준치를 재현할 때에는 해당 소스를 별도 디렉터리에 풀고 그 소스로 API를 실행합니다. `PARKPREDICT_BENCHMARK_SQL_DIR`에 그 소스의 `apps/api/src/main/resources/analytics` 경로를 지정합니다.
3. `$env:PARKPREDICT_BENCHMARK_PROJECT='parkpredict-step14'`를 설정하고 `node scripts/benchmark-exploration.mjs optimized`를 실행합니다. 각 규모와 API는 단일 요청으로 5회 예열하고 20회 측정합니다. 2026-11-17에서 2026-11-30 KST에 일곱 이벤트 유형을 순환하고 정렬된 800개 후보에서 결정적으로 시설을 고릅니다. 지도 비교에는 동일한 bbox와 확대 수준을 적용합니다.
4. Kafka 처리는 `parkpredict-step13`에서 같은 요청 수와 동시성으로 측정합니다. 브로커 정지, 소비 지연, DLT 재처리는 이 격리 프로젝트에 적용합니다. 모니터링 비용 비교는 같은 앱과 데이터에서 수집기만 중지·시작하고 같은 요청 묶음과 자원을 측정합니다. [Kafka 벤치마크 절차](kafka-interaction-events.md)
5. 생산 Chromium은 `pnpm build:web` 후 `PARKPREDICT_STEP15_LIVE=1`과 격리 API 주소 `PARKPREDICT_STEP15_API`를 설정하고 `pnpm test:e2e:live service-performance-live`를 실행합니다. 격리 DB에 분석 합성 데이터를 준비합니다. 전송량은 초기 페이지의 Next.js 스크립트 Transfer Size를 집계합니다. 로컬 브라우저 Event Timing은 운영 필드 INP와 별도로 해석합니다.

`PARKPREDICT_STEP15_EXTENDED=1`은 분석과 탐색 사이를 30회 왕복하면서 지도 교체, GC 후 Heap, DOM과 이벤트 리스너 수를 확인합니다.

실행 계획은 `EXPLAIN (ANALYZE, BUFFERS)`로 읽습니다. 동일한 장비, 카탈로그, 소프트웨어 설정, 예열, 반복 수에서 비교합니다. 부하 스크립트는 접두사와 출처, Compose 프로젝트를 검사한 뒤 전용 합성 데이터만 교체합니다. 실험을 마친 뒤 같은 환경에서 `node scripts/benchmark-exploration.mjs cleanup`으로 전용 합성 이벤트를 정리합니다.

합성 100,000건의 동일 지도 SQL에서 실행 계획을 각 1회 비교했을 때 97.6→31.8ms였습니다. 별도 요약 API 실험의 p95는 1,086.6→690.8ms였고 같은 최종 쿼리의 재실행은 923.0ms였습니다. 로컬 실험의 500ms 목표는 미달했습니다.
