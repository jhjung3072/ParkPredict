# 다중 원천 현황 계약

기존 POST /api/v1/parking-lots/availability/query와 300 UUID 한도를 유지한다. REPORTED의 reportedAvailableSpaces는 0을 포함하는 면수이며 source는 TS-15099883이다. observedAt, availableSpaces, occupiedSpaces, occupancyRate, freshUntil은 null이다. fetchedAt은 API 수신 시각이다. usableUntil 이후 보고값을 숨긴다. UNLINKED는 미검증 매핑이고 UNSUPPORTED는 원천에서 미지원으로 식별한 상태에 예약한다. 배치 cache는 사용한 원천의 대표 상태, issue는 일부 원천 실패에도 설정될 수 있다.
