# 프론트엔드 구조와 상태

추천 가중치 초안은 설정 컴포넌트에 두고 확정 실행만 TanStack Query로 보낸다. 결과는 검색 범위·시설 UUID·예정 조건·선호 기준에 묶인다. 비교 시설 UUID와 지도 표시 모드는 Zustand에 둔다. 추천·비교 지도 라벨은 두 엔진 모두 기존 공간 마커와 분리한다. [추천 계약](../../specs/009-parking-recommendation/contracts/recommendations.md)

Next.js App Router의 페이지와 레이아웃은 서버 컴포넌트다. 루트 레이아웃이 테마 쿠키를 최초 HTML에 반영하고, 탐색 작업공간에서 URL·Query·선택과 패널을 조작한다. 목록은 브라우저 Query에서 요청하므로 서버 QueryClient의 prefetch·hydration 비용이 없다.

| 계층 | 책임 |
| --- | --- |
| `src/app` | 라우트, 최초 테마, Provider, Same-Origin API와 페이지 상태 |
| `src/widgets` | 헤더, 검색·목록·지도 Shell·상세와 반응형 배치 |
| `src/features` | 폼·검색 적용, 선택과 패널 열림, 테마 전환 |
| `src/entities/parking-lot` | 정규화된 검색 조건, 원격 Query와 주차장 의미 표시 |
| `src/shared` | 생성 계약, 공통 UI, 화면 크기 구독과 클래스 병합 |

Harness가 위 계층을 역방향으로 참조하는 경로 별칭을 검증한다. 페이지의 서버 경계와 UI 접근성은 [디자인과 상호작용](../design/interaction-guidelines.md)을 따른다.

## 상태 소유자

- **URL Search Params**는 확정 이름·주소·필터·정렬과 지도 영역을 관리한다. 독립 지도 좌표가 명시된 반경 링크에는 `origin=map`을 사용한다. 카카오 장소를 선택한 반경은 현재 작업공간의 메모리를 사용한다.
- **TanStack Query**는 조건별 페이지, 시설별 상세, 장소 제안과 주차 현황을 관리한다. 커서는 현재 검색의 키에 종속된다. 409는 같은 조건에서 첫 페이지를 명시적으로 다시 읽는다. 장소 검색 제출마다 새 일시적 키를 쓰고 활동이 끝나면 요청을 취소하고 응답을 정리한다. 현황은 현재 검색과 시설 UUID 목록을 키로 사용한다.
- **Zustand**는 선택 시설, 좌우 패널 열림, 전체 지도 모드와 모바일 보기를 소유한다. 선택은 현재 URL 조건 범위에 묶는다. 좁은 화면에서는 명시적으로 선택할 때 상세를 조회하고, 데스크톱은 첫 결과를 미리 볼 수 있다.
- **컴포넌트와 DOM**은 검색 초안, 시트 포커스, 리사이징 중 너비를 관리한다. 너비는 CSS 변수와 ARIA 값에 반영하고 검색 상태에 저장하지 않는다.
- **테마와 지도 설정 쿠키**는 다음 문서 응답에도 적용한다. 초기 렌더는 서버가 읽은 쿠키와 같은 값으로 시작한다.

## 요청 및 계약

고정된 `PARKPREDICT_API_ORIGIN`에서 목록·지도·반경·UUID 상세·장소 검색 GET과 현황·요금 일괄 및 선택 시설 요금 구간 POST를 허용한다. 브라우저는 Same-Origin 경로를 요청한다. Route Handler는 허용 코드와 캐시 헤더를 유지하고 제한 시간과 요청 취소를 전달한다. [API 계약](../api/overview.md)

주차장 Query 캐시는 60초 동안 신선하며 비사용 5분 후 정리한다. 네트워크와 5xx는 최대 한 번 재시도한다. 장소 Query의 자동 재시도는 비활성이고 사용이 끝나면 즉시 정리한다. 공통으로 브라우저 취소 신호를 Fetch에 전달한다. 서울 현황 Query는 사용자 버튼에서만 실행한다. 앱 포커스, 연결 복구, 지도 조작과 검색 범위 변경은 현황을 자동으로 읽지 않는다. 서버 시각과 만료시각을 기준으로 열린 화면의 최신성 표시만 갱신한다. [TanStack Query 취소](https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation)

## 지도 객체와 공간 조회

동적 MapShell 아래에서 한 엔진만 마운트한다. 기본은 MapLibre이며 Kakao는 선택 시 SDK를 로드한다. 전환 시 WGS84 중심과 경계를 전달하고 엔진별 폐기를 실행한다. 반응형 크기는 `ResizeObserver`로 관찰해 프레임당 `resize` 또는 `relayout`을 수행한다. MapLibre는 `style.load`에서 주차장·목적지 레이어를 복원한다. 선택은 별도 소스를 사용한다. SDK 이벤트는 표시 영역을 갱신하며 공간 조회는 사용자가 확정할 때 실행한다. [설계 결정](../adr/0009-vector-map-styling.md) · [카카오맵 조건](../research/kakao-maps.md)

현황 변경은 MapLibre의 UUID Feature State로 색상과 고정 기호 불투명도를 갱신한다. 레이아웃 상태는 고정하고 현재 가용면 숫자는 가상 목록과 상세에서 제공한다. Kakao는 UUID별 기존 마커 이미지와 제목을 변경한다. 선택 외곽선과 시설 수 클러스터는 두 방식에서 유지된다. [현황 ADR](../adr/0010-seoul-availability-cache.md)

## 예상 요금

입력 도중에는 폼만 갱신한다. 확정하면 KST `feeArrival`과 `feeMinutes`를 공개 URL에 넣고 검색·카탈로그 요청과 독립적인 일괄 Query를 시작한다. Query 키에는 검색 범위·조건·정렬된 UUID가 들어가며 이전 배치에는 취소 신호를 전달한다. 목록은 UUID로 합치며, 요금순은 현재 불러온 결과에서 수치 오름차순 다음에 미계산을 배치한다.

표시 모드는 기본정보·주차 현황·예상 요금으로 전환한다. MapLibre의 가격은 별도 비클러스터 Source에서 UUID별 차이만 갱신한다. 확대하면 개별 가격이 보이고 선택 시설은 더 낮은 배율에서도 보인다. Kakao는 기존 시설 Marker에 가격 표기 이미지를 적용한다. 차트는 상세의 그래프 버튼으로 동적 로드하며, 선택 시설·조건별 한 응답의 과금 구간과 키보드 조작 슬라이더를 사용한다. [요금 ADR](../adr/0011-parking-fee-estimation.md)
