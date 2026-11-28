# 첫 Import 기술 선택

## 1. 실행 방식

**결정** 기존 API와 Gradle Wrapper를 공유합니다. Node의 기존 루트 환경 로더와 Windows 실행 경로를 재사용해 명시적인 Import 실행 옵션과 `import` 전용 비웹 모드를 함께 적용합니다. 일회성 Runner가 종료 상태를 반환하고 Spring 컨텍스트를 닫습니다.

**이유** 별도 서비스 배포 없이 기존 데이터소스와 Flyway를 재사용합니다. Import는 DB에만 의존하며 기존 웹 실행의 Redis 설정 검사에서 분리합니다. 일반 API의 시작 경로는 Import를 등록하거나 호출하지 않습니다.

**대안** 별도 Gradle 모듈·애플리케이션은 중복 설정을 만들고, 웹 Runner 자동 실행이나 관리 HTTP 엔드포인트는 호출 경계를 확대합니다. Gradle이 비정상 종료 코드를 변환할 수 있으므로 CLI는 0과 비-0을 보장하고 상세 분류는 요약으로 확인합니다. [Spring Boot 실행과 종료](https://docs.spring.io/spring-boot/reference/features/spring-application.html) · [Gradle Boot 실행](https://docs.spring.io/spring-boot/gradle-plugin/running.html)

## 2. 원천과 승인 검증

**결정** 15012896 GET API를 첫 구현의 원천으로 선택합니다. 페이지 크기 100은 확인 요청의 시작값으로만 사용합니다. 성공 구조·유효 페이지 크기·총건수·자료형·키 인코딩 및 페이지 완전성 근거를 확인하기 전에는 전량 반영을 시작하지 않습니다. 좌표계가 확인되지 않은 행은 주소 기본정보만 반영하며 공간 검색에서 제외합니다. Windows 루트 `.env`의 `PUBLIC_DATA_SERVICE_KEY`가 비어 있어 이번 단계에서 인증 호출은 차단됐습니다. STEP 4의 공식 명세, 포털 미리보기 및 키 오류 결과를 사용했습니다.

**이유** 제공 범위를 함께 확인할 수 있어 누락이나 부분 성공을 판정하기 적합합니다. 페이지 읽기 순서가 자료 변경 중에도 안정적인지는 추가 확인 사항입니다. 일치하는 총건수만으로 원자적 원천 스냅샷을 보장할 수 없습니다.

**대안** 공식 CSV는 제한된 표본과 초기 검토에 유용하지만 그리드 다운로드에는 5만 건 상한이 있습니다. 다운로드 출처·라이선스, 기준일, 범위, 인코딩·헤더 및 예상 건수를 검증한 뒤에만 명시적 파일 대안으로 검토합니다. API가 미승인인 동안 파일을 자동 대체 원천으로 쓰지 않습니다. [공식 포털](https://www.data.go.kr/data/15012896/standard.do) · [API 필드·확인 결과](../../docs/research/parking-data-sources.md)

## 3. 완전 반영 및 동시성

**결정** 고정 원천별 PostgreSQL 세션 advisory lock을 비차단으로 획득하고 전용 물리 연결의 임시 테이블에서 페이지를 처리합니다. 모든 페이지 검증이 성공하면 최신 행의 upsert와 완료 상태를 동일 트랜잭션에서 게시합니다.

**이유** 네트워크 대기는 트랜잭션 밖이며 전체를 메모리에 묶지 않습니다. 잠금은 API 프로세스와 별도로 두 번째 명령의 중복 실행을 차단합니다. 최종 커밋이 연결 오류로 불명확하면 새 연결에서 같은 실행 ID로 성공 이력을 확인하고 미확인이면 단정하지 않습니다.

**대안** 페이지마다 공개 반영하면 사용자에게 중간 실패 자료가 표시됩니다. JVM 락은 별도 CLI 프로세스를 막지 못합니다. 공개 테이블의 행을 한번 삭제하고 다시 넣는 방식은 실패 시 기존 자료와 안정 ID를 잃습니다. [PostgreSQL advisory lock](https://www.postgresql.org/docs/18/functions-admin.html#FUNCTIONS-ADVISORY-LOCKS) · [임시 테이블](https://www.postgresql.org/docs/18/sql-createtable.html) · [Upsert](https://www.postgresql.org/docs/18/sql-insert.html)

## 4. 실제 키 없는 검증

**결정** 외부 계약의 성공 형태가 확인되면 비밀 값 없는 작은 fixture를 만들고, 그 전에는 공식 필드 구조에 맞는 명시적 가상 자료로 완전성·정규화·장애를 검증합니다. HTTP 대역과 실제 PostGIS Testcontainers를 분리해 호출량 제한과 트랜잭션을 확인합니다.

**이유** CI에서 실제 키 요청이나 승인 트래픽을 소비하지 않고 실패를 반복 재현할 수 있습니다. 실제 키 검증은 [퀵스타트](quickstart.md)의 수동 Smoke로 분리합니다.

**대안** CI의 실제 API 호출은 원천 변경·인증·한도 때문에 결과가 불안정하고 사용자 키 관리가 필요합니다. PostGIS 없이 공간 타입과 잠금·갱신을 대체 테스트하는 방식은 관련 동작을 증명하지 못합니다.
