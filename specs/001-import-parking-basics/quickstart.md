# 수동 Import 검증 순서

이 문서는 **구현 이후** 실행할 절차를 정의합니다. 현재 동작하는 명령은 인프라와 기존 Harness이며 `pnpm data:import`는 구현 예정입니다.

## 자동화 검증

1. Java 25, Node.js 24, pnpm 10과 Linux Docker Engine을 준비합니다. Spring API 또는 로컬 Compose의 주차장 데이터에 의존하지 않습니다. [로컬 인프라](../../docs/engineering/local-infrastructure.md)
2. `pnpm test:api`로 로컬 원천 대역을 사용하는 파싱·페이징·실패 테스트 및 독립 PostgreSQL/PostGIS 테스트를 실행합니다. 운영 API 키가 없거나 외부 인터넷이 차단된 경우에도 원천 호출 대역 테스트를 실행할 수 있어야 합니다. Docker 이미지가 사전에 준비되지 않았다면 테스트 러너의 이미지 확보는 별도 전제입니다.
3. 복수 페이지 최초, 동일 자료 3회, 기존 변경·신규 혼합, 더 오래된 판본, 중간 페이지 오류, DB 쓰기 실패, 동시 명령 케이스의 결과를 [수용 기준](spec.md)과 대조합니다.
4. `pnpm verify:architecture`, `pnpm test:harness`, 구현 완료 시 `pnpm verify`로 기존 흐름과 함께 검사합니다.

## 승인 키를 사용하는 수동 Smoke

1. [공식 전국 표준데이터](https://www.data.go.kr/data/15012896/standard.do)에서 활용을 신청하고 `.env`에 `PUBLIC_DATA_SERVICE_KEY`를 설정합니다. 키 값은 터미널 출력·명령 인자·저장소에 남기지 않습니다.
2. 읽기 전용 요청으로 작은 범위의 1~2페이지를 확인합니다. 보안 경로, 성공 envelope, 전체 건수 키, 유효 페이지 크기, 페이지 순서·중복, 타입·빈값·공식 매핑, CRS, 오류 본문과 쿼터를 기록합니다. 필요할 때만 공급처에 순서·완전성 계약을 추가 확인합니다. 이번 설계 단계에는 실행하지 않았습니다.
3. 검증된 계약이 반영되면 `pnpm infra:up` 후 저장소 루트에서 최초 `pnpm data:import`를 명시적으로 실행합니다. 완료 결과, 해당 고정 키의 시설 수와 좌표, 반복 실행의 동일 내부 ID를 확인합니다. 실키 부담이 있는 경우 재실행·실패 검증은 고정 fixture로 수행합니다. 부분 실패 유도는 운영 원천을 사용하지 않습니다.
4. 정상 서버 시작에서 Import가 발생하지 않고, `pnpm data:import` 명령이 작업 후 종료하는지 확인합니다. [CLI 계약](contracts/import-cli.md)

정식 키가 없을 때는 2~3단계를 차단 상태로 기록합니다. STEP 4의 공개 미리보기는 실제 성공 API 응답을 대체하지 않습니다.
