# 프론트엔드 구조와 상태

Next.js App Router의 페이지·레이아웃은 서버 컴포넌트를 기본으로 삼고 지도 SDK, 필터 상호작용, 브라우저 크기 처리가 필요한 UI만 클라이언트 경계 안에 둡니다. 앱 기능이 생길 때 아래 필요한 영역만 생성합니다.

| 경로 | 책임 |
| --- | --- |
| `src/app` | 메인 지도 페이지, 경로·레이아웃과 검색 URL 초기화 |
| `src/widgets` | 지도·목록·상세 패널의 조합과 화면 배치. 실제 복합 위젯이 생길 때 도입 |
| `src/features` | 목적지 검색, 영역·반경 검색, 유형·요금 필터, 시설 선택·비교, 추천 조건·정렬, 명시적 현황 조회 |
| `src/entities` | 주차장 타입·표시 값·공유 표현. 여러 기능에서 재사용될 때 분리 |
| `src/shared` | API 호출, 키 등록, UI 기반 요소·형식화 유틸리티 |

웹은 같은 출처 경로로 고정된 Spring API에 접근하도록 개발 프록시 또는 Next rewrite를 검토합니다. 서버 키와 외부 데이터 호출은 해당 역할의 서버 또는 브라우저 SDK 경계에서만 수행합니다. 임의 프록시 대상이나 Next에 중복 계산을 두지 않습니다. [서버·클라이언트 경계](https://nextjs.org/docs/app/getting-started/server-and-client-components) · [Next rewrites](https://nextjs.org/docs/app/api-reference/config/next-config-js/rewrites)

## 상태 소유자

- **URL Search Params**는 적용된 목적지 좌표·표시 라벨, bbox 또는 반경, 도착·체류, 유형·요금 필터, 정렬과 추천 모드를 공유·복원합니다. 가중치를 공유해야 할 때만 URL에 추가하고 키와 위치 허용 권한은 포함하지 않습니다. 초기 로드는 기본 검색만 복원합니다.
- **TanStack Query**는 기본 목록·상세·요금·현황 결과와 로딩·실패 상태를 관리합니다. 키는 현재 적용된 필터와 정렬 또는 정규화한 시설 ID 목록을 사용합니다. 현재 현황을 목록 응답이나 장기 브라우저 저장에 복제하지 않습니다.
- **Zustand**는 이동 중인 지도 카메라, 활성 시설 ID, 지도·목록에서 공유하는 선택, 비교 트레이와 같은 일시 UI 상태를 소유합니다. 적용된 검색 조건은 URL에서 읽습니다.
- **컴포넌트 상태**는 입력 중인 텍스트, 열림·닫힘, 필터 초안과 키보드 포커스를 관리합니다. 제출 때만 URL이나 요청을 갱신합니다.

### 요청 정책

| 종류 | 초기 구현 정책 |
| --- | --- |
| 기본 목록·상세 | `staleTime` 60초, `gcTime` 5분 후보. 지도 `idle` 뒤 약 250ms debounce, 정규화 키와 서버 상한, 요청 취소 신호 연결. 재연결·포커스 자동 갱신은 기본 해제. 사용자가 선택한 범위로 기본정보만 요청 |
| 요금·추천 | 동일한 시설·시간·필터 기준에서 키를 재사용. 사용자의 입력 확정 또는 실행 동작으로 조회. 현황 포함을 명시하지 않은 추천은 서울 원천을 호출하지 않음 |
| 현재 현황 | 이벤트 핸들러에서 명시 호출하거나 비활성 Query를 수동 조회. `staleTime=0`, `gcTime`은 후보 hard TTL 이내. `refetchOnMount`, `refetchOnWindowFocus`, `refetchOnReconnect`, `refetchInterval`, `retry`를 모두 끔. SSR, 경로 prefetch, URL 복원, 지도 이동에서 현황 요청 없음 |

캐시의 최신 여부는 브라우저 캐시 타이머가 아닌 응답의 원천 시각 및 만료 시각으로 판정합니다. 표시 상태는 시간이 지나면 재계산할 수 있지만 서버 호출을 예약하지 않습니다. 서버 hard 만료 이후에는 브라우저도 수치를 숨깁니다. [TanStack 수동 요청](https://tanstack.com/query/latest/docs/framework/react/guides/disabling-queries) · [취소](https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation)

## 지도와 접근성

데스크톱은 지도·목록·상세 패널, 모바일은 지도와 접고 펼치는 목록·상세를 사용합니다. 선택한 시설을 마커 표시와 목록 포커스에서 통일하되 지도 자동 이동이 다시 현황 요청을 일으키지 않게 합니다. 마커는 화면 내 결과로 제한하고 클러스터를 사용합니다. 서버의 결과 한도를 넘으면 확대를 안내합니다. 큰 목록은 실제 데이터 크기와 렌더링 측정 후 TanStack Virtual을 도입하며, 선택과 키보드 포커스가 가상화로 유실되지 않도록 검증합니다.

비교는 최대 4개 후보를 같은 목적지·도착·체류 조건으로 나란히 보여 줍니다. 운영이나 요금 규칙, 현재 현황이 없으면 이유를 표시합니다. shadcn/ui는 패널·입력 등 필요한 곳부터 검토합니다. 오류·빈 목록·로딩·성공, 키보드로 목적지 선택과 필터 변경, 모바일 좁은 화면을 Vitest와 Playwright 도입 후 검증합니다. [카카오맵 조건](../research/kakao-maps.md) · [REST 계약](../api/overview.md)
