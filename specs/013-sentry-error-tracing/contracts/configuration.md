# 관측 설정 계약

| 범위 | 설정 |
| --- | --- |
| 실행 | PARKPREDICT_SENTRY_ENABLED 명시적 true, 기본 false |
| 웹 | NEXT_PUBLIC_SENTRY_DSN 공개 DSN, 활성 여부·샘플링·Release는 생산 빌드에 포함 |
| API | SENTRY_API_DSN 전용 DSN, 기존 실행 설정에서 읽음 |
| 공통 | SENTRY_ENVIRONMENT, SENTRY_RELEASE, SENTRY_TRACES_SAMPLE_RATE 기본 0.1 |
| 업로드 전용 | SENTRY_ORG, SENTRY_PROJECT, SENTRY_AUTH_TOKEN, 필요한 경우 SENTRY_URL |

인증 정보는 업로드 프로세스에서만 사용한다. 기본 실행과 자동 검증은 비활성이다. 부모의 샘플링 결정을 상속한다. 브라우저의 같은 출처 API와 웹의 고정 Spring API 주소에만 추적 정보를 전달한다. 요청 ID와 임의 사용자 입력은 Issue 그룹 기준으로 사용하지 않는다.
