# 구현 계획. 전국 주차장 기본정보 수동 Import

**작업 브랜치** `main` · **기능** `001-import-parking-basics` · **일자** 2026-11-28

**입력** [기능 명세](spec.md)

## 요약

전국 표준데이터를 개발자 명령으로 한 번 읽고, 페이지 전체와 원천 식별자를 검증한 뒤 최신 기본정보를 원자적으로 반영합니다. 사용자 검색과 일반 앱 시작은 Import를 호출하지 않습니다. 이번 계획은 구현 단계의 경로와 검증을 정의합니다.

## 기술 환경

| 항목 | 선택 |
| --- | --- |
| 언어와 실행 | Java 25, Spring Boot 4.2.0, Gradle Wrapper 9.9.2, Node.js 24·pnpm 10 |
| 주요 도구 | 기존 Spring MVC 스택의 동기 HTTP Client, Bean Validation, Spring Data JPA, Hibernate Spatial, Flyway, JDK·Spring JDBC로 전용 DB 세션 |
| 저장 | PostgreSQL 18.7·PostGIS 3.7.0. Redis는 이 기능의 실행 조건이 아님 |
| 환경과 형태 | 로컬 Windows와 기존 Linux CI. 같은 API 코드에서 실행되는 비웹 일회성 CLI |
| 테스트 | JUnit, 로컬 HTTP 대역, 독립 PostGIS Testcontainers. 실제 승인 키 검증은 개발자 수동 Smoke |
| 성능 기준 | 연속 페이지 입력을 메모리에 전부 유지하지 않음. 페이지 반복과 타임아웃에 유한한 종료 조건. 네트워크 대기에는 DB 트랜잭션 없음 |
| 범위 | 전국 표준 기본정보 1개 원천. 승인 응답으로 검증한 페이지 크기는 1,000행이며 원천 CRS 미확인 좌표는 별도 보류 |

## 헌법 검토

- 사용자 가치는 신뢰할 수 있는 검색용 목록과 명시적 갱신 결과입니다. 운전자 화면과 공개 REST는 별도 기능에서 테스트합니다.
- 원천 계약과 접근권한의 신뢰 수준을 표시하고, 실제 성공 확인을 출시에 앞선 조건으로 둡니다. 결측·0·실패를 분리하는 검증과 명령 계약을 둡니다.
- 비밀 값은 루트 환경에서 실행 시 읽고 저장·오류·HTTP 로그에는 남기지 않습니다. 정상·실패·동시성은 대역과 공개되지 않은 실제 PostGIS 테스트로 검증합니다.
- 기존 API에 두 모듈만 추가할 계획입니다. 기존 빌드·인프라 규칙, 문서 경계, 신규 V2와 기존 V1 유지 조건을 설계 후 재검토했습니다. 예외가 필요한 헌법 항목은 없습니다.

## 프로젝트 구조

| 단계 | 산출물 |
| --- | --- |
| 연구 | [research.md](research.md) |
| 설계 | [data-model.md](data-model.md), [CLI 계약](contracts/import-cli.md), [quickstart.md](quickstart.md) |
| 작업 분해 | [tasks.md](tasks.md) |

구현 경로는 `apps/api/src/main/java/com/parkpredict/api/{parking,importer}`, `apps/api/src/main/resources/application-import.yml`, `apps/api/src/main/resources/db/migration/V2__create_parking_import_tables.sql`, 대응하는 `apps/api/src/test/java/com/parkpredict/api/importer`와 `apps/api/src/test/resources/fixtures/parking`입니다. 루트 `package.json`, `scripts/gradle.mjs`, `.env.example`과 `apps/api/build.gradle.kts`에서 명시 CLI를 연결합니다.

## 구현 순서와 오류 처리

1. 기존 Wrapper 선택과 루트 환경 로딩을 재사용합니다. `data:import`는 전용 Gradle 실행 경로에서 비웹 모드와 Import 프로파일·명시 실행 표시를 함께 사용합니다. 기존 `local` 웹 실행과 분리해 Redis가 없어도 실행합니다. 명시 표시 없이 Import 프로파일만 요청하면 실패하고 수집하지 않습니다. 인증키 및 원천 계약 사전 검사 실패에도 네트워크 호출 없음이 수용 기준입니다.
2. V2와 JPA 읽기 모델, 임시 영역·잠금·게시를 소유하는 JDBC 경계를 준비합니다. 기존 Flyway V1과 `ddl-auto=validate`를 유지합니다. 같은 원천의 동시 실행은 비차단 세션 잠금으로 막고 실제 연결을 닫을 때까지 소유합니다.
3. HTTP Client는 페이지 크기 1,000, 연결 3초, 응답 10초를 사용합니다. 일시 오류나 타임아웃은 250ms와 500ms 간격으로 최대 두 번 더 시도합니다. 인증·잘못된 본문·한도 오류는 즉시 중단합니다. 검색 필터 없이 페이지를 최대 100개 읽으며 복수 페이지이면 첫 페이지를 다시 확인합니다. 페이지 번호·크기·행 수·총건수 불일치, 반복 행 집합 또는 첫 페이지 재확인 불일치가 감지되면 게시하지 않습니다. 정상으로 확인한 0행은 기존 시설을 보존합니다. 제공처가 고정 스냅샷을 명시하지 않아 모든 중간 변경을 검출한다는 보장은 없습니다.
4. 각 페이지를 정규화하고 JDBC 배치로 임시 영역에 적재합니다. 행 오류는 별도 집계하고 구조적 페이지 오류는 실행 실패입니다. `importer`는 같은 전용 세션에서 `ParkingCatalogPublisher`의 집합 단위 Upsert와 완료 이력을 함께 커밋합니다. 커밋이 불명확할 때는 같은 실행 ID를 재조회합니다. 누락된 시설은 유지합니다.
5. CLI는 요약 한 줄과 종료 상태를 반환하고 컨텍스트·연결을 닫습니다. 검증된 이전 성공과 이번 실패를 구분합니다. 승인 Smoke에서는 행·페이지 수와 명령 및 실행 이력의 소요 시간을 측정합니다.

## 테스트 설계

| 분류 | 시나리오 |
| --- | --- |
| 파싱·정규화 | 성공과 다중 페이지, XML/JSON 오류 감싸기, 빈값·정수·요금 0, 음수, 범위 초과, 누락·`0,0`·반전과 미확인 CRS, 기준일과 문자열 ID |
| 전송·완전성 | 로컬 대역의 타임아웃, 일시 오류와 재시도 상한, 인증·호출 제한, 중복·잘린 페이지, 바뀐 총수, 전량 금지 조건 |
| 실제 저장 | JUnit·PostGIS Testcontainers의 최초 저장·갱신, 동일 3회, 최신 판본 보호, Point 4326, 스냅샷 중간 노출 방지, 최종 실패 롤백, 이전 성공 유지 |
| 실행 경계 | 일반 시작·요청·유휴의 원천 호출 0, 같은 소스 동시 CLI 중 하나만 처리, 잠금 해제·비정상 종료 및 요약 비밀 미노출 |
| 승인 Smoke | 정식 키 발급 후 읽기 전용 소량 호출. 확인 전에는 실제 연동·전량 Import를 차단하고 CI에서 운영 API를 호출하지 않음 |

후속 서울 현황과 웹 테스트는 [데이터 흐름](../../docs/architecture/data-ingestion.md)과 [프론트엔드](../../docs/architecture/frontend.md)의 범위입니다. 검색 UI, 요금 계산, 서울 호출, 추천 또는 새 배치 프레임워크는 이 기능의 작업에 포함하지 않습니다.
