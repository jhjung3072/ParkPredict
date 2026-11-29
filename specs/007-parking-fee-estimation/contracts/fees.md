# 요금 계약

- `POST /api/v1/parking-lots/fee-estimates/query`는 `ids, arrivalAt, durationMinutes`를 받는다. 1~300개 UUID를 검증하고 중복을 제거한다. 응답에는 Session, KRW, 시설별 상태·근거·원천 날짜·운영 상태가 있다. 없는 UUID는 항목 상태다.
- `POST /api/v1/parking-lots/{id}/fee-estimates/series`는 `arrivalAt, maxDurationMinutes`를 받는다. 시설 정책 하나를 읽고 정수 분 경계의 연속 금액 구간을 최대 1,440개 반환한다. 없는 시설은 404이다.
- 두 계약은 `Cache-Control: no-store` 및 공통 Problem Detail을 사용한다. 도착은 분 단위 ISO 8601 오프셋 시각, 응답은 +09:00이다. 주차 기간에 대한 운영 판단은 실제 입출차 보장으로 해석하지 않는다.
