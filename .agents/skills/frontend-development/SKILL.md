---
name: frontend-development
description: ParkPredict의 Next.js 화면, 컴포넌트 또는 웹 데이터 흐름을 구현하거나 수정할 때 사용합니다.
---

# 웹 구현

공간 탐색과 공통 UI에는 [시각 방향](../../../docs/design/visual-direction.md), [디자인 시스템](../../../docs/design/design-system.md), [인터랙션](../../../docs/design/interaction-guidelines.md)을 적용합니다. 정상·로딩·오류와 데스크톱·모바일을 실제 브라우저에서 확인하고 키보드와 명시적 피드백을 검증합니다. 측정 원본과 개인 스크린샷은 Git 제외 경로에 보관합니다.

시각·상호작용 품질을 검토하는 작업은 [디자인 품질 검토](../design-quality-review/SKILL.md)와 함께 진행합니다.

1. [웹 지침](../../../apps/web/AGENTS.md)을 읽고 수정할 라우트, 관련 수용 기준과 기존 컴포넌트를 찾습니다. API를 사용하는 변경만 해당 요청·응답 계약을 확인합니다.
2. 데이터 출처와 인터랙션을 표시하고 렌더링 경계와 상태 소유자가 적절한지 확인합니다. 화면 조립, 표시, 계산의 책임이 섞이면 변경 범위 안에서 정리합니다.
3. 영향을 받는 로딩, 빈 데이터, 오류와 정상 상태를 점검합니다. 유효한 타입 경계와 키보드 동작, 좁은 화면에서의 주요 동작을 확인합니다. 지도 변경 시 렌더 및 요청 수의 측정 지점을 정합니다.
4. `pnpm lint:web`과 `pnpm typecheck:web`을 실행합니다. 라우트나 렌더링 변경 또는 기능 완료 시 `pnpm verify:web`으로 프로덕션 빌드까지 확인합니다. [검증 기준](../../../docs/engineering/quality-gates.md)
5. 공통 UI와 대표 화면 상태의 변경은 실제 컴포넌트를 사용하는 Story에 반영합니다. MSW 합성 응답으로 브라우저 테스트를 실행하고, 시각 기준선 변경은 개발자 승인을 받습니다. [Storybook](../../../docs/design/storybook.md)

완료 기준은 변경한 사용자 상태를 수용 기준에 대응시키고, 실행한 검사와 직접 확인한 UI 동작을 기록하는 것입니다.
