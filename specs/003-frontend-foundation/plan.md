# 구현 계획. 관제형 탐색 웹

## 요약

App Router 서버 레이아웃과 상호작용용 작업공간을 조합한다. 서버 쿠키로 최초 테마를 그리고 브라우저의 URL과 Query 생명주기를 분리한다.

## 기술 환경과 구조

- `apps/web/src/app` 서버 라우트, 테마 초기화와 고정 API 프록시
- `apps/web/src/widgets` 탐색 패널과 헤더, `features` 검색·선택 상태, `entities` 주차장 계약과 표시, `shared` 타입·UI
- Next.js 16.4.6, React 19.3.0, TypeScript 5.9.3, Tailwind 4.3.3, Node 24.22.3. TanStack Query, Zustand, Zod, shadcn/ui 기반 토큰, Lucide, Radix, openapi-fetch.
- `scripts/api-contract.mjs`에서 정규화한 스냅샷과 생성 타입을 검사한다.
- Vitest·RTL·MSW, Playwright·axe 및 실제 격리되지 않은 로컬 STEP 7 데이터의 읽기 전용 Smoke.

## 헌법 검토

사용자 탐색 흐름, 실제 제공 값, 명시적인 상태와 오류, 접근성, 재현 가능한 검증, 서버 인증정보 보호를 반영한다. 공개 디자인 정책과 개인 측정 원본의 저장 위치를 구분한다.

## 산출물

[연구](research.md) · [상태 모델](data-model.md) · [계약](contracts/web-api.md) · [검증 절차](quickstart.md) · [디자인 방향](../../docs/design/visual-direction.md)
