# 구현 계획. 주차장 공간 검색

## 요약

전국 원천의 좌표를 Import로 다시 읽고 기존 UUID에 보강한다. API는 검색 모드별로 필요한 조건을 한 번에 실행해 요약 또는 상세를 반환한다.

## 기술 환경

| 항목 | 결정 |
| --- | --- |
| 실행 | Java 25 · Spring Boot 4.2.0 · Gradle Wrapper 9.9.2 |
| 데이터 | PostgreSQL 18.7 · PostGIS 3.7.0 · Hibernate Core 및 Spatial 7.4.15.Final |
| 조회 | OpenFeign Querydsl JPA 7.7, Kotlin DSL annotationProcessor, Hibernate 함수 등록 |
| 문서 | springdoc-openapi-starter-webmvc-ui 3.2.1 |
| 검증 | JUnit, Testcontainers, 개발 DB 실제 Smoke 및 격리 벤치마크 |

## 헌법 검토

확정된 출처로만 위치를 게시하고, 주소·요금 단면의 결측을 표시한다. 사용자 입력은 바인딩하며 검색은 외부 서비스가 필요 없다. 테이블 계약을 Flyway로 추가하고 버그·성능·API 경계를 독립 테스트로 검증한다. 아키텍처와 사용자 계약은 기존 공개 문서에, 실제 집계와 면접 기록은 비공개 로컬에 쓴다.

## 프로젝트 구조

- `apps/api/src/main/java/com/parkpredict/api/{parking,importer}` 및 일치하는 테스트 패키지
- `apps/api/src/main/resources/db/migration/V3__add_parking_spatial_search.sql`
- [연구](research.md), [데이터 모델](data-model.md), [REST 계약](contracts/search.md), [검증 절차](quickstart.md)

## 구현 순서

1. Q 타입과 OpenAPI 의존성, V3 보존 필드·geography GiST를 준비한다. 이관은 승인 원천 전체 재실행으로 수행한다.
2. 목록은 Projection, 상세는 단일 조회를 사용한다. 동적 필터는 Querydsl이 하고 범위·거리의 SQL 함수는 Hibernate 함수 기여자가 연결한다.
3. 기존 모드형 목록 계약과 상세 경로를 구현하고 지도·반경 전용 진입점도 같은 유스케이스를 사용한다. 맵은 limit+1, 목록·반경은 자료 판본·조건·정렬값·UUID의 키셋 커서를 쓴다.
4. 자동화 통합 테스트를 시행한다. 실제 원천 재실행 전후의 ID·좌표 상태, 대표 주소 대조, DB 전용 검색·OpenAPI를 확인한다. 격리 벤치마크에서 결과와 계획을 비교한다.
