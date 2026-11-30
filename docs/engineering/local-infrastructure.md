# 로컬 데이터 인프라

PostgreSQL은 기본정보와 분석 이벤트를 저장하고 PostGIS는 공간 검색을 지원합니다. Redis는 온디맨드 현황을 캐시합니다. Kafka는 탐색 행동 발행과 소비에 사용합니다.

## 이미지와 실행 환경

| 서비스 | Docker 이미지와 버전 | 기본 호스트 포트 | 볼륨 경로 |
| --- | --- | --- | --- |
| `postgres` | `postgis/postgis:18-3.7`의 PostgreSQL 18.7·PostGIS 3.7.0 | `127.0.0.1:5432` | `postgres-data` → `/var/lib/postgresql` |
| `redis` | `redis:8.12.0` | `127.0.0.1:6379` | `redis-data` → `/data` |
| `kafka` | `apache/kafka:4.4.0` | `127.0.0.1:9092` | `kafka-data` → `/var/lib/kafka/data` |

Compose와 통합 테스트는 같은 이미지 digest를 지정합니다. PostGIS 이미지는 `linux/amd64`이며 ARM64에서는 엔진에 x86-64 에뮬레이션이 필요합니다. PostgreSQL 18의 기본 `PGDATA`는 `/var/lib/postgresql/18/docker`입니다. 데이터베이스는 UTF-8로 초기화하며 Redis는 AOF를 사용합니다. [PostGIS 이미지](https://hub.docker.com/r/postgis/postgis) · [공식 Redis 이미지](https://hub.docker.com/_/redis)

Windows에서는 하드웨어 가상화와 지원되는 Windows·WSL 2 버전을 준비하고 Docker Desktop을 Linux 컨테이너 모드로 시작합니다. `wsl --status`, `docker info --format '{{.OSType}}'`의 `linux` 출력, `docker compose version`으로 확인합니다. macOS 및 Linux에서도 Linux 컨테이너 엔진과 Compose V2를 사용합니다. [Docker Desktop Windows 설치 조건](https://docs.docker.com/desktop/setup/install/windows-install/)

## 환경변수와 실행 순서

1. [README](../../README.md)의 최초 설정 단계에 따라 루트 `.env.example`을 `.env`로 복사하고 예시 비밀번호를 바꿉니다. 이미 설정한 `.env`는 그대로 사용합니다.
2. `pnpm infra:up`으로 저장소와 브로커 및 토픽을 준비하고, `pnpm infra:check`로 인증, 공간 연산과 토픽 파티션을 확인합니다.
3. `pnpm dev` 또는 `pnpm dev:api`를 실행합니다. API 시작 시 신규 Flyway 마이그레이션을 적용합니다. [Kafka 상태 및 환경 설정](kafka-interaction-events.md)
4. 개발 서버를 `Ctrl+C`로 닫고 `pnpm infra:down`으로 인프라를 종료합니다.

`POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`와 `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`는 루트 `.env`에서 설정합니다. Compose와 API 실행기는 이미 설정된 시스템 환경변수를 우선합니다. `.env`에는 Compose와 Node.js가 동일하게 읽도록 단순한 `이름=값` 형식을 사용하고 비밀번호로는 충분히 긴 무작위 16진수 문자열을 사용할 수 있습니다. Redis는 비밀번호의 SHA-256 해시를 설정 입력으로 전달하고 `redis-cli`는 `REDISCLI_AUTH`로 인증합니다.

포트가 이미 사용 중이면 `.env`의 `POSTGRES_PORT`나 `REDIS_PORT`를 사용 가능한 포트로 바꿉니다. 컨테이너 내부 포트는 각각 `5432`, `6379`입니다. PostgreSQL 볼륨이 이미 초기화된 경우 `.env`에서 계정, 비밀번호, DB 이름만 바꿔도 DB 자체의 설정은 갱신되지 않습니다. 기존 DB의 인증 정보를 변경할 때는 PostgreSQL에서 먼저 해당 계정을 변경한 후 `.env`를 맞춥니다.

## 명령어

| 명령어 | 동작 |
| --- | --- |
| `pnpm infra:up` | 서비스 Health Check와 Kafka 토픽 초기화를 기다립니다. |
| `pnpm infra:down` | 프로젝트 컨테이너와 네트워크를 제거합니다. 데이터 볼륨은 유지합니다. |
| `pnpm infra:stop` | 컨테이너를 정지합니다. `pnpm infra:up`으로 다시 시작할 수 있습니다. |
| `pnpm infra:ps` | 정지한 컨테이너를 포함해 프로젝트 상태를 표시합니다. |
| `pnpm infra:logs` | 최근 로그를 표시하고 새 로그를 출력합니다. `Ctrl+C`로 로그 보기만 닫습니다. |
| `pnpm infra:check` | PostgreSQL 인증과 공간 연산, Redis 인증, Kafka 주 토픽과 DLT 상태를 확인합니다. |

`docker compose config --quiet`로 비밀번호를 출력하지 않고 Compose 구성을 확인할 수 있습니다. `pnpm infra:check`는 API 시작 전에도 실행할 수 있습니다. 호스트에서의 연결과 Flyway 적용 여부는 API 실행과 테스트로 확인합니다.

Prometheus와 Grafana는 선택 프로필입니다. `pnpm monitoring:up`, `pnpm monitoring:status`, `pnpm monitoring:down`으로 두 컨테이너를 관리합니다. [관리 포트와 대시보드 접속](observability.md)

## Spring 프로파일과 Flyway

`pnpm dev:api`는 스크립트의 위치를 기준으로 루트 `.env`를 읽고 `local` 프로파일을 활성화합니다. 기본 프로파일을 직접 실행할 때는 `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD`와 `SPRING_DATA_REDIS_HOST`, `SPRING_DATA_REDIS_PORT`, `SPRING_DATA_REDIS_PASSWORD`를 실행 환경에서 주입합니다. 기본 Actuator는 전체 상태를 반환하며 `local`과 `test`에서는 DB와 Redis의 상태도 표시합니다.

PostGIS 이미지는 초기화 계정인 `POSTGRES_USER`로 새 DB의 `public`에 확장을 활성화합니다. 다른 환경에서는 관리자에게 `public`에 확장을 미리 설치하도록 요청하거나 확장을 생성할 권한이 있는 마이그레이션 계정을 사용합니다. Flyway는 `parkpredict` 스키마에 `flyway_schema_history`를 만들고, V1에서 `public`의 PostGIS 확장을 멱등하게 확인합니다. 이후 도메인 테이블은 `parkpredict` 스키마에 V2 이상의 SQL 마이그레이션으로 추가합니다. Hibernate는 스키마를 검증하며, 적용된 마이그레이션은 새 버전으로 변경하고 Flyway `clean`은 비활성화합니다. 공간 연산과 시각 처리 기준은 [아키텍처 개요](../architecture/overview.md)에 있습니다.

## 통합 테스트와 CI

Docker Engine 실행 후 `pnpm test:api`를 실행합니다. Testcontainers는 임의 포트에 테스트용 DB와 Redis를 한 쌍 시작하고 Spring의 `@ServiceConnection`으로 연결합니다. 테스트가 끝나면 컨테이너가 정리됩니다. `test` 프로파일은 개발 `.env`와 Compose 서비스에서 독립적으로 실행됩니다. GitHub Actions Linux 러너에서도 `pnpm verify`가 같은 테스트를 실행합니다. [Quality Gate](quality-gates.md)
