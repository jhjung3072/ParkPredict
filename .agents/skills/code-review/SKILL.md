---
name: code-review
description: ParkPredict 변경 코드에서 요구사항 누락, 버그, 위험과 테스트 공백을 확인하는 리뷰에 사용합니다.
---

# 변경 코드 리뷰

1. `git status --short`, `git diff`, `git diff --cached` 및 관련 새 파일을 확인합니다. 변경된 동작에 연결되는 수용 기준, 앱 지침과 선택된 ADR을 확인합니다. [문서 색인](../../../docs/README.md)
2. 정상, 실패, 기존 입력과 동시성 경로를 따라갑니다. API 계약, 보안, 데이터 일관성, 성능 회귀, 모듈 책임, 테스트 누락을 변경 근거로 검토합니다.
3. 관련 가설을 확인할 때 `pnpm verify:architecture`, `pnpm lint:web`, `pnpm typecheck:web`, `pnpm test:api` 중 필요한 명령을 선택합니다. [검증 기준](../../../docs/engineering/quality-gates.md)
4. 심각도 순으로 파일과 줄, 발생 조건, 사용자에게 미치는 영향을 보고합니다. 발견이 없으면 확인한 범위와 남은 검증 공백을 기록합니다. 발견 사항의 수정은 별도로 사용자 승인을 받습니다.

완료 기준은 리뷰 범위, 검증 근거와 발견 사항을 전달하는 것입니다.
