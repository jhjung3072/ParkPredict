# 관제형 탐색 시각 방향

ParkPredict는 주차장 검색·선택을 우선하는 공간정보 작업공간이다. 얇은 상단 내비게이션, 검색 요약, 좌측 목록과 중심 지도 영역, 우측 시설 정보의 위계를 사용한다. 앱이 확인한 조회·좌표 상태를 표시한다.

Kepler.gl의 지도 중심 화면, Mapbox Studio의 조작 패널 분리, Linear의 압축된 타이포그래피와 조용한 경계, Grafana의 데이터 라벨과 수치 위계를 참고한다. 제품의 시각 요소는 자체 구성한다. [Kepler.gl](https://github.com/keplergl/kepler.gl) · [Mapbox Studio](https://www.mapbox.com/mapbox-studio) · [Linear](https://linear.app/) · [Grafana](https://grafana.com/docs/grafana/latest/visualizations/panels-visualizations/)

중앙 영역은 실제 Kakao 지도와 탐색 도구를 표시한다. 테마는 작업공간 패널에 적용하며 지도 타일, 로고와 출처의 색과 배치를 SDK에 맡긴다. 주차장, 선택, 목적지와 조회 시설 묶음을 형태·기호·색으로 구분한다. 현황, 예상 요금, 비교와 Kafka 분석의 후속 화면도 같은 의미 토큰을 사용한다.
