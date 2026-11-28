---
description: "전국 주차장 기본정보 수동 Import 구현 작업"
---

# 작업 목록. 전국 주차장 기본정보 수동 Import

**입력** [명세](spec.md), [계획](plan.md), [연구](research.md), [모델](data-model.md), [CLI 계약](contracts/import-cli.md), [검증 절차](quickstart.md)

작업 번호는 의존 순서입니다. 사용자 스토리별 테스트는 해당 구현 전에 작성하고 실패를 확인합니다. 완료되지 않은 작업은 빈 체크박스로 유지합니다.

## 1단계. 설정

- [x] T001 `.env.example`, `apps/api/src/main/resources/application-import.yml`에 Import 전용 설정 계약을 연결하고 기존 의존성의 HTTP·JDBC 적용 범위를 확인한다. `PUBLIC_DATA_SERVICE_KEY`, 환경 우선순위, 비웹 모드와 비밀 미노출을 적용한다. FR-001, FR-008, FR-009
- [x] T002 `apps/api/src/test/resources/fixtures/parking/`에 공식 필드 기반의 가상 페이지와 오류 fixture를 준비하고 실제 API 응답과 구분한다. FR-002, FR-005, FR-009

## 2단계. 공통 기반

- [x] T003 `apps/api/src/main/resources/db/migration/V2__create_parking_import_tables.sql`에 원천·기본정보·실행 테이블과 인덱스를 추가한다. [원천 모델](data-model.md#parking_source)의 `parking_source.source_code`, `parking_source.dataset_id`, `parking_source.display_name`을 적용한다. FR-002, FR-003, FR-007
- [x] T004 같은 V2에서 [시설 모델](data-model.md#parking_lot)의 `parking_lot.id`, `parking_lot.source_code`, `parking_lot.external_id`, `parking_lot.name`, `parking_lot.road_address`, `parking_lot.lot_address`, `parking_lot.ownership`, `parking_lot.lot_type`, `parking_lot.total_spaces`, `parking_lot.location`, `parking_lot.location_status`, `parking_lot.fee_type`, `parking_lot.operating_hours`, `parking_lot.fee_terms`, `parking_lot.manager_name`, `parking_lot.provider_code`, `parking_lot.provider_name`, `parking_lot.reference_date`, `parking_lot.created_at`, `parking_lot.updated_at` 제약을 적용한다. FR-002, FR-003, FR-004, FR-007
- [x] T005 같은 V2에서 [실행 모델](data-model.md#import_run)의 `import_run.id`, `import_run.source_code`, `import_run.status`, `import_run.started_at`, `import_run.finished_at`, `import_run.received_count`, `import_run.inserted_count`, `import_run.updated_count`, `import_run.unchanged_count`, `import_run.duplicate_count`, `import_run.review_count`, `import_run.failed_page_count`, `import_run.reason_code`를 적용한다. FR-005, FR-007
- [x] T006 `apps/api/src/main/java/com/parkpredict/api/parking/ParkingLot.java`, `apps/api/src/main/java/com/parkpredict/api/parking/ParkingLotRepository.java`에 정규화 타입·공간 컬럼의 매핑과 검증된 읽기 경계를 추가한다. 기존 V1과 Hibernate 검증 모드를 유지한다. FR-002, FR-003, FR-004

## 3단계. 최초 수동 Import [US1]

**독립 검증** 빈 DB와 정상·누락·무효가 포함된 다중 페이지 표본에서 최초 게시와 명령 종료를 확인한다.

- [x] T007 [US1] `apps/api/src/test/java/com/parkpredict/api/importer/NationalParkingSourceTest.java`에 성공·다중 페이지·포털 오류·숫자·좌표·기준일 fixture 검증을 추가한다. 수용 1.1·1.3, FR-002, FR-004, FR-009, SC-001
- [x] T008 [US1] `apps/api/src/main/java/com/parkpredict/api/importer/NationalParkingSourceClient.java`에 대역을 교체할 수 있는 조회 경계와 일시 오류·타임아웃에 대한 제한 재시도를 작성한다. FR-005, FR-006, FR-008, FR-009
- [x] T009 [US1] `apps/api/src/main/java/com/parkpredict/api/importer/ParkingRecordNormalizer.java`에 [필드 매핑](data-model.md#원천-필드-매핑)을 적용해 실패 행과 게시 가능한 미확인 필드를 분리한다. FR-002, FR-004, FR-007, SC-001
- [x] T010 [US1] `apps/api/src/test/java/com/parkpredict/api/importer/ImportCommandTest.java`와 `apps/api/src/test/java/com/parkpredict/api/importer/ParkingImportIntegrationTest.java`에 최초 게시, 기본 실행·요청·유휴 원천 호출 0, 명령 종료·요약을 검증하는 테스트를 추가한다. 수용 1.1~1.3, FR-001, FR-004, FR-007, FR-008, SC-001, SC-004, SC-005
- [x] T011 [US1] `apps/api/src/main/java/com/parkpredict/api/importer/ParkingImportStore.java`와 `apps/api/src/main/java/com/parkpredict/api/importer/ParkingImportService.java`에 전용 세션·임시 적재·완전성 검증을 구현한다. `apps/api/src/main/java/com/parkpredict/api/parking/ParkingCatalogPublisher.java`의 게시 경계를 동일 세션에서 호출해 최초 공개 데이터와 성공 이력을 함께 반영한다. FR-003, FR-005, FR-006, FR-007, SC-001
- [x] T012 [US1] `package.json`, `scripts/gradle.mjs`, `apps/api/build.gradle.kts`, `apps/api/src/main/java/com/parkpredict/api/importer/ImportCommand.java`에 [CLI 계약](contracts/import-cli.md)을 연결한다. 명시 인자와 프로파일이 일치할 때만 실행하고 안전한 요약과 종료를 확인한다. FR-001, FR-007, FR-008, FR-009, SC-004, SC-005

## 4단계. 재실행과 원자적 갱신 [US2]

**독립 검증** 초기·최신·동일·과거·충돌·누락을 포함한 자료를 놓고 게시 결과와 안정 ID를 비교한다.

- [x] T013 [US2] `apps/api/src/test/java/com/parkpredict/api/importer/ParkingImportIntegrationTest.java`에 동일 자료 3회, 신규·갱신, 과거 보호·같은 기준일 충돌, 누락 유지, 쓰기 실패 롤백 케이스를 추가한다. 수용 2.1~2.3, FR-003, FR-005, FR-007, SC-002, SC-003, SC-005
- [x] T014 [US2] `apps/api/src/main/java/com/parkpredict/api/parking/ParkingCatalogPublisher.java`에 [판본과 집계](data-model.md#판본-임시-영역과-집계)의 갱신·동일·과거·충돌 판정을 적용한다. 기존 내부 ID를 유지하고 게시 집계를 호출자에게 돌려줘 실행 성공과 함께 커밋한다. FR-003, FR-005, FR-007, SC-002, SC-005

## 5단계. 실패와 동시 실행 [US3]

**독립 검증** 기존 성공 자료를 갖춘 상태에서 중간 페이지·인증·한도·타임아웃·동시 프로세스로 장애를 유도한다.

- [x] T015 [US3] `apps/api/src/test/java/com/parkpredict/api/importer/NationalParkingSourceTest.java`, `apps/api/src/test/java/com/parkpredict/api/importer/ParkingImportIntegrationTest.java`, `apps/api/src/test/java/com/parkpredict/api/importer/ImportCommandTest.java`에 페이지 반복·총수 변경, 장애 종류, 동시 락, DB 연결 종료와 결과의 민감정보 검증을 추가한다. 수용 3.1~3.3, FR-005, FR-006, FR-007, FR-008, SC-003, SC-004, SC-005
- [x] T016 [US3] `apps/api/src/main/java/com/parkpredict/api/importer/ParkingImportStore.java`와 `apps/api/src/main/java/com/parkpredict/api/importer/ParkingImportService.java`에 전체 실패 시 독립 실패 기록, 중단 실행 정리, 잠금·세션 해제, 커밋 불확실 시 재조회와 결과 분기를 완성한다. FR-005, FR-006, FR-007, FR-008, SC-003, SC-004, SC-005

## 6단계. Smoke와 기존 검증

- [x] T017 **승인 키 필요**. [퀵스타트](quickstart.md)대로 읽기 전용 소량 API 요청을 수행하고 `docs/research/parking-data-sources.md`의 응답 구조·페이지 완전성·좌표계 및 한도 상태를 갱신한다. 실제 응답의 비밀 없는 축소 fixture로 `apps/api/src/test/resources/fixtures/parking/`를 검증한다. FR-002, FR-005, FR-008, FR-009
- [x] T018 T017로 계약·범위 확인 후 `apps/api/src/main/java/com/parkpredict/api/importer/NationalParkingSourceClient.java`에 실제 승인 경로를 검증하여 활성화한다. [퀵스타트](quickstart.md)에 첫 운영 Import 결과를 기록한다. FR-001, FR-005, FR-009
- [x] T019 `README.md`, `docs/architecture/data-ingestion.md`와 [퀵스타트](quickstart.md)의 명령·제약을 실제 구현과 일치시키고 `pnpm test:api`, `pnpm verify:architecture`, `pnpm test:harness`, `pnpm verify`를 실행한다. FR-001, FR-007, FR-008, SC-001~SC-005

## 의존성과 제공 순서

- T001–T002 → T003–T006 → US1 → US2 → US3 순서입니다. T003–T005는 같은 마이그레이션이므로 순서대로 작성합니다. 각 사용자 스토리는 별도 fixture로 검증합니다.
- T017이 막혀도 T001–T016 및 T019의 오프라인 검증은 가능하며 운영 원천 활성화 T018은 대기합니다. 운영 근거를 확인하는 T017은 승인 키가 준비되면 앞당길 수 있습니다.
- 자동화 테스트의 원천은 로컬 대역입니다. 실제 승인 키는 일반 테스트, Git, CI에 필요하지 않습니다. 이 작업 목록의 우선순위 P1~P3는 첫 기능 내부 스토리 순서입니다.
