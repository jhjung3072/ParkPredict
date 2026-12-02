# ParkPredict 디자인 품질 검토

[시각 방향](visual-direction.md), [디자인 시스템](design-system.md), [인터랙션](interaction-guidelines.md)이 설계 기준이다. [PRODUCT.md](../../PRODUCT.md)는 사용자와 제품 제약, [DESIGN.md](../../DESIGN.md)는 기존 시각 시스템과 CSS 토큰의 Impeccable용 요약이다. 이 문서들의 토큰과 규칙은 기존 기준 및 실제 컴포넌트에 맞춰 동기화한다.

## 프로젝트 설치

| 도구 | 프로젝트 위치 | 고정 버전 | 라이선스 |
| --- | --- | --- | --- |
| Hallmark | `.agents/skills/hallmark/` | 2.0.0, `04977e15f3dfd6ee4b74c887dac3eb52665d6c92` | MIT |
| Impeccable | `.agents/skills/impeccable/` | Skill 및 npm 4.12.1, 엔진 0.1.33 | Apache-2.0 |

PowerShell에서 공식 저장소의 고정본과 npm 버전을 사용한다. 설치 명령은 저장소 루트에서 실행한다. Impeccable의 `--no-hooks`는 스킬만 설치하고, Hallmark는 Codex에서 수동 검사로 실행한다. Git 제외된 로컬 설치 사본과 공식 저작권·라이선스 파일을 함께 보관한다. Impeccable npm 배포본에는 `LICENSE`가 포함된다. [Hallmark](https://github.com/Nutlope/hallmark) · [Impeccable](https://github.com/pbakaus/impeccable)

```powershell
$hallmarkSource = Join-Path $env:TEMP ("parkpredict-hallmark-" + [guid]::NewGuid())
git clone --no-checkout https://github.com/Nutlope/hallmark.git $hallmarkSource
git -C $hallmarkSource checkout --detach 04977e15f3dfd6ee4b74c887dac3eb52665d6c92
npx --yes skills@1.9.1 add $hallmarkSource --agent codex --skill hallmark --copy --yes
npx --yes impeccable@4.12.1 install --providers=codex --scope=project --no-hooks --yes
```

Impeccable Windows 런처는 버전이 맞는 엔진을 사용하고 공식 릴리스 바이너리의 SHA-256을 검증한다. 개발자별 캐시를 지정할 때는 `IMPECCABLE_HOME`을 프로젝트 안의 Git 제외 위치로 설정한다. `IMPECCABLE_BIN`으로 직접 실행 파일을 지정할 때는 배포 파일의 SHA-256을 설치된 `scripts/engine-checksums.txt`와 먼저 대조한다. Hallmark 렌더링에는 별도 위치에 설치한 `puppeteer-core@25.19.0`과 이미 설치된 Chromium을 사용한다. 도구는 앱 의존성 및 브라우저 번들 밖에서 실행한다.

## 수동 검토와 선택형 Hook

Codex에서 `$impeccable init`은 제품 문맥을, `$impeccable document`는 구현 토큰과 디자인 문맥을 정리한다. `$impeccable critique`는 3분할 탐색·모바일 시트·분석의 시각적 사용성을, `$impeccable audit`은 접근성·반응형·테마·성능을 확인한다. `$hallmark audit`는 시각 패턴과 일관성을 앱 범위에서 보조 검토한다. 지도 작업공간은 랜딩 페이지 Hero·문구 분량·가로 제한 기준의 비적용 이유를 기록한다. [Impeccable 문맥](https://impeccable.style/docs/context/) · [Hallmark 렌더 지침](https://github.com/Nutlope/hallmark/tree/04977e15f3dfd6ee4b74c887dac3eb52665d6c92/skills/hallmark)

공유 `.impeccable/config.json`은 Hook을 기본 비활성으로 둔다. 필요한 개발자는 공급자 설정에 기록되는 PostToolUse와 Stop 명령을 확인한 뒤 프로젝트의 공식 `$impeccable hooks on` 절차를 직접 실행한다. 개인 활성화는 `.impeccable/config.local.json`의 `hook.enabled`에 두고, 공유 설정의 `hook.enabled`는 `false`로 복구한다. Codex가 표시하는 Hook의 신뢰 검토에서 명령을 확인한 뒤 승인한다. 이 단계의 기본 흐름은 수동 검사이며 Live Mode, 이미지 서비스와 계정 연동은 사용 범위 밖이다. [공식 Hook 문서](https://impeccable.style/docs/hooks/)

## 결정론적 검사와 브라우저 검증

```powershell
$detector = ".\.agents\skills\impeccable\scripts\impeccable.cmd"
& $detector detect --list-rules
& $detector detect --json apps/web/src
& $detector detect --json --viewport 390x844 http://127.0.0.1:3000/
& $detector detect --json --viewport 1440x900 http://127.0.0.1:3000/analytics
node .agents/skills/hallmark/scripts/sloplint.mjs apps/web/src --genre modern-minimal --scope app --render --url http://127.0.0.1:3000/ --url http://127.0.0.1:3000/analytics
```

Impeccable 종료 코드 0은 주요 발견 없음, 1은 대상 스캔 실패, 2는 주요 발견이 있는 완료다. Hallmark 일반 검사는 1로 FAIL·REFLEX를 보고하며 입력 오류는 2다. Hallmark `--before`는 기준 기록용이며 검사를 통과했는지는 결과 본문과 렌더 실행 여부로 판단한다. 두 도구의 TSX·CSS 정적 검사와 렌더 결과를 별도로 확인하고, 실제 HTML 의미·대비·반응형은 Chromium과 axe로 재현한다. [Detector](https://impeccable.style/docs/detector/)

원본 출력은 Git 제외 위치에 저장한다. 기존·신규 발견은 파일·규칙·렌더 조건을 대조한다. 가상화·모바일 탭에 숨은 비활성 화면과 화면 밖 skip link의 지적은 키보드로 재현한다. 지도 엔진의 내부 CSS와 색상도 프로젝트 상태 의미와 대조한다. 규칙 예외가 필요하면 대상·근거·영향과 확인한 검사를 기록한다. 평가형 검사와 외부 도구는 수동으로 실행하며 기존 Quality Gate가 오류·접근성과 기능 계약을 확인한다.

## Storybook에서 재현할 변경

| 대상 | 현재 구현과 대표 상태 |
| --- | --- |
| Button, Badge, Tooltip | `shared/ui/`의 공통 컴포넌트, 기본·포커스·비활성·눌림·상태 텍스트 |
| Input, Filter | `features/parking-search/search-form.tsx`, `features/destination-search/place-search.tsx`, 값·빈 값·검증·키보드 선택 |
| Sheet, 비교 | 탐색 `workspace.tsx`의 시트와 `parking-detail.tsx`, `recommendation-panel.tsx`, 모바일·키보드 닫기·포커스 복귀·표 스크롤 |
| 목록, 시설 상태 | `parking-list.tsx`, `parking-availability.tsx`, 가상화·선택·미지원·최신·오래됨·부분 장애 |
| 요금, 추천 프리셋 | `fee-detail.tsx`, `fee-chart.tsx`, `fee-planner.tsx`, `recommendation-panel.tsx`, 무료·추정·미확인·우선순위 |
| 지도 도구와 반응형 | `map-shell.tsx`, 분석 `map.tsx`, 데스크톱·모바일·고정 타일·오류 복구 |
| 차트, 통계, 출처 | 분석 `charts.tsx`와 `workspace.tsx`, 건수 범례·DEMO·축·표·순위 |
| 로딩, 빈 결과, 오류 | `shared/ui/recovery.tsx`, 탐색·분석 `workspace.tsx`, 재시도와 나머지 화면 유지 |

`pnpm test:storybook`은 합성 데이터에서 UI 동작과 axe 위반을 검사한다. Playwright는 동일한 브라우저 환경에서 개발자가 승인한 이미지를 비교한다. Hallmark와 Impeccable의 시각 판단은 디자인 검토 과정에서 선택적으로 사용한다. [카탈로그와 기준선 승인](storybook.md)

STEP 16-0에서 분석의 출처 대비와 통계 마크업, 모바일 지도·순위 조작, 비교 표 키보드 스크롤을 개선했다. 당시 Hallmark FAIL 36건과 Impeccable 정적 1건·탐색 렌더 8건이 남았다. 앱 범위와 실제 조작에 미치는 영향을 대조하고, 출시형 화면 규칙과 지도 작업공간의 문맥 차이는 검토 판단에 반영한다. 결정론적 Storybook·axe와 승인 스냅샷은 CI에서 실행한다. [최종 원격 결과](../engineering/ci.md)
