# 공간 검색과 장소 계약

기존 [공간 검색 계약](../../002-parking-spatial-search/contracts/search.md)의 `/map`과 `/nearby`를 사용한다. `/map`의 레코드 최대 300은 해당 조회 한도이며 총수가 아니다. 반경은 300·500·1,000·2,000m UI와 공유 URL의 백엔드 허용 범위를 구분한다. 좌표 순서는 Java API 파라미터 경도·위도, Kakao LatLng 생성자는 위도·경도다.

`GET /api/v1/places/search?query=서울역&page=1&limit=8`에서 trim 후 1~100자, 페이지 1~3, 응답 최대 15건을 허용한다. 내부 응답은 `items`와 `hasNext`다. 각 항목은 `id,name,address,roadAddress,longitude,latitude`를 제공한다. 오류 응답은 RFC 9457과 ParkPredict 코드 형식을 따르며 인증키와 원천 오류 본문을 반환하지 않는다.

| HTTP | 코드 |
| --- | --- |
| 400 | `INVALID_REQUEST` |
| 429 | `PLACE_QUOTA` |
| 502 | `PLACE_AUTH`, `PLACE_RESPONSE` |
| 503 | `PLACE_UNCONFIGURED`, `PLACE_TEMPORARY` |

검색 응답은 브라우저와 프록시에서 `no-store`다. 장소 제공자 요청의 연결과 읽기 제한은 각각 2초이며 인증·쿼터·잘못된 응답은 자동 재시도하지 않는다. 일시적 네트워크 오류와 게이트웨이 오류는 최대 한 번 재시도한다.
