# 기술 선택

- 공공데이터 제공 표준 20차 개정(공지 2025-11-17) 전문 `Contents/section0.xml`의 주차장정보 29 위도, 30 경도는 주출입구 WGS84, 선택 항목, 십진 소수점 아래 6~10자리다. 표준데이터셋 15012896이 같은 관리 주체와 시설 범위를 명시한다. Point에 경도·위도를 넣고 SRID를 지정한다. 자리수는 원천 표현 차이의 품질 지표이며 파싱 가능한 값을 반올림하지 않는다. [행정안전부](https://www.mois.go.kr/frt/sub/a06/b02/openData_3/screen.do) · [공식 공지](https://www.data.go.kr/bbs/ntc/selectNotice.do?originId=NOTICE_0000000004399) · [데이터셋](https://www.data.go.kr/data/15012896/standard.do)
- 기존 좌표 원문은 영속화하지 않았으므로 로컬 좌표만 수정하는 보정은 불가능하다. 수동 Import 재실행으로 원천을 다시 확보하고 동일 식별자의 기존 UUID를 유지한다.
- OpenFeign Querydsl 7.7은 Jakarta JPA 3.2·Hibernate 7 계열과 Java 25 테스트 환경을 갖춘 유지보수 릴리스다. 기존 5.x 계열 대비 최신 Jakarta 및 테스트 근거가 있다. Gradle은 `querydsl-jpa`와 JPA 분류자가 붙은 `querydsl-apt`를 사용한다. [릴리스](https://github.com/OpenFeign/querydsl/releases/tag/7.7) · [소스](https://github.com/OpenFeign/querydsl/blob/7.7/pom.xml)
- Querydsl JPA의 타입 안전 조건과 Projection을 사용하고, Hibernate 함수 패턴이 PostGIS 캐스트를 담당한다. Hibernate Spatial 기본 geometry 함수만으로 미터 반경을 표현하지 않는다. Querydsl SQL이나 JDBC Native SQL은 PostgreSQL 표현에 유리하지만 JPA 모델과 별도의 컬럼 맵·조건 관리가 필요하다.
- `ST_Intersects`는 점과 영역의 경계를 포함하며 내부적으로 bbox 인덱스 후보를 사용한다. `ST_DWithin`의 geography 후보에만 `ST_Distance`로 타원체 미터를 계산한다. KNN geography의 구면 거리와 타원체 정렬은 정확히 같다는 보장이 없어 사용하지 않는다. [ST_Intersects](https://postgis.net/docs/ST_Intersects.html) · [ST_DWithin](https://postgis.net/docs/ST_DWithin.html)
- Spring Boot 4.2 호환 표에 명시된 springdoc 3.2.1을 사용한다. [호환표](https://springdoc.org/)
