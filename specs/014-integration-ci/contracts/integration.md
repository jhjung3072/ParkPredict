# 통합 검증 계약

`pnpm verify`는 기존 산출물을 만든다. `pnpm verify:integration`은 해당 웹 생산 빌드와 Boot JAR, Docker Engine 및 Chromium을 사용한다. 임의 Compose 프로젝트에 합성 DB 데이터를 넣고 실행 중인 API 계약과 Chromium의 웹 프록시·공간 데이터·요금·추천·Kafka 저장을 확인한다. 로컬 기본 DB와 함께 실행할 수 있다. CI는 각 명령의 종료 코드를 판정한다.

Cloud 업로드는 기본 브랜치에서 수동 실행한다. GitHub 작업의 성공은 Release와 Artifact Bundle 업로드 작업의 성공을 의미한다.
