# 지도 검증 절차

1. 루트의 `KAKAO_JS_KEY`를 연결하고 실제 URL의 JavaScript SDK 도메인과 앱 무료 적용 상태를 카카오 앱 관리에서 확인한다. REST 키는 Spring 설정으로 제공한다.
2. `pnpm infra:up`으로 기존 로컬 볼륨의 PostgreSQL·Redis를 시작한다. `pnpm dev`로 API와 웹을 실행하고 등록한 주소를 브라우저에서 연다. 키 설정이 없는 경우에도 주차장 목록과 상세를 사용할 수 있다.
3. 영역 버튼, 장소 선택, 반경, 마커와 목록, 패널 조작, 뒤로 가기 및 직접 URL을 검증한다. SDK와 장소 응답이 각각 성공해도 무료 쿼터는 앱 정보의 배지·잔량으로 확인한다.
4. `pnpm verify`, `pnpm test:e2e`, 라이브 `pnpm api:schema:check`를 실행한다. 실제 SDK와 합성 어댑터의 결과는 구분한다.
5. PostGIS만 검증할 때는 연결하려는 API를 실행한 뒤 `pnpm --filter web dev`로 루트의 카카오 공개 설정을 주입하지 않는 웹을 시작하고 `pnpm test:e2e:live`를 사용한다. 기본 포트와 다르면 API에는 `PARKPREDICT_API_ORIGIN`, 웹에는 `PARKPREDICT_WEB_URL`을 적용한다.
