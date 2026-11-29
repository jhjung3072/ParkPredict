# 구현 및 검증 작업

- [x] T001 FR-001 공식 표준과 운영기관, 저장 데이터와 달력을 분석한다. `research.md`
- [x] T002 [US1] FR-002, FR-003, SC-001 순수 요금·운영 정책을 구현한다. `apps/api/src/main/java/com/parkpredict/api/pricing` · data-model.md Session.arrivalAt, Session.durationMinutes, FeeEstimate.amountWon, FeeEstimate.status, FeeEstimate.operatingStatus, FeeBreakdown
- [x] T003 [US1] FR-004, SC-002 일괄 API·선택 시설 그래프·OpenAPI를 연결한다. `apps/api/src/main/java/com/parkpredict/api/pricing` · data-model.md FeeSeries.segments
- [x] T004 [US1] FR-005, SC-002 주차 예정 조건과 확정 URL·Query를 적용한다. `apps/web/src/features`
- [x] T005 [US2] FR-006, SC-003 세 지도 모드와 지도 가격 갱신을 구현한다. `apps/web/src/widgets/parking-explorer`
- [x] T006 [US3] FR-007, SC-003 현재 가격순·상세 근거·접근 가능한 지연 SVG를 구현한다. `apps/web/src/widgets/parking-explorer`
- [x] T007 FR-008, SC-001, SC-002 도메인, 실제 DB 및 기존 검색·현황과 OpenAPI를 검증한다. `apps/api/src/test`
- [x] T008 FR-001, FR-008, SC-004 전국 실데이터 지원률과 단가·성능을 검사한다. `.portfolio-local`
- [x] T009 FR-008, SC-003, SC-004 지도 렌더·브라우저·접근성, 화면 개선과 기록을 확인한다. `apps/web/tests` · `.portfolio-local`
- [x] T010 FR-008 최종 Quality Gate·리뷰·공개 문서·Git 검사를 실행한다. `docs`

T001 이후 API 정책과 UI는 계약에 맞춰 진행한다. 카카오 요금 표시는 테스트 SDK로 확인했다. 카카오 공식 무료 쿼터·실제 클러스터, 서울 TLS·실시설 매핑 검증은 기존 후속 범위다.
