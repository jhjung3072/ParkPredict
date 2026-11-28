# 주차장 검색 계약

[기존 API 계약](../../../docs/api/overview.md)의 `GET /api/v1/parking-lots`와 `GET /api/v1/parking-lots/{id}`를 적용한다. 목록에 모드 `list`(기본), `bbox`, `radius`를 지원하며 `/map`과 `/nearby`는 각각 공간 모드의 직접 진입점이다.

- `name`과 `address`는 대소문자 무관 부분 일치. `address`는 도로명·지번 중 하나에 적용한다. `ownership`, `lotType`, `feeType`, `minSpaces`, `accessibleParking`, `validLocation`을 결합한다. 미확인 값은 해당 필터를 충족하지 않는다.
- WGS84 경도 ±180, 위도 ±90. bbox는 양 축이 증가해야 하고 최대 각 2도다. `destinationLongitude`, `destinationLatitude`는 bbox의 선택 거리 기준이다. 반경 `radiusM`(별칭 `radiusMeters`)은 1~10,000m, 중심 좌표가 필요하다.
- 목록과 반경 기본 30건·최대 100건, bbox 기본 및 최대 300건. 객체 `items,nextCursor,truncated`를 반환한다. bbox에 커서는 없으며 한도를 넘으면 잘림을 표시한다.
- `sort=id|name|spaces|distance`. 기본은 목록·지도 ID 오름차순, 반경 거리 오름차순. 면수는 큰 값부터, null은 뒤로 배치한다. 모든 정렬의 동점은 UUID 오름차순이다. 거리 정렬은 중심점이 필요하다.
- 응답의 `distanceM`은 타원체 직선거리 미터이며 계산 기준 없으면 null. 상세는 좌표 상태, 주소, 출처, 기준일 및 운영·요금 단면을 반환한다.
- 적용 조건과 정렬이 다른 커서는 400, 게시 판본 변경은 409. UUID 미존재는 404. 일관된 `application/problem+json`을 사용한다.
- `/v3/api-docs` 및 `/swagger-ui/index.html`에서 실행 계약을 확인한다.
