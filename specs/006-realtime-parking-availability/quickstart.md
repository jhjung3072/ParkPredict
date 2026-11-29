# 로컬 확인

1. `pnpm infra:up`, `pnpm dev`로 개발 API와 웹을 연결한다.
2. 승인 키와 공식 HTTPS 원천이 확인된 경우 `pnpm data:link:seoul`로 후보를 확인한다. 재검토하고 `pnpm data:link:seoul --apply`로 확실한 연결만 적용한다.
3. 검색 결과의 주차 현황 조회 버튼으로 목록·지도·상세를 확인한다. 키가 전달되는 공식 HTTPS 경로가 확인되기 전에는 문서화한 모의 입력을 테스트에서 사용한다.
4. `pnpm verify`, `pnpm test:e2e`, `pnpm test:e2e:live`, `pnpm api:schema:check`로 확인한다.
