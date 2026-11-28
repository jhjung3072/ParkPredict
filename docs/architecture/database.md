# 데이터베이스와 공간 검색

PostgreSQL은 원천과 주차장 기본정보 및 최소 Import 결과를 보존합니다. 컬럼·기본값·제약·생성 및 원천 매핑의 상세 정의는 첫 기능의 [정규 모델](../../specs/001-import-parking-basics/data-model.md)을 사용합니다.

```mermaid
erDiagram
    parking_source ||--o{ parking_lot : provides
    parking_source ||--o{ import_run : scopes
    parking_source {
        text source_code PK
    }
    parking_lot {
        uuid id PK
        text source_code FK
        text external_id
        geometry location
        date reference_date
    }
    import_run {
        uuid id PK
        text source_code FK
        text status
        timestamptz started_at
    }
```

내부 UUID와 원천 코드·외부 ID를 분리합니다. 첫 Import에서 구조화하기 전의 운영 및 요금 항목은 기본정보에 함께 보존합니다. 별도 `parking_fee_policy`·`parking_operating_hours`는 날짜별 규칙과 과금 모델의 수용 기준이 확정될 때 검토합니다. 서울 연계는 증거가 확인된 내부 시설 ID와 서울 코드의 매핑이 필요하며 그 물리 모델은 P1에서 설계합니다. Redis만 최신 현황을 보관합니다. 기존 Flyway V1은 PostGIS 확장 활성화를 담당하고 V2부터의 변경은 구현 단계에 남깁니다.

## 공간 타입과 인덱스

| 용도 | 선택 | 계획한 인덱스 |
| --- | --- | --- |
| 지도 영역 | `geometry(Point,4326)`와 `ST_MakeEnvelope(west,south,east,north,4326)`. 점의 경계 포함 판정은 `ST_Intersects` | `location`에 GiST. 좌표 없는 행은 검색 제외 |
| 미터 반경 | 같은 점을 `geography`로 캐스팅한 뒤 `ST_DWithin`으로 경계 포함 판정 | 반경 기능 시점에 `(location::geography)` 표현식 GiST 검토. 쿼리와 표현식이 일치해야 하며 geometry GiST는 캐스팅한 geography의 검색을 대신하지 않음 |
| 미터 거리 | 필터를 통과한 후보에만 geography `ST_Distance`, 거리 후 내부 ID 정렬 | 반경 조건으로 후보를 제한한 후 실제 거리 정렬. 비용이 확인되면 KNN 후보 축소와 정확도 차이 평가 |

Geometry 4326에서 거리의 단위는 각도입니다. Geography 거리의 단위는 미터이며 기본 타원체 거리로 일관되게 계산합니다. 한국 내 지도 검색은 `west < east`, `south < north`를 요구하고 날짜변경선을 가로지르는 영역 입력은 지원 범위에서 제외합니다. 경위도 범위와 반경 상한은 [REST 계약](../api/overview.md)에 있습니다. [ST_MakeEnvelope](https://postgis.net/docs/ST_MakeEnvelope.html) · [ST_DWithin](https://postgis.net/docs/ST_DWithin.html) · [ST_Distance](https://postgis.net/docs/ST_Distance.html) · [PostgreSQL 표현식 인덱스](https://www.postgresql.org/docs/18/indexes-expressional.html)

## 검색 조건과 검증

- 영역·반경에 공영/민영, 노상/노외 등 유형, 유무료, 최소 주차면 수를 결합합니다. 운영 여부나 예상 요금 필터는 도착·체류 입력과 규칙 근거가 있을 때만 계산합니다. 미확인 값은 해당 제한 조건을 충족한 것으로 간주하지 않습니다.
- 기본 검색에서 Querydsl은 동적 비공간 필터와 안정적인 정렬의 후보입니다. JPA와 Hibernate Spatial로 점을 매핑하고, geography 캐스트·공간 조건을 안정적으로 표현하기 어렵다면 검색 전용 Repository의 매개변수화 Native SQL에서 조회 조건을 한 번에 결합합니다. 두 단계 조회로 N+1을 만들지 않습니다.
- 구현 후 실제 표본으로 작은/큰 화면 영역, 도심 밀집과 지방 희소, 반경 케이스, 복합 필터를 비교합니다. `EXPLAIN (ANALYZE, BUFFERS)`로 계획·인덱스 사용·후보 수·I/O와 왕복 횟수를 측정하고 필요한 인덱스만 채택합니다. 이 단계에서는 쿼리·인덱스를 실행하거나 생성하지 않습니다.
