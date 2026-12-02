# 백엔드 모듈과 계산 규칙

단일 Spring Boot 애플리케이션에 기능 경계를 둡니다. 전체 배치와 데이터 경로는 [아키텍처 개요](overview.md)에 있습니다.

```mermaid
flowchart LR
    I[importer] --> P[parking]
    I --> N[전국 원천 클라이언트]
    F[pricing] --> P
    A[availability] --> P
    A --> S["서울·한국교통안전공단 클라이언트 및 Redis"]
    R[recommendation] --> P
    R --> F
    R --> A
    L[place] --> X[Kakao Local]
    E[analytics] --> K[Kafka]
    K --> E
    E --> D[PostgreSQL]
    E -. 시설 카탈로그 조회 .-> P
```

| 모듈 | 책임과 공개 경계 | 트랜잭션 |
| --- | --- | --- |
| `parking` | 시설과 출처 소유. 기본 목록·상세 조회, 검증된 서울 매핑 조회, Import 게시 경계 제공 | 검색·상세는 읽기 전용. Import가 요청한 공개 반영은 전용 세션의 최종 트랜잭션에 참여 |
| `importer` | 명시적인 CLI에서 원천 읽기, 검증·정규화, 완전성 판단, 결과 기록 | 원천 잠금은 전 세션. 임시 영역에 페이지별 짧은 쓰기. 원격 대기 중 트랜잭션 없음 |
| `place` | 목적지 키워드 검증과 Kakao Local 화면용 응답 변환 | DB 트랜잭션 없음 |
| `pricing` | 시설과 KST 예정 구간을 받아 요금 상태 및 적용 근거 반환 | 시설·운영·요금 단면을 읽고 순수 계산. 외부 API 호출 없음 |
| `availability` | 서울 관측과 공단 보고 잔여면의 출처·최신성 반환, 검증된 수동 시설 매핑 | 각 원천의 UUID 묶음을 일괄 조회한 뒤 독립 Redis 스냅샷을 사용. V4 서울·V5 공단 연결을 PostgreSQL에 보관 |
| `recommendation` | 후보를 일괄 조회하고 순수 정렬·점수·설명 구성 | 필요한 단면 조회 후 계산. 명시적으로 허용한 현황 조회만 위임 |
| `analytics` | 제한된 이벤트 검증·발행, Kafka 소비, 탐색 보고서와 공간 집계 | 발행 승인은 Kafka Ack로 확인. 소비 DB 트랜잭션에서 이벤트와 시설 관계를 함께 저장 |
| `observability` | Health, HTTP 요청 ID, 메트릭과 선택형 오류 추적 | 필수 서비스와 선택형 계측의 성공·실패 범위를 각각 노출 |
| 외부 경계 | 원천별 Client를 `importer` 또는 `availability` 내부에 배치. 공통 전송·실패 변환이 실제 반복될 때만 공유 | 타임아웃과 제한된 재시도. URL과 자격증명 비노출 |

수동 Import와 시설 조회는 `importer`와 `parking`에 구현합니다. Controller는 입력과 HTTP 오류를, Service는 조건과 읽기 판본을, Repository는 영속 읽기·쓰기를 담당합니다. Querydsl은 필터·정렬·DTO Projection을 구성하며 Hibernate 함수 기여자는 PostGIS의 bbox·반경·거리 표현을 연결합니다. 검색은 PostgreSQL에서 끝납니다. [DB 설계](database.md) · [검색 계약](../../specs/002-parking-spatial-search/contracts/search.md)

탐색 이벤트 Producer는 제한된 실행 큐에서 브로커 Ack를 확인한 뒤 202를 반환합니다. Consumer는 스키마와 키를 재검증하고 DB 커밋 이후 레코드 Offset을 커밋합니다. 장애나 재할당으로 다시 받은 이벤트는 기존 ID와 내용을 대조합니다. 읽기 API는 저장된 이벤트를 직접 집계하므로 브로커 중단 중에도 기존 분석을 읽을 수 있습니다. [이벤트 흐름](request-flows.md) · [Kafka 운영 절차](../engineering/kafka-interaction-events.md)

## 예상 요금

도착 시각은 오프셋이 있는 분 단위 ISO 8601로 받고 `Asia/Seoul`로 통일합니다. 연속 체류 1~1,440분을 받습니다. `ParkingFeeCatalog`가 UUID 최대 300개의 요금 유형·요금·운영·기준일을 단일 SQL에서 읽고, `ParkingFeeCalculator`와 `OperatingHoursEvaluator`가 메모리에서 평가합니다.

- 유효한 기본 구간과 시작된 추가 단위의 올림을 적용합니다. 기본 시간 이내에는 추가 항목 누락을 허용합니다. 추가 시간이 0이거나 누락되어 계산할 수 있는 단위를 알 수 없으면 초과분의 금액은 null입니다. 양의 추가 시간과 명시된 추가 0원은 유효합니다.
- 원천 무료의 정상 0원과 혼합·누락·충돌의 null을 구분합니다. 1일 주차권과 월 정기권은 참고용입니다. 개별 일 상한, 할인, 할증은 적용 근거가 확인된 구조화 정책을 확보한 후 지원합니다.
- 운영 시간은 `WITHIN_HOURS`, `PARTIAL`, `OUTSIDE_HOURS`, `UNKNOWN`을 돌려줍니다. 평일, 토요일, 일요일·공휴일 필드를 구분하고, 확인된 2026·2027 달력 범위, 전날에서 이어지는 운영, 자정과 종료 경계를 적용합니다. 원천 `00:00–23:59`는 하루 운영, `00:00–00:00`은 휴무입니다. 운영 여부와 예상 금액을 별도로 제공합니다.
- 선택 시설 그래프는 동일 규칙을 1회 읽어 과금 경계가 같은 연속 분 범위를 압축합니다. 예약·미래 현황과 요금은 독립입니다. [요금 계약](../../specs/007-parking-fee-estimation/contracts/fees.md) · [요금 ADR](../adr/0011-parking-fee-estimation.md)

## 추천과 비교

검색에서 불러온 UUID의 PostGIS 직선거리, 요금 계산, 운영 시간과 캐시 현황을 추천 모듈이 조합합니다. 점수는 순수 함수에서 계산하고, 그룹별 근거를 반환합니다. 비교는 동일한 평가 응답의 최대 세 항목을 사용합니다. [평가 기준과 정렬](../adr/0013-explainable-parking-recommendation.md) · [추천 계약](../../specs/009-parking-recommendation/contracts/recommendations.md)

## 목적지 검색

장소 검색 컨트롤러는 검색어와 페이지 제한을 검증한 뒤 Kakao Local의 고정 HTTPS 경로를 호출합니다. Spring에 설정된 REST 키는 서버가 보낸 인증 헤더에서만 사용합니다. 제공자 응답 DTO를 공개 장소 DTO로 변환하고 좌표 범위와 응답 구조를 검사합니다. 인증, 호출 한도, 설정 누락, 응답 실패를 RFC 9457 문제 코드로 구분합니다. 일시적 연결·게이트웨이 실패는 한 번 재시도합니다. 장소 응답은 요청 처리 중 사용하며 PostGIS 주차장 카탈로그에는 전국 주차장 원천을 게시합니다. [장소 및 공간 검색 계약](../../specs/004-interactive-parking-map/contracts/map-and-places.md)
