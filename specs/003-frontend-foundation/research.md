# 선택 근거

- Next rewrite는 설정 시점 주소와 반환 제어가 제한된다. 직접 CORS는 별도 브라우저 출처 정책이 필요하다. 서버 런타임 고정 출처와 명시적으로 허용한 읽기 경로를 쓰는 Route Handler를 채택한다.
- SSR 데이터 prefetch 대신 서버가 테마와 문서 골격을 만들고 브라우저 Query가 첫 목록 및 선택 상세를 요청한다. 취소 신호, 새 키와 409 초기화를 조합한다. [TanStack Query](https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation)
- 빈 지도는 기하학 좌표판과 준비 상태로 표현한다. 실제 지도·검색 범위나 실시간 상태를 가정하지 않는다.
- 패널은 그리드 변수를 포인터 이동 중 DOM에 적용하고 편의 상태를 별도로 관리한다. 시트는 Radix 기반 컴포넌트로 포커스를 제어한다.
