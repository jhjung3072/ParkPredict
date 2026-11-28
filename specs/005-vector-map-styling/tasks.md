# 구현 및 검증 작업

- [x] T001 공식 지도·지역 스키마·정책과 파생 스타일을 적용한다. FR-001, FR-006, SC-004 · `apps/web/public/map-styles`
- [x] T002 [US1] 공통 도구·설정·엔진 경계 및 Kakao 지연 마운트를 구현한다. FR-001, FR-002, SC-001 · `apps/web/src/widgets/parking-explorer`
- [x] T003 [US2] GeoJSON과 클러스터, 시설·목적지·지리 반경, 3D 및 전환 복원을 구현한다. FR-002, FR-003, FR-005, SC-001, SC-002 · `apps/web/src/widgets/parking-explorer`
- [x] T004 [US2] 장소 응답 보존 제한과 기존 조회 조건을 검증한다. FR-004, SC-002 · `apps/web/src/features/destination-search`
- [x] T005 [US3] 오류 복구, 접근성, 양쪽 엔진 회귀 테스트를 검증한다. FR-006, FR-007, SC-004 · `apps/web/tests`
- [x] T006 실제 국내 지도와 PostGIS 브라우저를 검증한다. FR-007, SC-001, SC-003 · `apps/web/tests/e2e`
- [ ] T007 실제 Kakao 전체 흐름과 무료 자격을 확인한다. FR-007, SC-001 · `specs/004-interactive-parking-map/tasks.md`
- [x] T008 스크린샷을 확인하고 시각 개선 및 측정과 개인 기록을 남긴다. FR-007, SC-003 · `.portfolio-local`
- [x] T009 전체 Quality Gate, 리뷰, 공용 설명과 라이선스·키 제외를 확인한다. FR-007, SC-004 · `docs/architecture/frontend.md`

T001 이후 T002–T004를 구현한다. T005는 외부 인증과 독립적으로 실행한다. T006과 T008의 MapLibre 확인은 T007의 계정 확인과 독립적이다.

2026-11-28 실제 OpenFreeMap·PostGIS의 마커, 클러스터 확대, 반경, 지도 전환과 6개 화면 크기를 확인했다. 로컬 Quality Gate 8개, JUnit 40개, Vitest 28개, Playwright 15개, 실제 PostGIS Smoke 2개, Harness 8개 및 라이브 OpenAPI 일치 검사를 통과했다. Playwright에는 키보드와 axe 검사가 포함된다. 배포 빌드의 청크와 Worker를 정적으로 확인했으며 배포 서버의 브라우저 지표는 실행 제한으로 미측정이다. T007의 실제 카카오 마커·반경·리사이징과 전환 근거는 확보했다. 실제 클러스터와 무료 쿼터 자격·잔여량은 [STEP 9 T006](../004-interactive-parking-map/tasks.md)에 남아 있다.
