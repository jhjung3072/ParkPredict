# POST /api/v1/parking-lots/availability/query

입력은 `{"ids":["UUID"]}`이고 1~300건을 검증한 후 중복을 제거한다. 기본정보 계약은 그대로 유지한다.

응답은 `items`, `queriedAt`, `cache`, `issue`를 포함한다. 각 항목에 `id`, `status`, `freshness`, `totalSpaces`, `occupiedSpaces`, `availableSpaces`, `occupancyRate`, `observedAt`, `fetchedAt`, `freshUntil`, `usableUntil`, `source`를 반환한다. 미연동과 개별 무효는 정상 일괄 응답의 항목 상태다. Redis 또는 원천 장애도 일괄 부분 오류로 표시하며 DB 및 요청 형식 실패는 공통 Problem Detail을 사용한다.

- 상태는 AVAILABLE, CONGESTED, FULL, STALE, UNKNOWN, UNSUPPORTED, ERROR이다. 클라이언트는 아직 조회하지 않은 NOT_REQUESTED 상태를 별도 표현한다.
- 응답은 `Cache-Control: no-store`이며 사용자가 다시 조회해도 서버 캐시와 재요청 억제를 사용한다. 날짜는 ISO UTC다.
