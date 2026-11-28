# 실행과 검증

1. `pnpm test:api`로 독립 PostGIS와 HTTP 계약 및 Import 회귀를 검증한다.
2. 개발 PostgreSQL을 실행하고 승인 키가 준비된 경우 `pnpm data:import`로 좌표를 복구한다. 수신 집계와 `parking_lot`의 위치 상태·Point 타입·SRID 및 안정 ID를 비교한다.
3. 로컬 API에서 `/api/v1/parking-lots/nearby?longitude=126.978&latitude=37.5665&radiusM=500`과 상세 계약, `/v3/api-docs`, `/swagger-ui/index.html`을 확인한다.
4. 격리된 데이터에 `EXPLAIN (ANALYZE, BUFFERS)`를 적용하고 결과 동일성을 먼저 검증한다. `pnpm verify`와 Git 확인으로 마무리한다.
