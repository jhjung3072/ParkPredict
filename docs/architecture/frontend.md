# 프론트엔드 구조와 상태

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

- **URL Search Params**는 확정 이름·주소·필터·정렬과 영역 또는 목적지 좌표·반경을 관리한다. Zod와 공간 수치 검증을 적용하고 브라우저 History 연동으로 제출을 반영한다.
- **TanStack Query**는 조건별 페이지와 시설별 상세, 장소 제안을 관리한다. 커서는 URL 조건의 Key에 종속된다. 409는 같은 조건에서 첫 페이지를 명시적으로 다시 읽는다. 장소 응답은 현재 장소 검색 흐름에서만 메모리에 보유한다.
- **Zustand**는 선택 시설, 좌우 패널 열림, 전체 지도 모드와 모바일 보기를 소유한다. 선택은 현재 URL 조건 범위에 묶는다. 좁은 화면에서는 명시적으로 선택할 때 상세를 조회하고, 데스크톱은 첫 결과를 미리 볼 수 있다.
- **컴포넌트와 DOM**은 검색 초안, 시트 포커스, 리사이징 중 너비를 관리한다. 너비는 CSS 변수와 ARIA 값에 반영하고 검색 상태에 저장하지 않는다.
- **테마 쿠키**는 다음 문서 응답에도 적용한다. 초기 렌더는 서버가 읽은 쿠키와 같은 값으로 시작한다.

## 요청 및 계약

고정된 `PARKPREDICT_API_ORIGIN`에서 목록·지도·반경·UUID 상세·장소 검색 GET을 허용하는 Route Handler를 사용한다. 브라우저는 Same-Origin 경로를 요청한다. Route Handler는 쿼리, HTTP 상태, 콘텐츠 타입과 캐시 헤더를 유지하고 제한 시간과 요청 신호를 전달한다. [API 계약](../api/overview.md)

주차장 Query 캐시는 60초 동안 신선하며 비사용 5분 후 정리한다. 네트워크와 5xx는 최대 한 번 재시도한다. 장소 Query의 자동 재시도는 비활성이고 사용이 끝나면 즉시 정리한다. 공통으로 브라우저 취소 신호를 Fetch에 전달한다. 서울 현황은 향후 사용자 요청에서만 별도 Query를 실행한다. [TanStack Query 취소](https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation)

## 지도 객체와 공간 조회

지도 코드는 동적 청크로 로드하고 가시 크기가 확보되면 Kakao SDK를 한 번 요청한다. 지도·마커·클러스터·원은 위젯의 참조에서 관리한다. `ResizeObserver`의 크기 변경은 프레임 단위로 합쳐 중심을 유지한 채 `relayout`을 호출한다. `idle`은 현재 보이는 범위만 갱신한다. 사용자가 확정한 `/map`·`/nearby` 조건은 URL에 남겨 뒤로 가기, 새로고침 및 공유를 지원한다. 주차장 선택은 범위 확정과 독립한다. [설계 결정](../adr/0008-interactive-parking-map.md) · [카카오맵 조건](../research/kakao-maps.md)
