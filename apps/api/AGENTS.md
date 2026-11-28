# API 개발 지침

현재 애플리케이션은 `src/main/java/com/parkpredict/api`의 Spring Boot 진입점과 Actuator 상태 조회를 제공합니다. 도메인 추가 시 [모듈러 모놀리스 ADR](../../docs/adr/0002-modular-monolith.md)을 참고합니다.

- 관련 도메인이 비즈니스 규칙과 데이터를 소유합니다. 다른 도메인의 내부 저장소에 직접 접근하는 대신 공개된 유스케이스 경계를 사용합니다. 실제 의존 관계에 맞춰 모듈을 도입합니다.
- Controller는 HTTP 입력과 상태 코드, Service는 유스케이스 순서와 비즈니스 규칙, Repository는 데이터 접근을 담당합니다. 요청·응답 DTO는 API 계약으로 관리하고 향후 영속성 Entity와 분리합니다.
- 요청 DTO에는 Bean Validation을 적용하고 유스케이스는 도메인 불변 조건을 확인합니다. API 오류는 합의한 응답 형식과 상태 코드로 변환합니다. 예외 내부 정보와 사용자 입력 원문을 응답이나 로그에 노출하지 않습니다.
- 영속성을 도입하면 유스케이스의 일관성 범위를 기준으로 트랜잭션을 설정합니다. 외부 네트워크 대기는 가능한 한 트랜잭션 밖에서 처리합니다. 목록은 조회 범위와 정렬을 정하고, 쿼리 수와 실행 계획을 근거로 N+1, 인덱스 및 페이지네이션을 검토합니다.
- 외부 API에는 연결·응답 타임아웃과 실패 처리를 명시합니다. 안전하게 다시 시도할 수 있는 요청의 재시도 횟수와 간격을 제한합니다. 반복 수집에는 원천 식별자와 기준 시각 등 안정적인 중복 방지 키를 정하고 동시 실행과 부분 실패를 고려해 멱등성을 검증합니다.
- API Key, 인증 정보 및 개인정보는 관리되는 설정을 통해 주입하고 응답, 로그와 커밋에 남기지 않습니다. 새 엔드포인트의 공개 범위와 반환 필드를 검토합니다.
- 전국 기본정보는 명시적인 개발자 Import에서 갱신하고, 서울 주차 현황은 사용자 요청에만 원천 조회합니다. 웹 기동 시 Import 및 자동 현황 수집을 추가하지 않습니다. [데이터 처리 설계](../../docs/architecture/data-ingestion.md)
- 스키마 변경은 `src/main/resources/db/migration`의 신규 Flyway SQL로 추가합니다. 공간 좌표와 시각 처리 기준은 [아키텍처 개요](../../docs/architecture/overview.md)를 따릅니다.
- 로컬 API는 `pnpm infra:up` 이후 `pnpm dev:api`로 실행합니다. API 통합 테스트는 실행 중인 Docker Engine에서 독립 컨테이너를 시작합니다. [로컬 인프라](../../docs/engineering/local-infrastructure.md)
- 순수 규칙에는 단위 테스트를, HTTP 계약과 Spring 설정 및 주요 실행 흐름에는 필요한 범위의 통합 테스트를 사용합니다. 저장소 루트에서 `pnpm test:api`로 테스트하고 기능 완료 또는 빌드 변경 시 `pnpm verify:api`를 실행합니다. [검증 기준](../../docs/engineering/quality-gates.md)
