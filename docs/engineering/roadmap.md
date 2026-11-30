# 개발 로드맵

1. 전국 기본정보를 Windows 로컬에서 명시적으로 가져오고 게시합니다. [첫 Import](../../specs/001-import-parking-basics/spec.md)
2. 검색·시설 상세와 관제형 작업공간을 웹에 연결하고 Kakao 지도, 지도 영역 및 목적지 반경을 적용합니다. [웹 탐색 명세](../../specs/003-frontend-foundation/spec.md) · [지도 탐색 명세](../../specs/004-interactive-parking-map/spec.md)
   - STEP 9-1. MapLibre 기반 전문 관제 지도 및 커스텀 벡터 스타일 구축. [벡터 지도 명세](../../specs/005-vector-map-styling/spec.md)
3. STEP 10에서 명시적 서울 현황 조회와 Redis 캐시를 구현합니다. 공식 HTTPS와 승인 응답을 확인하면 실제 시설 매핑을 검토합니다. [현황 명세](../../specs/006-realtime-parking-availability/spec.md)
   - STEP 10-1. 한국교통안전공단의 보고 잔여면과 기존 서울 관측을 출처별로 연결합니다. [다중 원천 명세](../../specs/008-ts-parking-availability/spec.md)
   - STEP 11. 실제 카탈로그에서 예상 시간제 요금을 계산하고 지도·목록·상세·그래프에 표시합니다. [요금 명세](../../specs/007-parking-fee-estimation/spec.md)
   - STEP 12. 예상 비용·거리·운영 여부·검증된 최신 현황을 활용하는 추천과 최대 3개 시설 비교를 제공합니다. [추천 명세](../../specs/009-parking-recommendation/spec.md)
4. STEP 13에서 Apache Kafka로 검색·선택·현황·요금·추천 실행·프리셋 확정·비교를 기록합니다. [이벤트 명세](../../specs/010-kafka-interaction-events/spec.md)
5. STEP 14는 탐색 이벤트와 PostGIS 시설 좌표를 이용해 탐색 행동을 집계하고 지도에 표시합니다. [탐색 활동 분석](exploration-analytics.md)
6. STEP 15는 Spring Boot·Kafka·PostgreSQL·Redis를 로컬에서 관측하고 탐색 행동 요약 조회의 쿼리 비용을 줄입니다. [관측과 성능 검증](observability.md)

## Apache Kafka 완료 조건

- KRaft 모드 Docker Compose 구성과 Spring Kafka Producer·Consumer를 통합합니다. 로컬 Windows에서 필요할 때 Kafka를 실행합니다. Import의 실행과 게시 트랜잭션은 브로커를 사용하지 않습니다.
- Consumer Group과 Partition 기준, Offset 커밋 시점, 중복 처리 방지, Retry, Dead Letter Topic과 Consumer Lag 모니터링을 구성합니다. 이벤트 유실 허용 범위, 전달 보장 및 멱등성 정책은 기능 명세에서 결정합니다.
- 허용된 검색 조건과 식별자만 이벤트에 담습니다. 실제 사용자 데이터와 테스트·부하 검증용 자료를 구분하고 불필요한 개인정보를 수집하지 않습니다.
- 카카오 장소 제안의 이름·좌표·원문과 외부 장소 식별자는 Kafka 이벤트 및 장기 집계에서 제외합니다.
- 목적지 확정, 지도 영역 확정, 반경 조회, 시설 또는 추천 선택과 상세 조회에서 분석 이벤트의 의미를 정의합니다. 이동·리사이징 같은 SDK 고빈도 이벤트의 집계 필요성은 별도 명세에서 검토합니다.
- Testcontainers로 실브로커 발행과 저장, 재시도·DLT, 중복 이벤트, 오프셋, 그룹 재할당 및 핵심 요청의 장애 격리를 검증합니다.
