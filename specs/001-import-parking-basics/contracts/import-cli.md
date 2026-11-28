# 수동 Import CLI 계약

**구현 예정**. 진입점은 저장소 루트 `pnpm data:import`이며 공개 HTTP 엔드포인트는 제공하지 않습니다. `.env`의 `PUBLIC_DATA_SERVICE_KEY`와 기존 PostgreSQL 연결 설정을 개발자가 로컬에서 제공하고, 운영체제 환경 변수가 우선합니다. 인자, 파일 및 로그에 인증키를 표시하지 않습니다. Redis와 API·웹 서버 실행이 필요하지 않습니다.

| 상황 | CLI 결과 |
| --- | --- |
| 전 페이지 확인 및 반영 완료 | 0으로 종료. 신규·갱신·유지·중복·검토·수신 수와 실행 ID, 시각 출력 |
| 키, 원천 계약 또는 DB 설정 부족 | 비-0, `CONFIGURATION`. 외부 호출 및 게시 없음 |
| 동일 원천 잠금 보유 | 비-0, `IMPORT_ALREADY_RUNNING`. 외부 호출 및 실행 행 생성 없음 |
| 인증 오류 또는 포털 오류 | 비-0. `SOURCE_AUTH`, `SOURCE_LIMIT`, `SOURCE_TIMEOUT`, `SOURCE_RESPONSE` 중 분류 |
| 유효하지 않은 전체 범위 | 비-0, `INCOMPLETE_SOURCE`. 해석 가능한 페이지의 반복, 총수 불일치나 범위 판단 불가로 게시 보류. 본문 해석 자체의 실패는 `SOURCE_RESPONSE` |
| DB 실패 | 비-0, `DATABASE`. 커밋 성공 여부를 재조회할 수 없으면 `COMMIT_UNKNOWN`으로 표시 |
| 이전 프로세스 비정상 종료 발견 | 다음 수동 실행이 잠금을 얻은 뒤 기존 실행을 `INTERRUPTED`와 `INTERRUPTED` 사유로 정리 |

종료 결과에는 파싱 가능한 한 줄 `IMPORT_RESULT {…}`을 출력합니다. 객체 필드는 `runId`(미생성 시 null), `source`, `status`, `reason`(성공 시 null), `startedAt`, `finishedAt`, `received`, `inserted`, `updated`, `unchanged`, `duplicates`, `reviewed`, `failedPages`, `lastSuccessfulAt`입니다. 실행 전 실패의 시각과 DB에서 확인할 수 없는 값은 null을 허용합니다. `status`는 결과 표시에서 `SUCCEEDED`, `FAILED`, `UNKNOWN`으로 구분합니다. `UNKNOWN`은 커밋 여부 미확인이며 DB의 기존 성공 기록을 덮어쓰지 않습니다. 원천 행, 요청 URL, 키, 스택은 요약에 포함하지 않습니다. 관련 행의 검토는 정상 전체 반영을 막지 않으며 검토 수에 드러납니다. [집계와 상태 정의](../data-model.md)
