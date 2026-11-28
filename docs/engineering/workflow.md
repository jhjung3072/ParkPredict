# 개발 워크플로

## 일반 기능 개발

요구사항 → 명세 → 계획 → 작업 분해 → 구현 → 검증 → 코드 리뷰 → 사용자 승인 순으로 진행합니다.

| 단계 | 산출물과 실행 방법 |
| --- | --- |
| 요구사항 | 사용자 가치와 영향 범위를 정하고 [헌법](../../.specify/memory/constitution.md) 및 관련 코드와 ADR을 확인합니다. |
| 명세 | `$speckit-specify`로 사용자 흐름과 수용 기준을 `specs/<번호>-<이름>/spec.md`에 작성합니다. 모호한 요구사항이 있다면 `$speckit-clarify`로 정리합니다. |
| 계획 | `$speckit-plan`으로 기술 선택, 영향 범위, 계약, 헌법 준수 및 시험 방법을 `plan.md`에 정리합니다. 요구사항 점검 목록이 필요하면 `$speckit-checklist`를 사용합니다. |
| 작업 분해 | `$speckit-tasks`로 `tasks.md`를 작성합니다. 복잡한 변경에서 `$speckit-analyze`로 명세·계획·작업 목록의 누락과 불일치를 확인합니다. |
| 구현 | `$speckit-implement`와 변경 영역의 `$frontend-development` 또는 `$backend-development`를 사용합니다. 요구사항 대비 미완료 작업을 정리할 필요가 있으면 `$speckit-converge`를 사용합니다. |
| 검증 | `$code-verification`과 [Quality Gate](quality-gates.md)에 따라 관련 검사를 먼저 실행하고 기능 완료 시 `pnpm verify`를 실행합니다. |
| 코드 리뷰 | `$code-review`로 연결된 요구사항과 `git diff`를 비교합니다. 발견 사항을 근거와 함께 보고합니다. |
| 사용자 승인 | 수용 기준, 검증 상태, 발견 사항과 남은 문제를 공유합니다. 승인받은 Git 작업만 진행합니다. |

## 소규모 수정

변경 범위 확인 → 수정 → 관련 검증 → 결과 보고. 문서나 오타 변경은 영향받는 링크와 `pnpm verify:architecture`를 확인합니다. 작은 버그는 관련 앱 지침과 검사를 선택하고, 여러 영역에 영향이 있으면 `pnpm verify:fast`로 확인합니다. 변경 범위와 실제 검증 결과를 보고합니다.

## 구현 경험과 측정

주요 기능에서는 문제가 실제로 발생한 조건, 원인, 검토한 대안, 선택 근거와 검증 결과를 기록합니다. 장애를 재현한 테스트는 관측된 장애와 구분합니다. 측정을 실행했다면 환경·데이터 규모·반복 횟수·원본 결과와 한계를 함께 보관합니다.

개인 문제 해결·성능·포트폴리오·면접 기록은 Git에서 제외되는 `.portfolio-local/`에만 저장합니다. 재현 가능한 테스트·측정 코드는 저장소에서 관리할 수 있습니다. 공개 아키텍처와 기술 의사결정은 기존 문서 또는 ADR에 남깁니다. 완료 전에 개인 기록이 Git 인덱스에 없는지 확인합니다.

## Spec Kit 사용법

저장소의 Spec Kit는 **v1.4.5**이며, Codex Skills 모드와 PowerShell 스크립트로 초기화했습니다. 클론에는 필요한 템플릿과 Skills가 포함됩니다. 버전 확인과 공식 환경 검사가 필요할 때 저장소 루트에서 실행합니다.

```powershell
uvx --from 'git+https://github.com/github/spec-kit.git@v1.4.5' specify version
uvx --from 'git+https://github.com/github/spec-kit.git@v1.4.5' specify check
uvx --from 'git+https://github.com/github/spec-kit.git@v1.4.5' specify integration list
```

초기화에 사용한 옵션은 `specify init --here --non-interactive --integration codex --integration-options='--skills' --script ps`입니다. 다시 초기화해야 할 경우 먼저 별도의 임시 디렉터리에서 생성물을 비교합니다. `--force`는 기존 경로를 덮어쓸 수 있습니다. Linux 또는 macOS에서 PowerShell 스크립트를 실행하려면 `pwsh`를 사용합니다. 앱과 CI의 검증 자체는 PowerShell 없이 Node.js로 실행합니다.

`$speckit-constitution`은 헌법을 처음 작성하거나 승인된 내용을 변경할 때 사용합니다. `$speckit-*` 및 프로젝트 Skill 이름은 Codex 대화 입력창에서 `$`로 호출합니다. 터미널의 `specify` 명령은 설치와 상태 확인에 사용합니다.

기능 명세는 순번을 붙인 `specs/` 하위 디렉터리에 보관합니다. Spec Kit는 로컬의 `.specify/feature.json`에서 현재 기능을 찾고 `SPECIFY_FEATURE_DIRECTORY`로 해당 경로를 지정할 수 있습니다. Git 확장은 선택 설치 항목이며 현재 활성화되어 있지 않습니다. 기능 경로로 작업을 이어가고, 브랜치 작업이 필요할 때는 사용자에게 승인을 받습니다. [Spec Kit CLI](https://github.github.com/spec-kit/overview/core.html) · [기능 흐름](https://github.github.com/spec-kit/quickstart) · [Codex 호출 문법](https://github.github.com/spec-kit/integrations/cli.html)
