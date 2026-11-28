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

- **URL Search Params**는 확정 이름·주소·필터·정렬을 관리한다. Zod로 중복·정수·허용값을 검사한다. 제출은 App Router가 지원하는 브라우저 History 연동으로 갱신한다.
- **TanStack Query**는 조건별 페이지와 시설별 상세를 관리한다. 목록의 커서는 응답을 그대로 사용한다. 적용 조건이 바뀌면 Key와 시작 커서가 바뀐다. 409는 같은 조건에서 첫 페이지를 명시적으로 다시 읽는다.
- **Zustand**는 선택한 시설과 좌우 패널 열림·모바일 보기를 소유한다. 선택은 현재 URL 조건 범위에 묶는다. 좁은 화면에서는 명시적으로 선택할 때 상세를 조회하고, 데스크톱은 첫 결과를 미리 볼 수 있다.
- **컴포넌트와 DOM**은 검색 초안, 시트 포커스, 리사이징 중 너비를 관리한다. 너비는 CSS 변수와 ARIA 값에 반영하고 검색 상태에 저장하지 않는다.
- **테마 쿠키**는 다음 문서 응답에도 적용한다. 초기 렌더는 서버가 읽은 쿠키와 같은 값으로 시작한다.

## 요청 및 계약

고정된 `PARKPREDICT_API_ORIGIN`에서 목록·지도·반경·UUID 상세 GET만 허용하는 Route Handler를 사용한다. 브라우저는 Same-Origin 경로를 요청한다. 직접 CORS는 배포 시 두 출처의 정책 관리가 필요하고, rewrite는 시간 제한과 실패 변환을 세밀하게 다루기 어렵다. Route Handler는 쿼리, HTTP 상태, 콘텐츠 타입과 캐시 헤더를 유지하고 제한 시간과 요청 신호를 전달한다. [API 계약](../api/overview.md)

Query 캐시는 60초 동안 신선하며 비사용 5분 후 정리한다. 포커스·재연결 갱신은 해제한다. 네트워크와 5xx는 최대 한 번 재시도하며, 브라우저 취소 신호는 Fetch에 전달한다. 동일 원격 데이터를 Zustand에 복제하지 않는다. 서울 현황은 향후 사용자 요청에서만 별도 Query를 실행한다. [TanStack Query 취소](https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation)

## 후속 지도 연결

현재 지도 위젯은 실제 지도 영역의 경계와 연결 상태를 제공한다. 카카오맵 자격과 키를 준비한 다음 SDK·지도 뷰포트·마커·클러스터와 `/map`, `/nearby` 타입을 연결한다. 좌우 패널 리사이징에서 지도 크기 재계산을 구독할 수 있다. 실제 지도나 현황 요청은 해당 기능의 사용자 상호작용에 따라 실행한다. [카카오맵 조건](../research/kakao-maps.md)
