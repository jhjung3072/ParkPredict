# 오류 추적 구현 계획

Next.js App Router와 Turbopack에 공식 JavaScript SDK를, Spring Boot 4에 대응하는 Java Starter를 적용한다. 관측성 모듈에서 활성화, 수집 필터와 저장소 간 추적 경계를 정의한다. HTTP 응답 계약과 Kafka 발행·소비·재처리 순서를 보존한다. 지역·인증은 공식 Handoff로 확인한다.

오류 화면은 기존 디자인 토큰과 버튼 및 실패한 영역의 재시도를 사용한다. JSON Envelope에서 민감 필드, 경로, 원인 메시지와 SQL을 제한한다. 수신기 실패와 Cloud 자격 부재에 대비해 서비스 실행과 업로드 검증을 별도 작업으로 둔다.

[조사](research.md) · [설정 계약](contracts/configuration.md) · [실행](quickstart.md)
