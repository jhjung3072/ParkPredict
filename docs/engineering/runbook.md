# Windows 로컬 실행과 검증

[README의 기본 기동](../../README.md#windows에서-실행)에서 시작한다. Git·Node.js 24·pnpm 10.33.4·Java 25 JDK와 Linux 컨테이너 모드 Docker Engine이 필요하다. `.env`가 없는 경우에만 `.env.example`을 복사해 PostgreSQL·Redis 암호를 설정한다. 실제 키는 로컬 환경에 입력한다. [포트와 상태 확인](local-infrastructure.md)

| 작업 | 명령 및 확인 방법 |
| --- | --- |
| 기본 시작 | `pnpm infra:up`, `pnpm infra:check`, `pnpm dev`. 개발 웹 3000에서 목록, API 8080의 `/api/v1/parking-lots?limit=1`에서 응답 확인 |
| 개발 서버 분리 | 별도 터미널에서 `pnpm dev:api`, `pnpm dev:web` |
| 전국 카탈로그 준비 | 승인된 `PUBLIC_DATA_SERVICE_KEY`로 `pnpm data:import`. 정상 게시 후 목록·반경을 조회 |
| 원천 연동 | Kakao Local은 서버 REST 키, 지도 전환은 브라우저 JavaScript 키와 등록 도메인. 서울·공단은 각 승인 키와 검증된 시설 매핑이 필요 |
| 합성 분석 | 카탈로그와 Kafka를 준비한 뒤 새 로컬 검증 환경에서 `pnpm analytics:demo seed <시드> 1000 <종료일>`. 화면의 해당 범위·DEMO 출처에서 확인. 이미 존재하는 개발 DEMO 시드를 사용할 때는 조회만 수행 |
| UI 카탈로그 | `pnpm storybook`의 6006에서 합성 응답으로 확인 |
| 좁은 지도 탐색 | Chromium 360×800에서 지도 탭의 ‘주차 조건’과 ‘지도 설정’을 열고 Escape로 각 버튼에 돌아오는지 확인. 목록에서 시설 선택 뒤 상세 시트를 확인. [측정 방법](../design/interaction-guidelines.md#모바일-지도-검증) |
| 선택적 관측 | [프로필 설정](observability.md)에 따라 API를 시작하고 `pnpm monitoring:up`. Prometheus 9090과 Grafana 3001에서 확인 |
| 선택적 오류 추적 | [Sentry 설정](sentry.md)에 따라 필요한 검증에서만 활성화 |
| 종료 | 개발 또는 Storybook 프로세스에서 Ctrl+C. `pnpm monitoring:down` 및 `pnpm infra:stop`으로 컨테이너를 정지하고 데이터 볼륨을 보존 |

외부 키 없는 검증에는 Storybook, 브라우저 Fixture 및 격리된 합성 통합 테스트를 사용한다. 신규 빈 DB에서 실제 전국 데이터 탐색은 승인 키와 게시 판본이 필요하다. 추적 및 데모 시드 작업은 기본 기동 단계와 구분해 실행한다.

Grafana의 Application Overview에서 5xx 축이 0~100%인지 확인한다. 요청 표본이 없는 구간은 비어 있고, 의존성 카드는 정상·중단·미수집을 녹색·빨강·회색과 상태명으로 표시한다. 로컬 검증 요청과 격리 상태 시험의 관측 범위는 [관측 문서](observability.md#검증-범위)에 기록한다.

```powershell
pnpm --filter web exec playwright install chromium
pnpm verify
pnpm verify:integration
pnpm verify:design
```

`pnpm verify:integration`은 생산 웹·API와 전용 Compose를 사용하며 기존 개발 DB와 독립적이다. `pnpm verify:design`은 승인 기준선을 고정 이미지에서 비교한다. 현재 실행한 API를 스냅샷과 직접 대조할 때는 `pnpm api:schema:check`를 사용한다. [검증 진입점](quality-gates.md) · [CI 재현](ci.md) · [분석 데모 데이터](exploration-analytics.md)
