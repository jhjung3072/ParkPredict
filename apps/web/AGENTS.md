# 웹 개발 지침

현재 화면과 레이아웃은 `src/app`의 Next.js App Router에 있습니다. 변경 전 기존 라우트와 컴포넌트에서 책임과 데이터 흐름을 확인합니다.

- Server Component를 기본으로 사용합니다. 이벤트, 상태, 효과 또는 브라우저 API가 필요한 부분에서만 `'use client'`를 적용하고 경계를 해당 컴포넌트 가까이에 둡니다. 클라이언트에 전달하는 값은 직렬화 가능해야 합니다.
- 외부 응답은 경계에서 검증하거나 좁힙니다. TypeScript strict 모드를 유지하고 `any`와 근거 없는 타입 단언을 피합니다. Props와 API 타입은 소비자가 필요한 계약을 표현합니다.
- 라우트는 화면 구성과 데이터 전달을 담당하고 표시 컴포넌트에는 UI 책임을 둡니다. 요금 계산 등 비즈니스 규칙은 별도로 검증 가능한 함수에 둡니다. 원격 데이터와 캐시는 서버 상태로 다루고 선택, 입력, 모달 상태는 가까운 클라이언트 컴포넌트가 소유합니다.
- 영향받는 화면의 로딩, 오류, 빈 결과와 정상 상태를 정의합니다. 의미 있는 HTML, 입력 레이블, 키보드 조작, 포커스 표시, 대비를 확인합니다. 좁은 화면과 넓은 화면에서 같은 주요 동작을 완료할 수 있어야 합니다.
- 비밀 값은 서버에서 읽습니다. `NEXT_PUBLIC_` 값은 사용자에게 공개 가능한 값만 사용합니다. 사용자 데이터와 권한이 필요한 응답의 캐시 범위를 확인합니다.
- 렌더링 모드와 클라이언트 번들에 영향을 주는 변경은 빌드 출력이나 개발 도구로 확인합니다. 화면 진입에 필수적이지 않은 큰 클라이언트 모듈의 로딩 시점을 검토합니다.
- URL은 확정 검색, TanStack Query는 서버 상태, Zustand는 공유 선택과 열림을 소유합니다. 의존 방향은 app → widgets → features → entities → shared를 따릅니다. [구조와 상태](../../docs/architecture/frontend.md)
- 관제형 테마와 인터랙션을 의미 토큰으로 구현합니다. 실제 응답으로 제공 범위와 상태를 표시하고 대표 데스크톱·모바일을 브라우저에서 확인합니다. [디자인 시스템](../../docs/design/design-system.md) · [인터랙션](../../docs/design/interaction-guidelines.md)
- 서울 현황은 사용자 동작에서만 조회합니다. SSR, 경로 prefetch, 화면 포커스·재연결 및 지도 이동에서 현황을 자동 요청하지 않습니다. [상태와 요청 정책](../../docs/architecture/frontend.md)
- 루트의 `pnpm verify:web`로 타입 생성 일치, Lint, TypeScript, 단위 테스트와 빌드를 확인합니다. 사용자 흐름 변경은 `pnpm test:e2e`와 실제 화면의 상태·화면 크기를 확인합니다. [검증 기준](../../docs/engineering/quality-gates.md)
- 공통 UI·테마나 탐색·분석 화면을 변경하면 대표 Story에서 실제 컴포넌트와 상태를 확인합니다. UI 동작과 axe는 `pnpm test:storybook`으로, 승인된 시각 기준선은 `pnpm verify:design`으로 검증합니다. [Storybook](../../docs/design/storybook.md)
