# 현황 데이터 모델

| 항목 | 의미 |
| --- | --- |
| Mapping.parkingLotId | 내부 UUID. 한 UUID와 한 원천 현황 코드가 1:1이다. |
| Mapping.guideCode | OA-13122의 동일 시설로 검증한 코드다. |
| Mapping.liveCode | OA-21709의 유일한 코드다. |
| Mapping.catalogFingerprint | 전국 시설의 이름·주소·유형·면수·좌표 변경 시 자동 연결을 중단하는 검사값이다. |
| Mapping.evidence | 검증한 서울 시설명·주소·유형·면수 및 검증 방법·시각이다. 다른 구획을 합산하지 않는다. |
| Snapshot.rows | 서울 원천 조회에서 검증한 외부 코드별 자료다. 전체 페이지 성공 후 게시한다. |
| Snapshot.fetchedAt | 스냅샷 서버 수신 시각. 저장·갱신 판단과 개별 시설 시각을 분리한다. |
| Snapshot.cachedAt | Redis 게시 직전에 기록한다. 물리 TTL은 게시 성공에서 시작한다. |
| Snapshot.rows.observedAt | 원천 업데이트 가리키는 UTC 시각. 관측 실패 시 null이다. |
| Entry.availableSpaces | 유효한 같은 원천 행의 전체 면수에서 점유 차량 수를 뺀 값. 오래되거나 확인 불가하면 null이다. |
| Entry.occupancyRate | 유효한 점유율 0~1. 단위는 비율이다. |

DB에는 검증 연결만 유지한다. Redis에는 정상 스냅샷 한 개와 단기 잠금·실패 억제 키를 둔다. 원천 이력은 수집하지 않는다.
