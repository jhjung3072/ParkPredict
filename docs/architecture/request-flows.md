# 주요 요청 흐름

## 탐색과 주차 조건 비교

```mermaid
sequenceDiagram
    actor U as 운전자
    participant W as Next.js BFF
    participant A as Spring Boot
    participant P as PostGIS
    U->>W: 필터·지도 영역·목적지 반경 확정
    W->>A: 허용된 경로로 검색
    A->>P: Querydsl 필터와 공간 술어
    P-->>A: 영역 마커 또는 정렬된 시설
    A-->>W: 시설과 검색 판본에 묶인 목록 커서
    W-->>U: 검색 응답
    U->>W: 예정 도착 시각·체류와 선호 확정
    W->>A: 시설 UUID와 예정 조건으로 일괄 계산
    A->>P: 거리·요금·운영 단면 조회
    A-->>W: 예상 금액·운영 판정·순위와 근거
    W-->>U: 계산·평가 응답
```

영역은 `ST_Intersects`, 반경은 `ST_DWithin` 후 거리와 내부 ID 정렬을 사용한다. 커서 만료는 첫 페이지 복구로 이어진다. 지도 SDK는 받은 시설을 클러스터링하고 선택을 그린다. 기본 요금과 시작 단위 올림으로 시간제 금액을 구하며 무료 0원, 자료 부족, 운영시간 밖을 구분한다. 추천은 확인된 기준에 가중치를 적용하고 비교는 동일 평가의 최대 세 시설을 사용한다. [공간 조회](database.md) · [요금 및 추천](backend.md)

## 전국 수동 Import와 현황 조회

Import는 원천의 페이지를 전용 세션 임시 영역에 모은다. 잘못된 식별자나 중복이 제거될 수 있어 수신 행과 공개 시설 수의 집계 단위가 다르다. 검증을 통과해야 기존 시설 UUID를 보존하는 upsert와 성공 실행 기록이 한 트랜잭션에서 커밋된다. 실행 잠금과 게시는 PostgreSQL에서 완료된다. [Import 시퀀스와 안전 조건](data-ingestion.md)

```mermaid
flowchart TD
    U["명시적 현황 요청"] --> A["API · 검증된 시설 원천 매핑"]
    A --> R{"Redis의 유효 스냅샷"}
    R -->|충분함| V["출처·관측 시각·결측과 응답"]
    R -->|갱신 필요| L["JVM Single Flight · Redis 토큰 잠금"]
    L --> E["획득 후 재확인 · 필요 시 외부 원천"]
    E -->|성공| P["Lua 토큰 검증 후 게시"]
    P --> V
    E -->|실패| F["유효한 이전 관측 또는 미확인 · 재시도 제한"]
    F --> V
```

서울과 공단은 서로의 캐시와 실패 상태를 공유하지 않는다. 잠금 경쟁에서는 대기를 제한하고 정상 캐시를 보존한다. Redis 장애 시 시설 기본정보는 PostgreSQL에서 제공하며 외부 원천 우회 호출을 막는다. [현황과 제한](data-ingestion.md) · [다중 원천 ADR](../adr/0012-ts-availability.md)

## 탐색 이벤트와 공간 분석

```mermaid
sequenceDiagram
    actor U as 브라우저
    participant A as 이벤트 API
    participant K as Kafka
    participant C as Spring Kafka Consumer
    participant P as PostgreSQL
    U->>A: 확정 행동과 이벤트 UUID
    A->>K: UUID 키로 발행
    K-->>A: 브로커 Ack
    A-->>U: HTTP 202
    K->>C: 같은 그룹의 레코드 전달
    C->>P: ID 멱등 검사와 시설 관계 저장
    P-->>C: DB Commit
    C->>K: Offset Commit
```

로컬 주제는 파티션 3개와 복제 계수 1을 사용한다. 전송 승인은 저장 완료와 시점이 다르고, DB 커밋과 Offset 커밋 사이에 재전달될 수 있다. 같은 ID와 내용은 중복 저장하지 않는다. 일시적 DB 실패에는 두 번 재시도하며, 분류에 따라 DLT에 보내고 그 발행이 확인되지 않으면 Offset 진행을 막는다. 운영자 수동 재처리는 유효한 처리 실패만 대상으로 한다. Consumer Lag는 로그 끝과 그룹의 커밋 위치 차이다. [Kafka 설정과 재처리](../engineering/kafka-interaction-events.md)

요약·순위는 SQL 집계로 읽는다. 지도는 선택·비교 이벤트의 시설 관계와 유효한 카탈로그 좌표를 조인해 배율에 따라 격자 또는 시설 단위로 보여 준다. 시설 참조가 없는 행동도 요약에 들어갈 수 있으며, 시설 미존재와 좌표 누락은 공간 집계에서 제외하고 별도 수치로 표시한다. [분석 계약](../../specs/011-exploration-analytics/contracts/analytics.md)

## 동기 요청 분산 추적

```mermaid
flowchart LR
    B["Browser span"] --> W["Next.js BFF span"]
    W --> A["Spring Boot span"]
    A --> P["PostgreSQL span"]
```

Sentry를 활성화한 로컬 검증에서는 동기 경로의 Trace ID와 부모·자식 span을 대조했다. `X-Request-ID`는 HTTP 오류 응답과 API 로그의 상관 키다. 이벤트와 span에는 정해진 이름과 허용 필드만 남긴다. Kafka 비동기 연결은 검증 범위에 포함되지 않는다. [관측 가이드](../engineering/sentry.md)
