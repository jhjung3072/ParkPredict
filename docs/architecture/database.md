# 데이터베이스와 공간 검색

PostgreSQL은 원천과 주차장 기본정보 및 최소 Import 결과를 보존합니다. 컬럼·기본값·제약·생성 및 원천 매핑의 상세 정의는 첫 기능의 [정규 모델](../../specs/001-import-parking-basics/data-model.md)을 사용합니다.

```mermaid
erDiagram
    parking_source ||--o{ parking_lot : provides
    parking_source ||--o{ import_run : scopes
    parking_lot ||--o| parking_source_mapping : verified_as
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
    parking_source_mapping {
        uuid parking_lot_id PK,FK
        text guide_code UK
        text live_code UK
        text catalog_fingerprint
        timestamptz verified_at
    }
```

내부 UUID와 원천 코드·외부 ID를 분리합니다. 구조화한 운영·요금 단면은 기본정보와 함께 보존합니다. Flyway V1은 PostGIS 확장, V2는 시설과 실행 스키마, V3는 원천 위경도 텍스트·장애인 주차구역·공간 검색 인덱스, V4는 확인한 서울 시설 연결을 추가합니다.

`parking_source_mapping`은 내부 시설, OA-13122 코드와 OA-21709 코드에 각각 유일성을 적용합니다. 대조한 이름·주소·유형·면수, 좌표 비교 여부와 검증 시각을 기록합니다. 카탈로그가 바뀌면 해시 확인으로 오래된 연결을 조회에서 제외합니다. 현황 자체는 Redis에 저장합니다. [수동 연결과 최신성](data-ingestion.md)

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
