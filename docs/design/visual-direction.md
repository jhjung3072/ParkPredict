# 관제형 탐색 시각 방향

ParkPredict는 주차장 검색·선택을 우선하는 공간정보 작업공간이다. 얇은 상단 내비게이션, 검색 요약, 좌측 목록과 중심 지도 영역, 우측 시설 정보의 위계를 사용한다. 앱이 확인한 조회·좌표 상태를 표시한다.

Kepler.gl의 지도 중심 화면, Mapbox Studio의 조작 패널 분리, Linear의 압축된 타이포그래피와 조용한 경계, Grafana의 데이터 라벨과 수치 위계를 참고한다. 제품의 시각 요소는 자체 구성한다. [Kepler.gl](https://github.com/keplergl/kepler.gl) · [Mapbox Studio](https://www.mapbox.com/mapbox-studio) · [Linear](https://linear.app/) · [Grafana](https://grafana.com/docs/grafana/latest/visualizations/panels-visualizations/)

중앙 영역의 기본은 ParkPredict 벡터 지도다. Dark는 남색 지면과 묽은 청색 간선, Light는 밝은 회청색 지면과 따뜻한 간선을 사용한다. 수역과 녹지를 별도 색으로 식별하고 POI는 주요 교통 시설 위주로 제한한다. 주차장, 선택, 목적지와 조회 시설 묶음은 형태·기호·색으로 구분한다. Kakao Standard는 사용자에게 지역 표기의 다른 선택을 제공한다.

서울 주차 현황은 같은 관제 화면에 배치한다. 가용면 합계는 현재 결과의 최신 시설을 기준으로 읽고, 상세의 점유 막대는 수치와 관측·수신 시각을 함께 보여 준다. 모바일에서는 요약·조회 버튼을 한 영역에 유지하고, 자료가 있는 시설에서만 현황 기호를 표시한다.
