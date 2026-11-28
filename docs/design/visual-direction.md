# 관제형 탐색 시각 방향

ParkPredict는 주차장 검색·선택을 우선하는 공간정보 작업공간이다. 얇은 상단 내비게이션, 검색 요약, 좌측 목록과 중심 지도 영역, 우측 시설 정보의 위계를 사용한다. 앱이 확인한 조회·좌표 상태를 표시한다.

Kepler.gl의 지도 중심 화면, Mapbox Studio의 조작 패널 분리, Linear의 압축된 타이포그래피와 조용한 경계, Grafana의 데이터 라벨과 수치 위계를 참고한다. 제품의 시각 요소는 자체 구성한다. [Kepler.gl](https://github.com/keplergl/kepler.gl) · [Mapbox Studio](https://www.mapbox.com/mapbox-studio) · [Linear](https://linear.app/) · [Grafana](https://grafana.com/docs/grafana/latest/visualizations/panels-visualizations/)

중앙 영역은 추상적인 격자와 지도 연결 상태를 표시한다. 마커·실제 검색 범위·실시간 현황은 해당 기능에 연결할 때 제공한다. 후속 지도 영역검색, 현황, 예상 요금, 비교와 Kafka 분석은 같은 의미 토큰과 상태 표현을 사용한다.
