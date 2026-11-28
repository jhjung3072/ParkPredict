# 탐색 상태 모델

- URL은 기존 필터와 `mode=bbox`의 west/south/east/north 또는 `mode=radius`의 longitude/latitude/radiusM를 소유한다. 목적지의 표시명은 선택 회차의 로컬 메모리에만 두고 공유 URL은 좌표로 복원한다.
- Query는 조건별 페이지, 장소 선택 후보, 상세를 소유한다. 목록의 20건 단위 커서는 그대로 전달하고 지도 영역 API는 최대 300건 단면으로 취급한다.
- Zustand는 선택 ID와 조건 범위, 패널 열림, 모바일 화면과 전체 지도 모드를 소유한다.
- 지도 카메라와 SDK 객체는 Ref·SDK 내부에 둔다. 좌표 키는 사용자가 검색 범위를 확정할 때 정규화한다. SDK 이벤트는 현재 뷰포트만 갱신한다.
