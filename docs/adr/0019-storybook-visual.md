# ADR 0019 · Storybook과 시각 회귀 검증

## 결정

공식 Next.js Vite 프레임워크로 Storybook을 구성한다. 스토리는 실제 컴포넌트와 스타일을 가져오고, 독립적인 Provider 상태와 MSW 합성 응답으로 실행한다. Next.js 프로덕션 빌드는 기존 Turbopack 흐름을 사용한다.

Storybook Vitest Addon은 Chromium에서 play 함수와 axe 검사를 실행한다. Playwright는 고정한 Chromium과 Linux 이미지에서 정적 Storybook을 검증한다. 지도 바탕은 로컬 스타일과 벡터 응답으로 고정하고 실제 서비스 연동은 기존 생산·통합 Playwright에서 검사한다.

정상 비교는 승인한 PNG가 없거나 화면이 허용 오차를 넘으면 실패한다. 개발자는 검토용 후보를 별도 명령으로 생성하고 승인 근거와 함께 등록한다. GitHub Actions는 독립 Design Quality Gate를 실행하고 최초 승인 대기는 별도로 표시한다.

## 근거

Windows와 Linux에서 같은 브라우저 버전으로도 글꼴과 WebGL 출력이 달라진다. 공식 이미지의 다이제스트를 고정하여 개발자와 CI가 동일 입력을 재현할 수 있게 한다. 맵 서비스 응답을 로컬에 고정하고, 캔버스를 포함한 화면을 비교한다. 시각적 판단과 보조 디자인 검사 절차는 기존 디자인 검토에 둔다.

[실행·승인 절차](../design/storybook.md) · [검증 계약](../../specs/016-storybook-visual/contracts/visual.md)
