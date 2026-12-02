---
name: design-quality-review
description: ParkPredict 웹 UI의 디자인 품질을 실제 브라우저와 프로젝트 디자인 기준으로 검토할 때 사용합니다.
---

# 디자인 품질 검토

1. [웹 지침](../../../apps/web/AGENTS.md)과 [시각 방향](../../../docs/design/visual-direction.md), [디자인 시스템](../../../docs/design/design-system.md), [인터랙션](../../../docs/design/interaction-guidelines.md)을 사용한다. [제품 문맥](../../../PRODUCT.md)과 [디자인 문맥](../../../DESIGN.md)은 검토용 요약이며 기존 문서와 CSS를 따라 갱신한다.
2. 사용자 작업과 검토할 화면을 정하고 변경 전 생산 Chromium 화면을 캡처한다. 동일 데이터, 테마, 화면 폭에서 실제 타일과 고정 타일을 기록한다.
3. Impeccable Critique로 사용자 흐름을 살피고 Audit로 접근성, 반응형, 테마, 성능을 확인한다. 시각 판단과 측정을 각각 기록한다. 필요한 경우 Hallmark Audit의 앱 범위로 시각 패턴·렌더를 추가 확인한다. [설치 및 명령](../../../docs/design/review-workflow.md)
4. 발견 사항을 실제 결함, 문맥에 맞는 패턴, 보류할 디자인 결정으로 기록한다. 중복을 합치고 근거가 있는 범위 안에서 `frontend-development` 흐름으로 수정한다.
5. 빌드, Playwright, axe, 필요한 Detector 또는 Sloplint를 실행한다. UI 변경은 Storybook의 고정 환경에서 재현한다. 같은 화면을 다시 캡처해 눈으로 비교하고, 개발자가 승인한 기준선만 등록한다. 검사 출력과 개인 캡처는 Git 제외 위치에 보관한다. [Storybook](../../../docs/design/storybook.md)
6. 결과와 남은 제한을 개발자에게 보고한다. 주요 화면 구조나 시각 정체성을 바꾸는 결정은 실행 전에 승인받는다.

지도·집계·추적의 기존 동작과 Quality Gate를 유지한다. 외부 디자인 기능은 사용자의 작업 범위와 데이터 정책을 따른다.
