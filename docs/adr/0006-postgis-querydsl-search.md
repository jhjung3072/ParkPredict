# ADR 0006. Querydsl과 PostGIS 검색

## 상태

2026-11-28 채택.

## 맥락

목록과 지도는 같은 시설 필터를 쓰면서 정렬과 결과 상한이 다릅니다. 목적지 반경은 미터 단위를 요구하고 위경도 geometry 인덱스는 geography 표현식을 대신하지 않습니다.

## 결정

- OpenFeign Querydsl JPA 7.7과 Gradle annotation processor로 Jakarta 엔티티에서 Q 타입을 생성합니다. Hibernate 7.4.15.Final에서 공간 함수 기여자가 PostGIS 함수와 캐스트를 렌더링합니다.
- 지도는 기존 geometry GiST와 경계 포함 `ST_Intersects`를 사용합니다. 반경은 non-null geography 표현식 GiST로 `ST_DWithin` 후보를 찾고 `ST_Distance`로 타원체 미터를 계산합니다.
- 목록과 공간 검색은 Projection, 상세는 단일 Entity 조회를 사용합니다. 목록과 반경은 별도 전체 건수 없이 limit+1을 읽고, 같은 읽기 스냅샷의 성공 판본과 정렬값·UUID로 커서를 만듭니다.
- 기존 REST 오류 규칙을 Spring ProblemDetail로 구현합니다. OpenAPI는 Spring Boot 4.2 호환 springdoc 3.2.1에서 제공합니다.

## 검토와 영향

Hibernate Spatial의 기본 geometry 연산은 각도를 사용합니다. Querydsl SQL과 JDBC Native SQL로 표현할 수도 있지만 필터와 컬럼 타입을 JPA 모델과 따로 관리해야 합니다. Geography KNN은 구면 거리이며 정확한 타원체 거리 정렬을 대신하기에 적합하지 않습니다. 추가 GiST는 쓰기 비용과 저장 공간을 사용하며 선택도가 낮은 범위에서는 옵티마이저가 순차 스캔을 선택할 수 있습니다. [기술 선택](../../specs/002-parking-spatial-search/research.md) · [API 계약](../../specs/002-parking-spatial-search/contracts/search.md)
