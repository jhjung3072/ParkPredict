# 수동 Import 검증 순서

저장소 루트에서 자동화 검증과 승인 키를 쓰는 수동 실행을 각각 수행합니다.

## 자동화 검증

1. Java 25, Node.js 24, pnpm 10과 Linux Docker Engine을 준비합니다. Spring API 또는 로컬 Compose의 주차장 데이터에 의존하지 않습니다. [로컬 인프라](../../docs/engineering/local-infrastructure.md)
2. `pnpm test:api`로 로컬 원천 대역을 사용하는 파싱·페이징·실패 테스트 및 독립 PostgreSQL/PostGIS 테스트를 실행합니다. 운영 API 키가 없거나 외부 인터넷이 차단된 경우에도 원천 호출 대역 테스트를 실행할 수 있어야 합니다. Docker 이미지가 사전에 준비되지 않았다면 테스트 러너의 이미지 확보는 별도 전제입니다.
3. 복수 페이지 최초, 동일 자료 3회, 기존 변경·신규 혼합, 더 오래된 판본, 중간 페이지 오류, DB 쓰기 실패, 동시 명령 케이스의 결과를 [수용 기준](spec.md)과 대조합니다.
4. `pnpm verify:architecture`, `pnpm test:harness`, 구현 완료 시 `pnpm verify`로 기존 흐름과 함께 검사합니다.

## 승인 키를 사용하는 수동 Smoke

1. [공식 전국 표준데이터](https://www.data.go.kr/data/15012896/standard.do)에서 활용을 신청하고 `.env`에 `PUBLIC_DATA_SERVICE_KEY`를 설정합니다. 키 값은 터미널 출력·명령 인자·저장소에 남기지 않습니다.
2. 개발계정의 남은 한도와 [승인 응답 계약](../../docs/research/parking-data-sources.md#a-전국주차장정보표준데이터)을 확인합니다. 공식 제공 표준에서 이 원천의 WGS84를 확인해 기본값으로 적용합니다. 필요하면 `PUBLIC_DATA_WGS84_CONFIRMED=false`로 좌표 생성을 보류할 수 있습니다.
3. 아래 명령으로 PostgreSQL을 시작하고 Import를 실행합니다.

   ```sh
   docker compose up --wait --wait-timeout 180 postgres
   pnpm data:import
   ```

4. 종료 코드 0 및 `IMPORT_RESULT` 상태 `SUCCEEDED`를 확인합니다. PostgreSQL의 `parkpredict.import_run` 집계와 `parkpredict.parking_lot`의 시설 수·좌표 상태를 대조합니다. 안정 ID, 재실행과 실패 검증은 고정 fixture로 수행합니다. [CLI 계약](contracts/import-cli.md)

STEP 6의 승인 키 최초 게시에서는 좌표를 보류했습니다. STEP 7은 공식 표준 근거와 안전한 재가져오기를 적용합니다. [공간 검색 데이터 모델](../002-parking-spatial-search/data-model.md)

정식 키가 없을 때는 2~3단계를 차단 상태로 기록합니다. STEP 4의 공개 미리보기는 실제 성공 API 응답을 대체하지 않습니다.
