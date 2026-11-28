# 검증

1. `pnpm infra:up`, `pnpm dev`로 실제 로컬 데이터를 연결한다.
2. 기본 다크에서 영역 검색을 확정하고 지도 시설과 목록을 선택한다. 라이트, 3D, 북쪽 복원, 카카오 선택과 목록 대체를 확인한다.
3. 위치·영역·선택 보존, 모바일 전환, 키보드, 출처를 확인한다.
4. `pnpm verify`, `pnpm test:e2e`, `pnpm test:e2e:live`, `pnpm api:schema:check`를 실행한다. 실지도 검증과 테스트 지도 결과를 구분한다.
