# 구현 계획

정책과 구현 토큰을 기존 문서에 연결한다. Next.js Vite Storybook으로 실제 컴포넌트를 합성 Fixture와 조립한다. 기존 Vitest 구성과 별도로 Chromium Story 프로젝트에서 인터랙션과 접근성을 검증한다. 기존 생산 앱 E2E와 백엔드 검증을 사용한다.

Playwright 이미지를 버전과 Linux amd64 digest로 고정한다. Storybook 정적 빌드와 테스트 파일만 격리 실행 환경에 전달한다. 후보와 결과는 개인 실행 영역에 보관하고 개발자가 승인한 스냅샷만 공식 기준으로 관리한다. 병렬 CI Job이 Storybook을 검증하며 승인 뒤에는 시각 비교에 실패하면 Job이 실패한다.

[공식 자료와 호환성](research.md) · [검증 계약](contracts/visual.md) · [헌법](../../.specify/memory/constitution.md)
