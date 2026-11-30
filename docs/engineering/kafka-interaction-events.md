# Kafka 탐색 행동 이벤트 운영 절차

`pnpm infra:up`은 PostgreSQL·Redis·Kafka 상태와 토픽 초기화 완료를 기다린다. `pnpm infra:check`는 데이터 저장소와 파티션 수를 확인한다. 호스트 API는 기본 `127.0.0.1:9092`에 연결하고 Docker 네트워크에서는 `kafka:29092`를 사용한다. 호스트 포트를 바꾸는 경우 `KAFKA_PORT`와 `KAFKA_BOOTSTRAP_SERVERS`를 맞춘다. API는 로컬 프로파일에서 분석을 활성화한다. 다른 프로파일은 `PARKPREDICT_ANALYTICS_ENABLED=true`를 지정해 활성화할 수 있다. 실험용 Consumer 병렬도는 `PARKPREDICT_ANALYTICS_CONCURRENCY`로 지정한다.

## 상태 확인

```powershell
docker compose exec -T kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:29092 --describe
docker compose exec -T kafka /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server kafka:29092 --describe --group parkpredict-interaction-analytics-v1
docker compose exec -T kafka /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server kafka:29092 --describe --members --verbose --group parkpredict-interaction-analytics-v1
```

`/actuator/health/core`로 핵심 의존성, `/actuator/health/analytics`로 두 토픽의 리더 상태를 확인한다. 로컬 `/actuator/metrics`에서 `parkpredict.analytics.publish`, `publish.duration`, `consume`, `consume.duration`, `retry`, `dlt`를 확인한다. Kafka 클라이언트 메트릭과 CLI는 소비 위치 및 파티션별 Lag를 확인하는 데 사용한다. 타이머는 생산자 승인 대기와 DB 커밋까지 포함한 소비 시도를 기록한다. 사건·시설 UUID는 태그에 포함하지 않는다.

토픽당 파티션이 3개이므로 한 그룹에서 동시에 일하는 소비자는 최대 3개다. 로컬 보존은 7일 또는 파티션당 64MiB이며, 세그먼트는 최대 8MiB 또는 1시간마다 회전한다. 활성 세그먼트와 비동기 정리 시점에 따라 실제 디스크 사용량이 설정값을 초과할 수 있다.

## DLT 조회와 수동 재처리

먼저 원본 처리 장애를 해결하고 DLT의 파티션과 오프셋에서 한 건을 확인한다. 다음 명령은 생산 소비 그룹을 사용하지 않는다.

```powershell
docker compose exec -T kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server kafka:29092 --topic parkpredict.interaction-events.v1.DLT --partition 0 --offset 0 --max-messages 1 --timeout-ms 5000 --formatter-property print.offset=true
```

`reason=PROCESSING_FAILURE`와 `event`가 있는 레코드만 재처리 대상으로 검토한다. 계약 위반과 충돌은 원인을 조사하고 동일 ID의 다른 내용은 재발행하지 않는다. 다음 PowerShell 예시는 파티션 및 오프셋을 명시하고 원래 판본·발생·서버 수신 시각·이벤트 ID를 유지한다. 소비자가 기존 계약으로 다시 검증한다.

```powershell
$partition = 0
$offset = 0
$result = docker compose exec -T kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server kafka:29092 --topic parkpredict.interaction-events.v1.DLT --partition $partition --offset $offset --max-messages 1 --timeout-ms 5000 --formatter-property print.offset=true
if ($LASTEXITCODE -ne 0) { throw 'DLT 조회에 실패했습니다.' }
$lines = @($result | Where-Object { $_ -match "^Offset:$offset`t" })
if ($lines.Count -ne 1) { throw 'DLT 위치를 다시 확인하세요.' }
$letter = ($lines[0] -split "`t", 2)[1] | ConvertFrom-Json
if ($letter.reason -ne 'PROCESSING_FAILURE' -or !$letter.event -or $letter.event.eventId -ne $letter.eventId) {
    throw '수동 재처리 대상이 아닙니다.'
}
$payload = $letter.event | ConvertTo-Json -Compress -Depth 16
"$($letter.eventId)`t$payload" | docker compose exec -T kafka /opt/kafka/bin/kafka-console-producer.sh --bootstrap-server kafka:29092 --topic parkpredict.interaction-events.v1 --reader-property parse.key=true --command-property acks=all --sync
```

발행 후 PostgreSQL에서 동일 ID와 새 `source_offset`을 확인한다. 이미 저장된 ID면 최초 위치가 유지된다. 원래 DLT 기록은 보존하며 새로운 실패가 생기면 별도 DLT 위치를 확인한다. 같은 레코드의 재발행을 예약하거나 반복하지 않는다.

## 검증 실행

`pnpm test:api`는 별도 Kafka·PostGIS·Redis Testcontainers로 승인, 멱등 저장, 실제 DB 오류, DLT 승인 실패, 재읽기와 재할당, 브로커 장애 격리를 확인한다. Playwright 실제 행동 검증은 격리된 `parkpredict-step13` Compose 스택과 카탈로그 복제본에서 `PARKPREDICT_STEP13_PROJECT=parkpredict-step13`을 지정해 실행한다. `PARKPREDICT_WEB_URL`은 테스트 웹 주소이고, `PARKPREDICT_STEP13_API`는 이 웹이 사용하는 Spring API 주소다. 지도 SDK와 타일은 테스트 자료를 쓰며 요청 처리·브로커·분석 DB는 실제 로컬 서비스를 사용한다. [검증 기준](quality-gates.md)

격리 스택은 첫 실행에서 다음 포트로 시작한다. 이 포트 설정을 적용한 셸에서 별도로 `pnpm dev:api`를 실행한다.

```powershell
$env:POSTGRES_PORT = '15432'
$env:REDIS_PORT = '16379'
$env:KAFKA_PORT = '19092'
$env:KAFKA_BOOTSTRAP_SERVERS = '127.0.0.1:19092'
$env:SERVER_PORT = '18081'
docker compose -p parkpredict-step13 up --wait
docker compose -p parkpredict-step13 wait kafka-init
```

API가 마이그레이션한 빈 격리 DB에 카탈로그와 게시 기록을 복제한다. 다음 명령은 예시 `parkpredict` DB·사용자 기준이다. 원하는 경우 격리 환경의 승인 키를 비워 외부 원천 호출을 제한한다.

```powershell
cmd.exe /d /c 'docker compose exec -T postgres pg_dump --data-only --no-owner -U parkpredict -d parkpredict -t parkpredict.parking_lot -t parkpredict.import_run | docker exec -i parkpredict-step13-postgres-1 psql -X -v ON_ERROR_STOP=1 -U parkpredict -d parkpredict'
$env:PARKPREDICT_STEP13_PROJECT = 'parkpredict-step13'
pnpm build:web
pnpm test:e2e:live
```

격리 환경에서 `node scripts/benchmark-interaction-events.mjs one-consumer 3`으로 실행당 고유 이벤트 1,000건과 동일 ID 120건을 보낸다. 동일 그룹·토픽을 사용하는 독립 API 프로세스를 추가할 때는 `PARKPREDICT_STEP13_PEER_API`에 두 번째 측정 주소를 지정하고 `two-consumers` 라벨로 실행한다. 세션별 원본 결과는 `.portfolio-local/benchmarks/`에 저장된다. 소비 시간은 Micrometer의 시도별 평균이며 Lag는 CLI 조회 시점의 표본이다.
