# 오류 추적과 소스 맵 검증

ParkPredict는 웹의 브라우저·App Router Node 서버와 Spring Boot API에 서로 다른 프로젝트를 사용합니다. Sentry에서는 개별 오류와 연결된 요청을 찾고, Prometheus와 Grafana에서는 서비스 상태와 지표를 확인합니다. Kafka는 탐색 행동을 별도로 저장합니다.

## 로컬 실행

기존 루트 `.env`에 각 프로젝트 DSN을 설정합니다. 기본값은 `PARKPREDICT_SENTRY_ENABLED=false`입니다. 켜려면 두 앱을 다시 실행하고 웹 생산 빌드는 새로 만듭니다.

```powershell
$env:PARKPREDICT_SENTRY_ENABLED = 'true'
$env:SENTRY_TRACES_SAMPLE_RATE = '0.1'
pnpm dev
```

- `NEXT_PUBLIC_SENTRY_DSN`은 웹 프로젝트의 공개 DSN입니다. 브라우저 활성화, DSN, 환경과 Release는 빌드 시점에 고정됩니다. `SENTRY_API_DSN`은 API 프로젝트가 런타임에 읽습니다.
- `SENTRY_ENVIRONMENT` 기본값은 `local`입니다. 합성 검증은 별도 환경을 사용합니다. 제품별 Release는 명시적으로 지정할 수 있고, 웹 빌드 및 API 개발 실행의 자동 식별자는 Git SHA와 실행별 UUID를 포함합니다.
- 부모 Trace의 샘플링을 이어받습니다. 부모가 없는 요청의 기본값은 0.1입니다. 제한된 검증에서만 1.0을 사용합니다. 세션 리플레이, 프로파일링, 로그 수집은 비활성입니다.
- 비활성화는 `PARKPREDICT_SENTRY_ENABLED=false`로 변경한 뒤 두 앱을 재시작하고 웹 빌드를 다시 만듭니다. Sentry는 핵심 Health에 참여하지 않습니다.
- 패키지 JVM으로 실행할 때에는 평소 Spring 프로필에 `sentry`를 추가하고 활성화 변수와 API DSN을 함께 전달합니다.

Developer 무료 플랜의 공식 포함량은 오류 5천 건과 스팬 5백만 건입니다. 로컬 검증 뒤 샘플율을 기본값으로 복구합니다. [Sentry 요금표](https://sentry.io/pricing/)

## 수집 정책

렌더 경계는 지도와 분석의 나머지 화면을 유지하며 키보드로 다시 시도할 수 있습니다. 경계와 QueryCache는 복구에 필요한 상태를 표시합니다. 예외가 처리되지 않거나 BFF 전송, DB, Kafka 최종 처리에 실패했을 때 오류를 수집합니다. 일반적인 입력 오류, 취소, 외부 한도 소진과 중간 재시도는 Issue에서 제외합니다. Kafka 및 외부 시스템의 반복 오류는 유형당 분당 한 건으로 제한합니다.

Breadcrumb는 검색·시설 선택·현황·요금·추천·비교·분석 진입·지도 스타일·재시도의 고정 작업 이름과 최대 16건으로 제한합니다. 이벤트나 요청 본문을 복사하지 않습니다. 오류·트랜잭션·스팬에서 원본 URL, 사용자, 쿠키, 헤더, 예외 메시지, SQL 및 파라미터를 제거합니다. SDK가 생성한 스택 위치와 Debug ID는 원본 코드 추적을 위해 보존합니다.

브라우저는 같은 출처의 검색·요금·추천·분석 등 허용 API에만 추적 헤더를 첨부합니다. 웹 서버는 고정된 Spring API Origin에 현재 스팬의 추적 헤더를 전달합니다. 브라우저 Trace, BFF·API 스팬, PostgreSQL 일부 조회를 Trace ID로 연결합니다. `X-Request-ID`는 API 로그와 오류 이벤트의 요청 참조입니다.

## 명시적 소스 맵 업로드

`SENTRY_ORG`·`SENTRY_PROJECT`·`SENTRY_AUTH_TOKEN`과 필요한 경우 지역 API 주소 `SENTRY_URL`을 빌드 프로세스에 제공한 뒤 `pnpm sentry:build`를 실행합니다. 업로드 대상은 웹 프로젝트입니다. 공식 권한 문서의 최소 CI 범위와 Handoff 자격의 호환 여부를 확인합니다. 토큰을 NEXT_PUBLIC 값으로 지정하지 않습니다. [Agent Handoff](https://sentry.io/agent-handoff.md) · [API 권한](https://docs.sentry.io/api/permissions/)

Handoff CLI의 인증 자격으로 업로드할 수 있으면 PowerShell의 빌드 세션에만 전달합니다.

```powershell
$env:SENTRY_AUTH_TOKEN = (sentry auth token --json | ConvertFrom-Json)
try { pnpm sentry:build } finally { Remove-Item Env:SENTRY_AUTH_TOKEN }
```

업로드 빌드는 Turbopack이 생성한 Debug ID와 소스 맵을 전송할 수 있습니다. Sentry에 원본 프로젝트 코드가 전송되므로 승인된 코드로만 실행합니다. SDK의 삭제 옵션으로 브라우저 정적 소스 맵을 정리합니다. 검증은 Issue의 Releases, Environment와 원본 스택을 확인하고, Project Settings의 Source Maps에서 Artifact Bundle을 대조합니다. Performance/Explore의 Trace View에서 웹·API 스팬의 부모와 자식 관계를 확인합니다.

GitHub의 `Sentry Source Maps` 워크플로는 기본 브랜치에서 수동으로 실행합니다. 환경에 필요한 비밀과 변수, 실행 절차는 [CI 실행 지침](ci.md)에 있습니다.

## 로컬 검증과 성능

별도 합성 검증의 실제 Sentry Cloud에서 Browser·React 오류의 원본 매핑과 Browser → BFF → Spring Boot → PostgreSQL의 부모·자식 span을 확인했습니다. 전송 실패 격리는 로컬 수신기 연결 거부로 검증했습니다. SSR 원본 줄 매핑, Kafka DLT Cloud 전송 및 선택적 GitHub Source Maps 워크플로는 확인 범위 밖입니다. [원격 검증 상태](ci.md)

`node scripts/sentry-receiver.mjs`는 루프백에서만 합성 Envelope를 받습니다. HTTP 503을 재현하려면 `PARKPREDICT_SENTRY_RECEIVER_FAIL=1`을 설정합니다. 두 SDK의 DSN에 서로 다른 합성 프로젝트 ID와 수신기 주소를 설정하고 샘플률 1.0으로 실행합니다. Verify와 CI는 일반 설정으로 실행합니다.

`PARKPREDICT_SENTRY_PERFORMANCE=1`로 `pnpm test:e2e:live sentry-performance-live`를 실행합니다. Sentry 적용 전, 비활성화 및 루프백 수신기로 활성화한 생산 빌드를 같은 Chromium과 지도 조회 조건의 새 컨텍스트에서 비교합니다. 표본 수, 타일 조건과 반복 탐색 메모리 측정 방법은 [성능 재측정](ci.md#성능-재측정)에서 확인합니다.
