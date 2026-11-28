# 조사

- MapLibre GL JS 6.20.0의 ESM 및 내장 타입을 사용한다. 직접 연동은 기존 Kakao SDK와 라이프사이클을 대응시키고 스타일·소스 복구를 제어한다. 래퍼는 선언적 지도 Props에 편리하나 이 기능에서는 불필요한 런타임 의존성을 더한다. [릴리스](https://github.com/maplibre/maplibre-gl-js/releases/tag/v6.20.0) · [API](https://maplibre.org/maplibre-gl-js/docs/API/classes/Map/)
- OpenFreeMap 공개 인스턴스는 키 없이 이용할 수 있으며 SLA가 없다. Fiord·Positron의 Style v8, OpenMapTiles TileJSON, 공개 Sprite·Glyph를 확인했다. 스타일만 로컬로 관리하고 벡터 타일을 요청 시 표시한다. [이용약관](https://openfreemap.org/tos/) · [OpenFreeMap 스타일](https://github.com/hyperknot/openfreemap-styles)
- TileJSON은 `place`, `poi`, `transportation_name`에 `name:ko`를 제공한다. `building`은 `render_height`, `render_min_height`, `hide_3d`를 제공한다. OMT 변환의 기본 5m는 출처가 구분되지 않아 2D로 남긴다. 층수에서 유도한 수치도 있을 수 있다. [OMT 건물 SQL](https://raw.githubusercontent.com/openmaptiles/openmaptiles/master/layers/building/building.sql)
- Kakao Local 실시간 호출과 타사 SDK의 혼용은 제공자 답변을 근거로 적용한다. 이름·좌표는 현재 탐색 메모리에 한정한다. [혼용 및 서버 경유](https://devtalk.kakao.com/t/api/152137) · [좌표·이름 보존](https://devtalk.kakao.com/t/api/152721)
