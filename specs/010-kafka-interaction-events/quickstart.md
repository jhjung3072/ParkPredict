# 탐색 이벤트 로컬 확인

1. `pnpm infra:up` 및 `pnpm infra:check`를 실행한다.
2. `pnpm dev:api`와 `pnpm dev:web`을 실행한다.
3. 검색, 시설 선택, 현황, 요금, 추천 프리셋 및 실행, 비교를 수행한다.
4. [운영 절차](../../docs/engineering/kafka-interaction-events.md)로 토픽, 오프셋, DLT를 확인한다.
5. `pnpm verify` 및 `pnpm test:e2e`로 기존과 추가 기능을 검사한다.
