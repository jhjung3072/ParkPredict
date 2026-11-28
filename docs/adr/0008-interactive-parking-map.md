# 0008. Kakao 지도 탐색과 명시적 공간 조회

## 맥락

전국 기본정보는 PostGIS에서 제공한다. 지도는 뷰포트가 움직일 때마다 경계 이벤트를 발행하며, Kakao 장소 검색은 인증과 쿼터가 별도로 적용된다. 지도, 패널, 목록 선택과 커서가 서로 갱신되어도 검색은 사용자가 확정한 조건을 기준으로 유지해야 한다.

## 결정

- Kakao Web JavaScript SDK와 클러스터 라이브러리를 직접 연결한다. 클라이언트 지도 위젯을 지연 로드하고, 가시 픽셀 크기가 생긴 뒤에만 SDK를 로드한다. 로더는 프로세스의 현재 브라우저 탭에서 요청을 공유한다. 지도와 오버레이 객체는 위젯 내부에서 관리한다. [Web SDK](https://apis.map.kakao.com/web/documentation/)
- 브라우저의 장소 검색은 고정 Same-Origin 경로를 호출한다. Spring Boot만 인증 헤더를 만들고 Kakao Local 키워드 검색 응답에서 장소 ID·표시명·주소·좌표를 검증한다. 검색은 입력 확정 시 실행한다. [Kakao Local REST](https://developers.kakao.com/docs/ko/kakaomap/rest-api)
- 지도 이동의 `idle`은 현재 영역을 갱신한다. 영역 검색 실행, 장소 선택, 반경 변경으로 확정한 조건은 URL에서 관리한다. Query는 URL에 맞춘 결과와 커서를 소유한다. 선택·전체 지도 모드·패널 상태는 Zustand를 사용한다.
- 좌표가 확인된 주차장은 UUID별 마커를 재사용한다. 선택 마커는 별도로 강조하고, 나머지 마커는 카카오 클러스터러에 배치한다. 영역 결과 상한은 300건이다. 크기 변경은 프레임당 한 번 이하로 처리하고 지도의 중심을 유지한다.
- 80건 이상에는 측정 가능한 행과 UUID 기반 TanStack Virtual을 사용한다. 일반 검색의 초기 페이지는 표준 목록으로 표시한다. [TanStack Virtual](https://tanstack.com/virtual/latest/docs/framework/react/react-virtual)

## 고려한 대안과 결과

React 래퍼는 선언적 마커 모델을 제공한다. 직접 SDK를 연결하면 마커 배치 갱신, 기존 인스턴스 재사용, 패널 크기 관찰 및 테스트 어댑터를 한 경계에서 제어할 수 있다. 대신 공식 API의 타입과 인스턴스 정리 책임을 위젯이 갖는다. [react-kakao-maps-sdk](https://github.com/JaeSeoKim/react-kakao-maps-sdk)

이동 시 자동 조회는 사용자의 클릭을 줄일 수 있다. 명시적 조회는 지도 조작과 API 호출을 분리하고 범위를 예측하기 쉽다. 영역에 300건 이상 있으면 잘림과 확대 동작을 안내한다. 향후 서버 공간 집계는 별도 결정으로 남긴다. 장소·카탈로그·뷰포트 상태를 분리하면 지도 제공자 오류 중에도 기본 주차장 탐색을 사용할 수 있다.
