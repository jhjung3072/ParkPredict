# 첫 Import 기술 선택

## 1. 실행 방식

**결정** 기존 API와 Gradle Wrapper를 공유합니다. Node의 기존 루트 환경 로더와 Windows 실행 경로를 재사용해 명시적인 Import 실행 옵션과 `import` 전용 비웹 모드를 함께 적용합니다. 일회성 Runner가 종료 상태를 반환하고 Spring 컨텍스트를 닫습니다.

**이유** 별도 서비스 배포 없이 기존 데이터소스와 Flyway를 재사용합니다. Import는 DB에만 의존하며 기존 웹 실행의 Redis 설정 검사에서 분리합니다. 일반 API의 시작 경로는 Import를 등록하거나 호출하지 않습니다.

**대안** 별도 Gradle 모듈·애플리케이션은 중복 설정을 만들고, 웹 Runner 자동 실행이나 관리 HTTP 엔드포인트는 호출 경계를 확대합니다. Gradle이 비정상 종료 코드를 변환할 수 있으므로 CLI는 0과 비-0을 보장하고 상세 분류는 요약으로 확인합니다. [Spring Boot 실행과 종료](https://docs.spring.io/spring-boot/reference/features/spring-application.html) · [Gradle Boot 실행](https://docs.spring.io/spring-boot/gradle-plugin/running.html)

## 2. 원천과 승인 검증

**결정** 15012896 GET API를 원천으로 사용합니다. 승인 키 요청으로 최상위 `header`와 `body.items.item`, 1,000행 페이지와 최종 부분 페이지, 숫자 형식 문자열과 빈 필드를 확인했습니다. 최초 게시에서 보류한 원천 CRS는 후속 단계의 공식 표준 조사로 WGS84를 확인했습니다. [좌표 근거](../../docs/research/parking-data-sources.md#원천-좌표계-확인)

**이유** 페이지 번호·총건수·행 수·페이지 지문과 마지막의 첫 페이지 재확인으로 누락과 부분 성공을 감지합니다. 제공처의 고정 스냅샷과 정렬 보장은 미확인입니다.

**대안** 공식 CSV는 제한된 표본과 초기 검토에 유용하지만 그리드 다운로드에는 5만 건 상한이 있습니다. 다운로드 출처·라이선스, 기준일, 범위, 인코딩·헤더 및 예상 건수를 검증한 뒤에만 명시적 파일 대안으로 검토합니다. API가 미승인인 동안 파일을 자동 대체 원천으로 쓰지 않습니다. [공식 포털](https://www.data.go.kr/data/15012896/standard.do) · [API 필드·확인 결과](../../docs/research/parking-data-sources.md)

## 3. 완전 반영 및 동시성

**결정** 고정 원천별 PostgreSQL 세션 advisory lock을 비차단으로 획득하고 전용 물리 연결의 임시 테이블에 페이지를 JDBC 배치로 적재합니다. 모든 페이지 검증이 성공하면 최신 행을 SQL로 한 번에 upsert하고 완료 상태를 같은 트랜잭션에서 기록합니다. Hibernate Spatial은 읽기 모델에 사용합니다.

**이유** 네트워크 대기는 트랜잭션 밖이며 전체를 메모리에 묶지 않습니다. 잠금은 API 프로세스와 별도로 두 번째 명령의 중복 실행을 차단합니다. 최종 커밋이 연결 오류로 불명확하면 새 연결에서 같은 실행 ID로 성공 이력을 확인하고 미확인이면 단정하지 않습니다.

**대안** 페이지마다 공개 반영하면 사용자에게 중간 실패 자료가 표시됩니다. JVM 락은 별도 CLI 프로세스를 막지 못합니다. 공개 테이블의 행을 한번 삭제하고 다시 넣는 방식은 실패 시 기존 자료와 안정 ID를 잃습니다. [PostgreSQL advisory lock](https://www.postgresql.org/docs/18/functions-admin.html#FUNCTIONS-ADVISORY-LOCKS) · [임시 테이블](https://www.postgresql.org/docs/18/sql-createtable.html) · [Upsert](https://www.postgresql.org/docs/18/sql-insert.html)

## 4. 실제 키 없는 검증

**결정** 승인 응답 구조를 따르는 가상 행 fixture로 완전성·정규화·장애를 검증합니다. HTTP 대역과 실제 PostGIS Testcontainers를 사용해 호출 제한, 공간 매핑과 트랜잭션을 확인합니다.

**이유** CI에서 실제 키 요청이나 승인 트래픽을 소비하지 않고 실패를 반복 재현할 수 있습니다. 실제 키 검증은 [퀵스타트](quickstart.md)의 수동 Smoke로 분리합니다.

**대안** CI의 실제 API 호출은 원천 변경·인증·한도 때문에 결과가 불안정하고 사용자 키 관리가 필요합니다. PostGIS 없이 공간 타입과 잠금·갱신을 대체 테스트하는 방식은 관련 동작을 증명하지 못합니다.
