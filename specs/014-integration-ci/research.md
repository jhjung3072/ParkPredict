# 통합 테스트 구성 조사

기존 Harness는 웹·API 빌드와 테스트를 이미 수행한다. JUnit Testcontainers에는 실브로커 발행·저장·멱등성, 장애·복구, PostGIS와 Redis 회귀가 있다. 격리된 Compose 실행에서는 패키지 JVM, API 및 Chromium 연결과 OpenAPI 계약을 확인한다.

CI는 Node 24, pnpm 10.33.4, Java 25 및 기존 Gradle Wrapper를 사용한다. Python과 uv는 로컬 Spec Kit 환경용이다. Ubuntu CI에서는 기존 Node Harness에서 명세 구조를 검사한다. GitHub Actions는 읽기 권한과 검증된 전체 SHA를 사용한다. [GitHub 보안 지침](https://docs.github.com/en/actions/reference/security/secure-use)

Sentry 수동 작업은 기존 Turbopack SDK 빌드와 조직 CI 토큰을 사용한다. [Next.js Source Map](https://docs.sentry.io/platforms/javascript/guides/nextjs/sourcemaps/) · [Sentry 권한](https://docs.sentry.io/api/permissions/)
