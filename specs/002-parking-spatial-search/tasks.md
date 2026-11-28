---
description: "주차장 공간 검색 구현 작업"
---

# 작업 목록. 주차장 공간 검색

**입력** [명세](spec.md), [계획](plan.md), [연구](research.md), [모델](data-model.md), [검색 계약](contracts/search.md)

## 1단계. 설정

- [x] T001 `apps/api/build.gradle.kts`에 Querydsl APT와 springdoc을 연결하고 Q 클래스 생성을 검증한다. FR-004, FR-006
- [x] T002 공식 좌표 근거 및 기존 DB 상태를 확인하고 `docs/research/parking-data-sources.md`에 기록한다. FR-001

## 2단계. 좌표 복구

- [x] T003 [US1] `apps/api/src/test/java/com/parkpredict/api/importer/`에 원천 보존·도서 좌표·동일 판본 테스트를 추가한다. FR-002, SC-001
- [x] T004 [US1] V3, `ParkingRecordNormalizer.java`, `ParkingCatalogPublisher.java`에서 검증 및 멱등 보강을 구현한다. FR-001, FR-002
- [x] T005 [US1] 승인 원천 전체 재실행 후 안정 ID·SRID·타입과 지역 표본을 검증한다. SC-001

## 3단계. 검색 API

- [x] T006 [US2] `apps/api/src/test/java/com/parkpredict/api/parking/ParkingSearchIntegrationTest.java`에 공간·복합 조건 테스트를 추가한다. FR-003, SC-002
- [x] T007 [US2] `parking` 모듈에서 Hibernate 공간 함수와 Querydsl Projection·동적 조건을 결합한다. FR-003, FR-004
- [x] T008 [US3] `parking` 모듈에서 입력·상세·커서·오류·OpenAPI를 구현하고 HTTP와 SQL 개수를 검증한다. FR-005, FR-006, SC-002, SC-004

## 4단계. 실측과 검증

- [x] T009 실제 데이터 API Smoke와 격리 인덱스·거리 실행 계획을 측정한다. 로컬 기록을 추가한다. FR-007, SC-003
- [x] T010 README·API·DB·로드맵과 001 좌표 관련 문서를 갱신하고 전체 Quality Gate, 리뷰, Git 비공개 검사를 실행한다. FR-007

## 의존성과 제공 순서

T001과 T002 완료 후 T003·T004를 실행한다. T005는 좌표 구현과 테스트 성공을 전제로 한다. T006 다음 T007·T008을 구현하고 T009 및 T010을 실행한다.
