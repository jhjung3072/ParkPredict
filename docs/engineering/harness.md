# AI Harness Engineering

AI Harness는 Codex가 코드, 요구사항, 기술 결정과 실제 검증 출력을 근거로 개발을 이어갈 수 있도록 저장소에 작업 환경을 제공합니다. 기능별 명세는 `specs/`, 공통 원칙은 개발 헌법, 기술 결정은 `docs/adr/`, 검사와 구현 기준은 연결된 문서와 실행 스크립트에 둡니다. [문서 색인](../README.md)

## 검증과 승인 흐름

```mermaid
flowchart LR
    A["개발자 요구와 수용 기준"] --> S["Spec Kit · 명세·계획·작업"]
    S --> C["Codex 구현 · AGENTS · 작업별 Skills"]
    C -->|UI 변경| D["Hallmark·Impeccable 디자인 검토"]
    C -->|공통| V["결정론적 테스트 · 브라우저·통합"]
    D --> V
    V -->|실패| C
    V -->|통과| Q["로컬 Quality Gate · 코드 리뷰"]
    Q --> R["개발자 검토 · 변경과 기준선 승인"]
    R --> G["GitHub Actions · 기본·디자인 Quality Gate"]
```

요구사항을 테스트 조건과 연결하고 실패 출력에서 필요한 범위만 다시 읽습니다. Skill과 MCP를 호출할 때 필요한 문맥만 사용해 불필요한 입력을 줄입니다. 작업 결과와 외부 Git 변경은 개발자가 검토합니다. AI 디자인 비평은 판단 보조로 활용하며 테스트가 검증한 결과를 별도로 기록합니다.

## 작업 컨텍스트와 Skills

- Codex는 세션 시작 시 전역 지침을 확인한 뒤 프로젝트 루트부터 작업 디렉터리까지 내려가며 각 디렉터리의 지침을 적용합니다. 같은 디렉터리에서는 `AGENTS.override.md`가 `AGENTS.md`보다 우선하고, 결합된 지침에서는 작업 디렉터리에 가까운 파일이 우선합니다. 루트 세션에서 앱 파일을 수정할 때는 해당 앱 지침을 직접 읽습니다. [Codex 지침 탐색](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
- Codex는 `.agents/skills/`에서 이름과 설명을 찾아 작업에 맞는 Skill을 선택합니다. 해당 Skill을 직접 선택하려면 새 Codex 대화에 `$frontend-development`처럼 입력합니다. 본문과 참조 파일은 필요할 때 읽습니다. [Codex Skills](https://developers.openai.com/codex/skills)
- [Spec Kit 연동](workflow.md)은 복잡한 작업의 명세, 계획과 작업 분해를 제공하고, 프로젝트 Skills는 영역별 구현, 결정론적 검증과 변경 코드 리뷰를 지원합니다.

## 디자인 품질

공통 UI, 탐색·분석 흐름과 디자인 토큰 변경은 Storybook에서 재현한다. `pnpm test:storybook`은 브라우저 동작과 axe를 검사하고 `pnpm test:visual`은 승인한 이미지를 비교한다. 디자인 변경의 단일 실행 명령은 `pnpm verify:design`이다. 개발자 승인 대기 상태는 결과에 남기고 AI가 기준을 자동으로 갱신하지 않는다. [Storybook과 기준선 절차](../design/storybook.md)

`$design-quality-review`는 UI 작업에서 기존 `$frontend-development`를 보완합니다. Impeccable은 제품 문맥과 실제 화면의 시각 Critique 및 기술 Audit에 사용하고, Hallmark는 앱 범위에서 시각 패턴을 보조 점검합니다. 검토한 문제는 기존 디자인 기준, 실제 Chromium과 axe에서 재현한 뒤 필요한 범위에서 수정합니다. 비UI 작업에서는 일반 개발·검증 흐름을 따릅니다. [공식 버전, 설치, 검사와 후속 적용 대상](../design/review-workflow.md)

## 피드백과 승인

작업 범위 확인 → 필요한 문맥 검색 → 계획 → 구현 → 관련 검증 → 실패 분석 → 최소 수정 → 재검증 → 최종 검증 → 결과 보고 순으로 진행합니다. 실패한 단계의 오류와 필요한 줄만 읽고, 같은 문제의 수정 및 재검증은 최대 3회 진행합니다. [Quality Gate](quality-gates.md)

반복 검사는 로컬과 CI의 동일한 스크립트에 맡깁니다. 작업별로 검색 범위와 Skill을 좁히고, 작은 작업에는 단일 에이전트를 사용합니다. Git 변경, 운영 배포, 유료 서비스 가입, 민감한 정보의 외부 전송 및 전역 보안 설정은 [루트 작업 지침](../../AGENTS.md)의 사용자 승인 절차를 따릅니다.

## MCP

| 후보 | 용도와 적용 상태 |
| --- | --- |
| OpenAI Docs MCP | `.codex/config.toml`에 등록한 공개 문서 서버. 인증 없이 Codex, AGENTS.md, Skills, MCP 관련 공식 자료를 조회할 수 있도록 문서 검색, 목록과 본문 조회 도구를 허용합니다. [공식 설정](https://developers.openai.com/learn/docs-mcp) |
| Context7 MCP | Next.js, React, Spring Boot 문서 조회가 필요해질 때 검토합니다. 공식 무료 계정은 공개 라이브러리와 월 1,000회 API 호출을 제공하며, MCP는 API Key 없이 OAuth로 이용할 수 있습니다. [카탈로그](https://context7.com/) · [이용 조건](https://context7.com/plans) · [MCP 시작 안내](https://context7.com/docs/overview) |
| Playwright MCP | UI 동작, 콘솔 오류와 화면을 브라우저에서 확인할 필요가 생기면 검토합니다. Microsoft의 로컬 서버는 Node.js와 브라우저를 사용하며 별도의 유료 API 키 없이 실행됩니다. [공식 저장소](https://github.com/microsoft/playwright-mcp) |

Codex는 신뢰한 프로젝트의 `.codex/config.toml`을 읽습니다. 새 환경에서 저장소 내용과 MCP 주소를 검토한 뒤 Codex가 표시하는 프로젝트 신뢰 절차를 완료합니다. 저장소 루트에서 `codex mcp get openaiDeveloperDocs`로 로드된 설정을 확인합니다. CLI의 `/mcp`에서 서버 상태를 살피고 공식 문서 조회를 요청해 실제 도구 응답을 확인합니다. 설정 조회와 도구 응답은 각각 기록합니다. [Codex MCP](https://developers.openai.com/codex/mcp)
