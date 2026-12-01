# SDK와 전송 경계 조사

- Next.js 16과 Turbopack을 공식 지원하는 Sentry Next.js 11.21.0을 사용한다. 브라우저 시작 코드와 Node instrumentation, Debug ID 업로드를 사용한다. [Next.js 공식 수동 설치](https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/)
- Spring Boot 4용 Sentry Java 8.66.0 Starter를 사용한다. 기존 Actuator를 보존하며 필요 단계만 추적한다. [Spring Boot 공식 안내](https://docs.sentry.io/platforms/java/guides/spring-boot/) · [Java SDK 소스](https://github.com/getsentry/sentry-java)
- 공식 일회용 Handoff로 기존 조직의 인증을 확인한다. 소스 업로드 권한이 필요한 때 CI 범위와 Handoff의 재사용 가능 여부를 확인한다. [Agent Handoff](https://sentry.io/agent-handoff.md) · [권한 목록](https://docs.sentry.io/api/permissions/) · [서비스 요금](https://sentry.io/pricing/)
