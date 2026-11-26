---
name: code-verification
description: ParkPredict 변경 후 검증을 선택하고 실행하며 실패를 분석해 재검증할 때 사용합니다.
---

# 변경 검증

1. `git status --short`, staged 및 unstaged diff와 새 파일을 확인합니다. 앱 동작, 계약, 공통 설정, 문서 중 영향받는 범위를 파악합니다.
2. [Quality Gate](../../../docs/engineering/quality-gates.md)에서 가장 좁은 검사부터 선택합니다. 문서 및 구조는 `pnpm verify:architecture`, 여러 앱의 빠른 확인은 `pnpm verify:fast`, 기능 및 Harness 완료는 `pnpm verify`를 사용합니다. 현재 프로필에 포함된 검사를 별도로 다시 실행할 필요가 있는지 판단합니다.
3. 첫 실패의 명령, 종료 코드와 관련 로그를 확인합니다. 구현 작업 범위 안에서 원인을 최소 수정하고 해당 검사부터 다시 실행합니다. 같은 문제는 최대 3회 수정 및 재검증 후 원인과 영향을 보고합니다.
4. 필요한 최종 프로필을 실행하고 `git diff --check` 및 staged diff를 확인합니다.

완료 기준은 명령별 성공·실패·미실행 결과와 남은 문제를 근거와 함께 보고하는 것입니다. 검증 규칙이나 테스트 기대값의 변경은 요구사항이 바뀌는 경우에만 검토합니다.
