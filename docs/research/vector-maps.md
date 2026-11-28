# 벡터 지도 조사

## 서비스와 데이터

MapLibre GL JS 6.20.0은 BSD 3-Clause이며 설치 패키지의 TypeScript 타입을 사용한다. Next.js의 동적 클라이언트 청크에서 MapLibre와 CSS를 함께 읽는다. MapLibre 6의 ESM Worker는 공식 `setWorkerUrl` 연동으로 애플리케이션과 동일한 사이트에서 로드한다. [릴리스](https://github.com/maplibre/maplibre-gl-js/releases/tag/v6.20.0) · [Next.js 설치](https://maplibre.org/maplibre-gl-js/docs/)

OpenFreeMap 공개 지도는 지도용 키 없이 사용할 수 있다. 공개 인스턴스는 가용성 SLA를 제공하지 않는다. 브라우저가 보이는 영역의 TileJSON, 벡터 타일, 글꼴과 Sprite를 사용한다. 자체 서버와 오프라인 다운로드는 후속 범위다. [이용 조건](https://openfreemap.org/tos/) · [시작 가이드](https://openfreemap.org/quick_start/)

## 스타일 출처

2026-11-28 OpenFreeMap의 `fiord`와 `positron` Style v8 응답에서 파생 파일을 만들었다. 원본 해시와 주소는 각 JSON의 `parkpredict:*` 메타데이터에 있다. `openmaptiles`의 TileJSON, HTTPS Sprite·Glyph 주소를 유지했다. `background`, `water`, `building`, `landuse`, 도로의 `transportation`, 도로명 `transportation_name`, `place`, 제한된 `poi`를 사용한다. 타일 색상과 레이어 순서를 고정하며 데이터 판본은 제공자 TileJSON으로 따라간다. [Fiord](https://tiles.openfreemap.org/styles/fiord) · [Positron](https://tiles.openfreemap.org/styles/positron)

Fiord는 OpenFreeMap 스타일 표기에 따라 배포한다. Positron의 OpenMapTiles·MapTiler·CartoDB·Stamen 및 Paul Norman 출처, BSD 3-Clause와 디자인 CC BY 4.0 및 이전 디자인 CC BY 3.0을 표시한다. 원천 지도는 OpenStreetMap 기여자 ODbL과 OpenMapTiles 출처를 따르고, 원천 글꼴 Noto Sans는 OFL 1.1, Maki 아이콘은 CC0을 따른다. 화면의 출처 컨트롤과 [스타일 라이선스](../../apps/web/public/map-styles/NOTICE.txt)에 변경 사항과 원문을 제공한다. [OpenFreeMap 라이선스](https://github.com/hyperknot/openfreemap-styles/blob/main/LICENSE.md) · [Positron 라이선스](https://github.com/openmaptiles/positron-gl-style/blob/master/LICENSE.md) · [OpenStreetMap](https://www.openstreetmap.org/copyright)

## 한국어와 건물

TileJSON에서 `name:ko`, `name`, `name:nonlatin`, `name:latin`, `name_en` 제공을 확인하고 이 순서로 읽는다. Mozilla/Chromium의 로컬 CJK 글꼴은 맑은 고딕과 Noto Sans CJK KR로 보완한다. 일부 지역의 역명, 상호, 건물과 도로의 밀도는 OSM 커버리지에 의존한다. [지도 옵션](https://maplibre.org/maplibre-gl-js/docs/API/type-aliases/MapOptions/) · [OpenMapTiles 스키마](https://openmaptiles.org/docs/schema/)

실제 Chromium에서 서울 도심, 강남, 구리, 부산, 제주 표본 지역의 한글 라벨을 확인했다. 서울 도심 화면에서 관찰한 타일 표본의 도로명 136건에 한글이 있었고 그중 133건에 `name:ko`가 있었다. 도로명으로 `삼일대로`, `종로`, `을지로지하상가`를 확인했다. 지명과 건물 높이는 위치, 줌, 데이터 판본에 따라 달라질 수 있다.

건물은 원천의 `render_height`와 `render_min_height`를 미터로 사용한다. OpenMapTiles 변환에서 층수 기반 추정과 기본 높이 5m를 사용한다. 타일의 5m는 기본값과 실측을 구별할 수 없어 보수적으로 평면을 유지한다. 누락과 `hide_3d`도 평면이다. 파생 3D 값은 측량 자료로 해석하지 않는다. [OpenMapTiles 건물 변환](https://github.com/openmaptiles/openmaptiles/blob/master/layers/building/building.sql)
