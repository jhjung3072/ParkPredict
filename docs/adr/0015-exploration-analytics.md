# 0015 탐색 활동의 조회 및 공간 결합

## 결정

STEP 13의 PostgreSQL 이벤트를 읽어 기간 요약과 지도 영역 API로 제공한다. 두 읽기 경로는 브로커와 독립이며, 실시간 원천 조회를 발생시키지 않는다. 이벤트 저장 트랜잭션에서 시설 참조를 함께 기록해 JSONB 배열을 매번 펼치는 작업을 줄인다. 카탈로그에 없는 UUID도 참조로 보존한다. 기존 이벤트는 출처 미분류로 보존하고 신규 수집과 합성 자료는 항상 출처를 명시해 분리한다. [데이터 모델](../../specs/011-exploration-analytics/data-model.md)

## 공간 집계

시설의 현재 WGS84 점과 주소를 사용한다. 기존 GiST의 점과 Bounding Box 교차로 지도 범위를 좁힌다. 확대 수준 12 이하는 PostGIS `ST_SnapToGrid`의 전역 원점 기준으로 격자 중심을 그룹 키로 사용하고, 범위 안에 든 시설 점들의 평균 위치에 활동 심벌을 표시한다. 확대 수준 13 이상에서는 실제 시설 점을 사용한다. 상위 400개와 제한 여부를 반환한다. 도 단위 격자는 위도에 따라 지상 면적이 달라진다. 가장자리의 격자에는 현재 화면 안에 인입된 시설만 들어간다. [PostGIS 격자](https://postgis.net/docs/ST_SnapToGrid.html) · [공간 인덱스 연산](https://postgis.net/docs/geometry_overlaps.html)

시·도 순위는 시설 주소 첫 토큰을 알려진 17개 시·도 이름으로 정규화한다. 도로명 주소가 판별되지 않으면 지번을 확인하고 둘 다 모르면 미확인으로 처리한다. 전국 행정 경계 도형의 신규 수집, H3 확장과 별도 집계 서비스는 이 조회에 필요한 전제에서 제외했다. 배치를 두지 않고 저장된 결과를 요청 때 집계한다. 원천 검색 위치 및 현황 조회 대상은 이벤트에 없으므로 공간 분석의 입력은 시설 선택과 비교에 한정한다.

## 화면 및 요청

요약은 집계 요청 한 번, 지도는 표시 범위 요청 한 번으로 시작한다. 이동 완료 후 230ms에 범위를 확정하며 이전 요청은 TanStack Query의 취소 신호를 전달한다. 같은 지도 인스턴스를 유지하고 점 Source를 갱신한다. 테마 전환에서는 기존 ParkPredict 스타일을 적용한다. 네이티브 SVG와 접근 가능한 HTML 대체 표를 함께 사용한다. 차트 라이브러리 및 대량 DOM 마커를 추가할 사용 사례가 없었다. [MapLibre GeoJSONSource](https://maplibre.org/maplibre-gl-js/docs/API/classes/GeoJSONSource/)

SQL 리소스는 PostgreSQL CTE와 PostGIS 함수로 한 요청당 한 쿼리를 실행한다. SQL 결과는 고정 DTO로 경계를 좁힌다. 출처·발생 시각 인덱스와 시설·이벤트 인덱스를 기존 유형·시간 및 GiST 인덱스와 함께 사용한다. 데이터 분포와 범위에 따라 PostgreSQL이 인덱스 또는 순차 탐색을 선택한다. 읽기 결과를 별도로 캐시하면 표시 시각과 원본 데이터의 일관성을 관리해야 하므로 현재 구현은 PostgreSQL에서 즉시 읽는다. [PostgreSQL 실행 계획](https://www.postgresql.org/docs/current/using-explain.html)
