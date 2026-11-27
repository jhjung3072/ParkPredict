# ADR 0004. PostgreSQL·PostGIS, Flyway와 컨테이너 통합 테스트

**상태** 채택 · **일자** 2026-11-27

## 배경

향후 주차 위치를 저장하고 거리와 반경을 조회할 영속 저장소가 필요합니다. 로컬 개발과 CI에서 데이터베이스 및 Redis 연동을 같은 버전과 실제 연결로 확인할 수 있어야 합니다.

## 결정과 이유

PostgreSQL과 PostGIS를 사용해 트랜잭션과 공간 연산을 한 저장소에서 처리합니다. Redis 연결을 준비하고 실제 캐싱 정책은 해당 기능에서 정의합니다. Docker Compose는 로컬에서 재시작 가능한 개발 환경을 제공하며, Testcontainers는 통합 테스트용 인스턴스를 실행과 함께 만들고 정리합니다. 이미지 digest와 Spring Boot BOM으로 실행 환경과 의존성 조합을 고정합니다.

스키마 변경은 Flyway로 관리하고 Hibernate는 스키마를 검증합니다. Flyway의 대상은 `parkpredict` 스키마이며, 이미지가 미리 설치하는 공간 타입과 함수는 `public`에서 사용합니다. Flyway가 이미 확장이 설치된 `public`을 버전 관리 대상 스키마로 인식하지 않으므로 기존 데이터베이스를 자동 baseline하는 설정 없이 V1을 적용할 수 있습니다.

## 대안

공유 개발 DB를 테스트에 사용하면 초기 준비 시간이 짧지만 실행 간 데이터 충돌과 재현성 문제가 생깁니다. 인메모리 DB는 빠르지만 PostGIS의 타입과 거리 계산을 검증할 수 없습니다. Hibernate 자동 스키마 변경은 변경 이력과 배포 순서를 관리하기 어렵습니다.

## 장점과 단점

- 개발 DB의 데이터와 테스트 데이터가 분리되고 실제 공간 함수, 마이그레이션, Redis TTL을 검증할 수 있습니다.
- API 통합 테스트에는 Docker Engine과 이미지 다운로드 시간이 필요합니다. PostGIS 이미지는 amd64이며 ARM64 환경에는 에뮬레이션이 필요합니다.

## 현재 적용 상태

Compose와 환경변수 예시, Spring 프로파일, V1 마이그레이션, Testcontainers 통합 테스트를 적용했습니다. 수용 기준은 인프라 Health Check와 SQL·Redis 검증, Flyway 재실행 시 V1 중복 적용 방지, Actuator 상태 조회와 기존 Quality Gate 실행입니다. [로컬 인프라](../engineering/local-infrastructure.md) · [Quality Gate](../engineering/quality-gates.md)
