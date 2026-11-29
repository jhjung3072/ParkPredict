# 추천 REST 계약

`POST /api/v1/parking-lots/recommendations/query`는 ids 1~300개, destination의 WGS84 longitude와 latitude, radiusMeters 1~10,000, 오프셋이 있는 arrivalAt, durationMinutes 1~1,440, mode, 필요시 CUSTOM weights와 partialScope를 받는다. UUID는 중복 제거한다. partialScope는 클라이언트가 알고 있는 부분 조회 여부다. 결과는 항상 전달된 후보 집합을 기준으로 한다.

결과는 평가·정상 추천·확인·제외 건수, 평가 시각, 가중치와 평가 기준별 그룹을 포함한다. 항목은 DB 거리·예상 요금·운영·캐시 현황과 기준별 점수·실제 가중치·기여도·사유를 제공한다. 그룹 안에서만 순위의 의미가 있다. 검증 실패는 400, DB 불가 시 503, Redis 오류는 200 부분 결과다. 응답은 no-store다.

비교는 같은 응답에서 최대 세 UUID를 선택해 값과 조건을 공유한다. 시설별 재요청이나 별도 비교 계산은 필요하지 않다.
