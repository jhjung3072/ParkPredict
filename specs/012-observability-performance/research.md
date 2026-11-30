# 관측 설계 조사

- Actuator와 Spring MVC의 표준 HTTP 타이머, JVM, Hikari를 재사용한다. 표준 URI 태그를 허용 경로와 공통 미지정 태그로 제한한다. [Spring Boot Metrics](https://docs.spring.io/spring-boot/reference/actuator/metrics.html)
- Spring Kafka의 타이머 및 클라이언트 지표와 STEP 13의 분석 성공·실패·중복·재시도를 활용한다. 커밋 기준 적체를 비교하려면 Consumer fetch 위치와 별도로 그룹 커밋 및 로그 끝을 읽어야 한다. [Apache Kafka Admin](https://kafka.apache.org/44/javadoc/org/apache/kafka/clients/admin/Admin.html)
- PostgreSQL은 Hikari 상태·읽기 SQL 타이머·현재 DB의 통계로 시작한다. Redis는 서비스의 실제 캐시 결과와 기존 클라이언트 연결로 메모리·연결을 확인한다. 조사·범위에서 별도 Exporter나 상시 집계는 요구되지 않는다.
- 요약 API의 동일 범위 반복 접근, 조인 계획, SQL 엔진 시각과 HTTP 시각을 비교한다. [PostgreSQL 실행 계획](https://www.postgresql.org/docs/current/using-explain.html)
