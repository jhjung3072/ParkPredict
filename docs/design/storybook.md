# Storybook 디자인 시스템

저장소 루트에서 `pnpm storybook`을 실행하고 [Storybook](http://127.0.0.1:6006/)을 연다. 상단 툴바의 테마와 화면 너비를 바꿀 수 있다. Button 및 Badge 문서의 Controls로 크기, 속성, 상태를 확인한다. `pnpm storybook:build`는 정적 카탈로그를 생성한다.

Story는 [디자인 기준](../../DESIGN.md)과 실제 서비스의 CSS·Tailwind 토큰, 상태 아이콘, Radix 포털을 사용한다. 스토리별 QueryClient와 Zustand 상태를 두고, 화면 테마는 툴바에서 관리한다. 합성 데이터는 MSW가 처리하며 브라우저 API 요청과 지도 스타일·타일은 동일 출처에 가둔다. 백엔드, 데모 시드, 외부 지도 API 키는 필요 없다.

| 카탈로그 | Story |
| --- | --- |
| Foundations | 디자인 원칙, 색상·타이포그래피·간격·경계·아이콘, 테마·상태·접근성·반응형 |
| Components | Button Default·Variants, Badge Default·States, Search and Filter, Tooltip |
| Product Components · Parking | Selected and Long Name, Availability, Fees, Detail with Missing Data |
| Product Components · Recommendation | Presets, Result, Open Comparison, Comparison Keyboard |
| Patterns · Explorer | Default, Detail, Mobile Detail, Map Loading, Map Error, Loading, Loading to Ready, Empty, Error, Retry |
| Patterns · Analytics | Dashboard, Light Dashboard, Empty |

## 검증

로컬 브라우저를 처음 설정할 때 `pnpm --filter web exec playwright install chromium`을 실행한다. 시각 비교에는 Docker Engine이 필요하다.

| 명령 | 결과 |
| --- | --- |
| `pnpm test:storybook` | Chromium에서 각 Story를 렌더링하고 play 함수와 axe를 실행한다. |
| `pnpm test:visual:update` | 정적 빌드의 검토용 후보를 Git 제외 영역에 생성한다. |
| `pnpm test:visual:candidate` | 후보와 재실행 결과를 비교한다. |
| `pnpm test:visual` | 승인된 기준 이미지를 비교한다. 기준이나 승인 정보가 누락되면 실패한다. |
| `pnpm verify:design` | 정적 빌드, 컴포넌트 검사와 승인 기준 비교를 실행한다. |

후보는 버튼·배지, 현황·요금·목록, 추천, 데스크톱·360px 비교, 지도와 시설 상세, 조회 로딩·빈 상태·실패, 밝은·어두운 분석으로 구성한다. 타이포그래피와 간격을 공통 요소에서 빠르게 잡고, 지도·차트·모바일 포털은 실제 화면에서 비교한다. 360px에서 가로 넘침, 44px 닫기 버튼, 비교 표의 방향키 스크롤, 모바일 상세의 포커스 복귀도 검사한다. 현재 자동 검사의 범위는 axe가 검사할 수 있는 WCAG 2.1 A·AA 규칙과 코드에 명시한 상호작용이다.

스크린샷 환경은 Playwright 1.65.1 공식 Ubuntu Noble Linux amd64 이미지다. [실행 스크립트](../../scripts/storybook-visual.mjs)의 다이제스트가 Chromium과 컨테이너 글꼴을 고정한다. Windows에서도 같은 Docker 환경을 쓴다. 뷰포트 1440×900 및 360×800, 배율 1, `ko-KR`, `Asia/Seoul`, 합성 시각, reduced motion과 고정 벡터 타일을 쓴다. SwiftShader 지도를 화면에 포함한다. 비교 허용치는 색 거리 임계값 0.1과 기본 최대 3픽셀이다. 모바일 상세의 제목 글리프에서 250픽셀의 래스터 편차를 관측해 해당 이미지 한 장에만 256픽셀(0.09%)을 허용한다. Docker는 loopback만 사용한다. 실제 지도 연동은 기존 Playwright 검증으로 확인한다.

Linux에서는 Docker 테스트 프로세스가 실행자의 UID·GID를 사용한다. 결과 파일과 임시 디렉터리 정리는 같은 사용자 권한으로 수행된다.

## 기준선 승인과 갱신

1. `pnpm storybook:build`와 `pnpm test:visual:update`를 실행한다. 출력 경로의 PNG를 검토하고 `pnpm test:visual:candidate`로 재현성을 확인한다.
2. 개발자가 변경된 디자인과 이미지를 검토한다. 합성 데이터가 담긴 승인된 PNG만 `apps/web/tests/visual/baselines/`에 복사한다. 같은 경로에 `approved.json`을 만들고 `image`에 실행 스크립트의 전체 이미지 식별자를, `review`에 승인한 PR이나 승인 기록의 식별자를 입력한다.
3. `pnpm verify:design`을 실행한다. 비교에 실패하면 터미널의 결과 경로에서 Expected·Actual·Diff를 확인한다. 의도한 UI 변경도 동일한 개발자 검토 절차를 적용한다.

초기 기준선 17장은 2026-12-02 개발자 승인을 받아 등록했다. Design Quality Gate는 정적 Storybook 빌드, 브라우저·axe 검사와 승인된 시각 기준선 비교를 필수로 실행한다. 승인 정보나 기준 이미지의 누락은 실패로 처리한다. CI의 후보 생성과 갱신은 금지한다. 생성물, 실패 이미지와 개인 결과는 Git 제외 영역에 저장한다. [승인 기록](../../apps/web/tests/visual/baselines/approved.json)
