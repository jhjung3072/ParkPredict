# 구현 및 검증 작업

## 선행 조사와 기반

- [x] T001 FR-002 공식 계약과 공개 표본, HTTPS를 확인한다. `research.md`
- [x] T002 FR-003 매핑과 원천을 Flyway에 추가한다. `apps/api/src/main/resources/db/migration/` · data-model.md Mapping.parkingLotId, Mapping.guideCode, Mapping.liveCode, Mapping.catalogFingerprint, Mapping.evidence

## US1 · 일괄 현황과 화면

- [x] T003 [US1] FR-001, FR-002, FR-004, FR-006 배치 API·원천 시간/수량 규칙을 구현한다. `apps/api/src/main/java/com/parkpredict/api/availability/` · data-model.md Snapshot.rows, Snapshot.fetchedAt, Snapshot.rows.observedAt, Entry.availableSpaces, Entry.occupancyRate
- [x] T004 [US1] FR-001, FR-007, SC-001 조회 훅, 목록·상세·요약과 오류를 적용한다. `apps/web/src/widgets/parking-explorer/`
- [x] T005 [US1] FR-007 두 지도에서 조회 결과를 유지하고 기존 클러스터를 보존한다. `apps/web/src/widgets/parking-explorer/`

## US2 · 동시성 및 장애

- [x] T006 [US2] FR-004, FR-005, FR-006, SC-002, SC-003 원자적 Redis 스냅샷과 요청 통합·쿨다운을 구현한다. `apps/api/src/main/java/com/parkpredict/api/availability/` · data-model.md Snapshot.rows, Snapshot.fetchedAt, Snapshot.cachedAt
- [x] T007 [US2] FR-008 실제 Redis·PostgreSQL 및 모의 HTTP에서 만료와 장애를 검증한다. `apps/api/src/test/`
- [x] T008 [US2] FR-008, SC-005 독립 프로세스 및 지도 성능·브라우저를 검증한다. `apps/web/tests/` · `.portfolio-local/`

## US3 · 수동 시설 연결

- [x] T009 [US3] FR-003, SC-004 후보 판정·수동 명령·명령 반복을 검증한다. `apps/api/src/main/java/com/parkpredict/api/availability/` · data-model.md Mapping.guideCode, Mapping.liveCode, Mapping.parkingLotId, Mapping.catalogFingerprint, Mapping.evidence

## 마무리

- [ ] T010 FR-002, FR-008 승인 키·공식 HTTPS에서 전체 실제 연동을 소량 검증한다. `research.md`
- [x] T011 FR-007, FR-008, SC-001, SC-005 브라우저·접근성·생성 타입·Quality Gate·리뷰와 공개 문서를 확인한다. `docs/` · `apps/web/tests/`

선행 T001~T002 이후 시설 연결, API·캐시, UI를 구현할 수 있다. T007~T008은 구현을 검증하고 T010은 외부의 공식 전송 지원 여부에 의존한다.

2026-11-29에 Flyway V1~V4, 로컬 Quality Gate 8개, JUnit 61개, Vitest 31개, Playwright 18개, 실제 PostGIS·Same-Origin Smoke 3개, Harness 8개 및 OpenAPI 스키마·타입 일치를 확인했다. 브라우저에서 실제 OpenFreeMap, 키보드·axe, 합성 현황 응답과 6개 화면 크기를 확인했다. T010은 공식 서울 HTTPS 경로 확인과 승인 키 응답으로 전체 시설 수·매핑·실제 표시를 검증해야 한다. 로컬 DB의 실제 서울 매핑은 0건이다. 카카오 검증은 테스트 어댑터를 사용했고 실제 카카오 클러스터와 계정 무료 쿼터는 이전 단계에서 이어지는 미검증 항목이다. 배포 빌드는 성공했고 배포 런타임 지표와 원격 CI 실행은 미확인이다.
