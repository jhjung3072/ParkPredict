# 통합 검증 구현 계획

확인한 기본 브랜치 main에서 Push와 PR 검증을 실행한다. 같은 Ubuntu 작업에서 Harness와 생산 빌드를 한 번 실행한 뒤 실제 패키지의 OpenAPI와 브라우저 흐름을 검사한다. 기존 Testcontainers의 도메인 및 장애 검사를 재사용하고 전용 Compose 스택을 연결 검증에 쓴다.

Sentry 업로드를 수동 기본 브랜치 작업으로 관리한다. 검증용 웹 빌드, 실제 API와 LCP 계측에서 비밀을 로드하지 않는다. 기존 Playwright, 성능과 자료 정책을 재사용한다.

[조사](research.md) · [실행 계약](contracts/integration.md) · [작업](tasks.md)
