# 로컬 관측성 구현 계획

- Prometheus·Grafana를 선택 Compose 프로파일로 관리한다. 관리 HTTP는 관측 프로파일에서 별도 loopback 포트를 사용한다.
- Micrometer에서 고정 URI 템플릿, 제한된 히스토그램과 기존 Spring/Kafka 계측을 사용한다. 누락된 DB·Redis·Kafka 샘플은 10초 주기의 선택 계측에서만 읽는다.
- STEP 14 저장 형식, OpenAPI와 분석 의미를 보존한다. 기준선 실행 계획과 1천·1만·10만 건 응답을 비교한 뒤 요약 SQL을 개선한다.
- Kafka 오프라인·커밋 Lag·DLT와 모니터링 독립성을 실제 로컬에서 검증한다. 생산 Chromium 검증은 기존 탐색 화면의 흐름을 유지한다.

## 헌법 점검

요청 성능과 운영 관측을 분리하고 민감 값이 메트릭·로그에 나타나지 않음을 확인한다. 성능 수치와 로컬 장애 원본은 개인 영역에 남기고 공개 문서에는 재현 방법을 적는다.

[조사](research.md) · [메트릭 계약](contracts/metrics.md) · [검증 작업](tasks.md)
