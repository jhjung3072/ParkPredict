# 실행과 검증

- `pnpm infra:up` 이후 `pnpm dev`로 웹과 API를 실행한다.
- `pnpm api:schema` 및 `pnpm api:types`로 공개 계약과 타입을 갱신한다. `pnpm api:types:check`는 백엔드 없이 재현된다.
- `pnpm test:web`, `pnpm test:e2e`, `pnpm verify`를 실행한다. 실제 데이터 Smoke와 합성 E2E 조건은 프로젝트 README를 따른다.
