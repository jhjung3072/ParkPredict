# 예상 요금 검증

1. `pnpm infra:up`, `pnpm dev` 후 실제 주차장 목록을 연다.
2. 주차 예정 조건의 KST 날짜·시각과 체류 시간을 확정한다. 예상 요금 모드, 불러온 범위 가격순과 상세 그래프를 연다.
3. `pnpm verify`, `pnpm test:e2e`, `pnpm test:e2e:live`, `pnpm api:schema:check`를 실행한다.
4. 실제 공공 데이터 결과와 합성 경계·장애 검증을 구분한다. 공식 카카오 무료 자격과 실제 실행 제약은 이전 검증 상태를 따른다.
