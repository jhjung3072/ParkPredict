# 기술 조사

SDK를 직접 사용하고 React에 필요한 어댑터는 지도·이벤트·마커·클러스터 표면으로 제한한다. React 래퍼는 선언적 통합에 편리하지만 제어할 라이프사이클과 명시적 Diff·계측이 중심이라 직접 연동을 선택한다. [공식 SDK](https://apis.map.kakao.com/web/documentation/) · [비교한 래퍼](https://github.com/JaeSeoKim/react-kakao-maps-sdk)

공식 무료 제공 표는 지도 Web 일 300,000회, 키워드 검색 일 100,000회다. 2026-07-21 개정에 따라 개발자 계정에서 먼저 활성화한 앱의 자격과 JavaScript 키의 허용 Origin을 확인해야 한다. 키 존재, 인증 응답, 무료 뱃지·잔량은 다른 증거다. [카카오 이용 조건](https://developers.kakao.com/docs/ko/kakaomap/common) · [쿼터](https://developers.kakao.com/docs/ko/getting-started/quota)

지도는 이동 후 명시적 확정을 쓰고 지도와 목록 선택은 사용자 명령과 현재 선택으로 구분한다. 기본 지도와 주차장·목적지 모양은 분리하며 지도의 출처와 필수 표시는 SDK에 맡긴다.
