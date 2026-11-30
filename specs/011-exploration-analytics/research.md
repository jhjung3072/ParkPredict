# 설계 조사

- STEP 13의 선택 payload는 parkingLotId를, 비교는 parkingLotIds를 저장한다. 현황과 요금은 대상 수만 저장하며 검색은 모드·필터 종류·결과 수만 저장한다.
- 전국 시설은 원천 도로명·지번 주소와 WGS84 점 및 GiST 인덱스를 갖는다. 시·도는 알려진 주소 첫 토큰으로 분류한다. 기존 데이터로 전국 행정구역 경계와 법정동을 검증할 수 없다.
- 행정구역은 전국 순위에 쓴다. 지도는 PostGIS의 고정 원점 격자와 배율별 간격을 사용한다. H3 도입은 확장 의존성을 만들고, 축척별 행정 경계는 추가 경계 데이터 관리가 필요하다. [PostGIS ST_SnapToGrid](https://postgis.net/docs/ST_SnapToGrid.html)
- 기존 차트 의존성이 없어 SVG와 HTML 표를 사용한다. 지도는 기존 MapLibre와 OpenFreeMap 스타일을 이용하고 GeoJSON Source를 갱신한다. [MapLibre GeoJSONSource](https://maplibre.org/maplibre-gl-js/docs/API/classes/GeoJSONSource/)
