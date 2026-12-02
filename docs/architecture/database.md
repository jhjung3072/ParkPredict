# 데이터베이스와 공간 검색

PostgreSQL은 원천·시설·Import 결과와 탐색 이벤트를 보존합니다. ERD는 Flyway V1–V7의 실제 주요 관계를 표시합니다. [카탈로그 모델](../../specs/001-import-parking-basics/data-model.md) · [분석 모델](../../specs/011-exploration-analytics/data-model.md)

```mermaid
erDiagram
    PARKING_SOURCE ||--o{ PARKING_LOT : provides
    PARKING_SOURCE ||--o{ IMPORT_RUN : scopes
    PARKING_LOT ||--o| PARKING_SOURCE_MAPPING : seoul
    PARKING_LOT ||--o| TS_PARKING_MAPPING : ts
    INTERACTION_EVENT ||--o{ INTERACTION_EVENT_FACILITY : references
    PARKING_SOURCE {
        text source_code PK
    }
    PARKING_LOT {
        uuid id PK
        text source_code FK
        text external_id
        geometry location
        date reference_date
        jsonb operating_hours
        jsonb fee_terms
    }
    IMPORT_RUN {
        uuid id PK
        text source_code FK
        text status
        timestamptz started_at
    }
    PARKING_SOURCE_MAPPING {
        uuid parking_lot_id PK,FK
        text guide_code UK
        text live_code UK
        text catalog_fingerprint
        timestamptz verified_at
    }
    TS_PARKING_MAPPING {
        uuid parking_lot_id PK,FK
        varchar source_code UK
        timestamptz verified_at
    }
    INTERACTION_EVENT {
        uuid event_id PK
        varchar event_type
        varchar data_origin
        timestamptz occurred_at
        jsonb payload
    }
    INTERACTION_EVENT_FACILITY {
        uuid event_id PK,FK
        uuid parking_lot_id PK
    }
```

내부 UUID를 상세·선택·분석에 쓰고 `(source_code, external_id)` 유일 제약으로 원천 Import의 기존 시설을 찾습니다. 운영·요금은 시설 행의 JSONB에 보존합니다. 원천 위경도 문자열을 보관하고 검증된 경우만 WGS84 Point를 기록합니다. 누락과 유효하지 않은 좌표는 상태로 남겨 기본 목록에서 읽을 수 있습니다.

`parking_source_mapping`은 내부 시설, OA-13122 코드와 OA-21709 코드에 각각 유일성을 적용합니다. 대조한 이름·주소·유형·면수, 좌표 비교 여부와 검증 시각을 기록합니다. 카탈로그가 바뀌면 해시 확인으로 오래된 연결을 조회에서 제외합니다. 현황 자체는 Redis에 저장합니다. [수동 연결과 최신성](data-ingestion.md)

V5는 공단 식별자와 내부 시설의 검증된 매핑을 추가합니다. V6는 이벤트 ID를 PK로 보존하고, V7은 데이터 출처와 이벤트·시설 관계를 추가합니다. `interaction_event_facility`의 `parking_lot_id`는 카탈로그를 조회할 때 조인하는 논리 참조다. 시설 미존재 이벤트를 집계하고 추적할 수 있도록 카탈로그 FK는 두지 않습니다. 이벤트와의 FK는 삭제 시 연관 행을 정리합니다. 시설 역조회는 `(parking_lot_id, event_id)`, 기간·출처 집계는 `(data_origin, occurred_at)` 인덱스를 사용합니다.

## 공간 타입과 인덱스

| 용도 | 선택 | 인덱스 |
| --- | --- | --- |
| 지도 영역 | `geometry(Point,4326)`와 `ST_MakeEnvelope(west,south,east,north,4326)`. 점의 경계 포함 판정은 `ST_Intersects` | `location`에 GiST. 좌표 없는 행은 검색 제외 |
| 미터 반경 | 같은 점을 `geography`로 캐스팅한 뒤 `ST_DWithin`으로 경계 포함 판정 | `location IS NOT NULL`인 `(location::geography)` 표현식 GiST. 공간 쿼리에 같은 표현식·조건을 사용 |
| 미터 거리 | 필터를 통과한 후보에만 geography `ST_Distance`, 거리 후 내부 ID 정렬 | 반경 조건으로 후보를 제한한 후 실제 거리 정렬. 비용이 확인되면 KNN 후보 축소와 정확도 차이 평가 |

Geometry 4326에서 거리의 단위는 각도입니다. Geography 거리의 단위는 미터이며 기본 타원체 거리로 일관되게 계산합니다. 한국 내 지도 검색은 `west < east`, `south < north`를 요구하고 날짜변경선을 가로지르는 영역 입력은 지원 범위에서 제외합니다. 경위도 범위와 반경 상한은 [REST 계약](../api/overview.md)에 있습니다. [ST_MakeEnvelope](https://postgis.net/docs/ST_MakeEnvelope.html) · [ST_DWithin](https://postgis.net/docs/ST_DWithin.html) · [ST_Distance](https://postgis.net/docs/ST_Distance.html) · [PostgreSQL 표현식 인덱스](https://www.postgresql.org/docs/18/indexes-expressional.html)

## 검색 조건과 검증

- 영역·반경에 시설명, 도로명·지번 주소, 공영·민영, 유형, 요금 분류, 최소 주차면, 장애인 주차구역과 유효 위치 조건을 결합합니다. 미제공 값은 해당 일반 필터를 충족하지 않습니다.
- Querydsl이 Projection·필터·키셋·정렬을 한 조회에 조합하고 Hibernate Spatial이 Point를 매핑합니다. 함수 기여자가 PostGIS 연산을 렌더링합니다. 지도는 한 조회로 결과를 집계하고 목록·반경은 같은 읽기 스냅샷에서 성공 판본 확인을 추가합니다.
- 좁은 bbox는 geometry GiST, geography 반경은 표현식 GiST를 활용할 수 있습니다. 범위가 넓으면 선택도에 따라 순차 스캔이 합리적입니다. 표현식 인덱스는 Import 중 추가 저장 및 갱신 비용을 갖습니다. [검색 계획](../../specs/002-parking-spatial-search/plan.md)
