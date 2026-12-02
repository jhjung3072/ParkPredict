# ParkPredict 작업 지침

ParkPredict는 공공데이터를 활용해 주차장 탐색, 예상 요금, 현재 현황과 운영 정보, 맞춤 추천을 제공하는 지도 서비스입니다. 전국 기본정보는 수동 Import, 서울 현황은 온디맨드 조회로 설계합니다. AI 개발 도구는 저장소 작업에 사용합니다. [아키텍처](docs/architecture/overview.md)

- `apps/web`은 Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4를 사용합니다. 웹 의존성은 Node.js 24와 pnpm 10 Workspace로 관리합니다.
- 웹 기능은 관제형 디자인 시스템, 실제 데이터, 반응형 접근성과 브라우저 검증을 수용 기준으로 둡니다. [웹 디자인 지침](docs/design/visual-direction.md)
- `apps/api`는 Java 25, Spring Boot 4, Spring MVC, Actuator, Bean Validation, JUnit을 사용합니다. 실행과 빌드에는 Gradle Wrapper를 사용합니다.
- 로컬 API는 Docker Compose의 PostgreSQL·PostGIS와 Redis에 연결합니다. API 통합 테스트는 Docker Engine에서 Testcontainers를 사용합니다. [로컬 인프라](docs/engineering/local-infrastructure.md)
- Apache Kafka 기반 탐색 이벤트 분석은 구현과 통합 검증이 필요한 필수 후속 기능입니다. 사용자의 검색·요금·현황 요청과 수동 Import는 브로커 상태와 독립적으로 동작해야 합니다. [개발 로드맵](docs/engineering/roadmap.md)

## 시작과 탐색

- 작업 목표, 수용 기준, 현재 브랜치와 `git status --short`를 확인합니다. 사용자의 기존 변경을 보존하고 요청 범위 안에서 계획과 구현을 진행합니다.
- 변경할 영역이 웹이면 [웹 지침](apps/web/AGENTS.md), API면 [API 지침](apps/api/AGENTS.md)을 읽습니다. 루트에서 시작한 세션도 변경 대상 경로의 지침을 확인합니다. 상세 자료는 [문서 색인](docs/README.md)에서 작업에 필요한 것만 고릅니다.
- 검색으로 관련 파일과 줄을 좁힙니다. 적용할 Skill만 사용하고 단순 작업은 단일 에이전트로 진행합니다. 요구사항과 의사결정은 저장소에 기록합니다.

## 구현과 검증

- 기능 개발 및 계약 변경은 [프로젝트 헌법](.specify/memory/constitution.md)과 [개발 워크플로](docs/engineering/workflow.md)에 따라 명세, 계획, 작업 목록을 확정한 뒤 구현합니다. 오타, 문서 및 소규모 수정은 변경 범위와 관련 검증을 기록합니다.
- 기존 패턴을 우선 사용합니다. 동작이나 계약 변경 시 해당 문서를 갱신합니다. 관련 없는 리팩터링은 범위에서 제외합니다.
- [Quality Gate](docs/engineering/quality-gates.md)에서 영향 범위에 맞는 검사를 선택합니다. 실패한 명령과 관련 로그를 확인해 최소 범위를 수정하고 재검증합니다. 동일 문제의 수정과 재검증은 최대 3회 진행한 뒤 남은 원인과 영향을 보고합니다.
- 웹 UI와 디자인 토큰 변경은 Storybook 영향도 확인과 디자인 검증을 포함합니다. 시각 기준선은 자동화에서 갱신할 수 없으며 개발자 승인 후 등록합니다. [Storybook 검증](docs/design/storybook.md)
- 비밀 값과 개인정보는 저장소, 문서, 로그, 외부 도구 입력에서 제외합니다. 환경변수 예시는 임의 값만 사용합니다.
- 주요 기능의 실제 기술 문제, 의사결정, 측정 결과와 면접 기록은 Git 제외 경로인 `.portfolio-local/`에만 보관합니다. 관찰한 문제와 테스트로 유도한 실패를 구분하고 측정값은 실제 결과만 사용합니다. 서비스 아키텍처와 기술 결정은 기존 공개 문서나 ADR에 기록합니다.

## 승인과 완료

- 커밋, 푸시, 강제 푸시, Git 이력 변경, 기존 브랜치 삭제, 브랜치 생성과 전환, 운영 배포, 유료 가입, 외부 민감 정보 전송, 시스템 전역 보안 설정 변경은 사전 승인을 받습니다. Spec Kit Git 확장과 Git 훅에도 같은 절차를 적용합니다.
- 수용 기준, 검증 결과, `git diff`, `git status`를 확인합니다. 변경 내용, 실행한 검증과 결과, 실패 또는 미실행 항목, 남은 승인 사항을 한국어로 보고합니다.
- 문서, 계획, 결과 보고와 필요한 주석은 한국어로 작성합니다. 변수, 함수, 클래스, 패키지, 설정 키, API 경로는 영어를 사용합니다. 승인된 커밋은 영문 Conventional Commits 타입과 한국어 설명을 사용합니다. 예를 들어 `chore: AI Harness 개발 환경 구축`, `feat: 지도 기반 주차장 검색 기능 구현`, `fix: 주차 요금 계산 오류 수정`입니다.
