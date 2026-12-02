# 개발 상태와 검증 범위

| 단계 | 완료 내용 |
| --- | --- |
| STEP 1–7 | 모노레포·로컬 인프라, 전국 원천의 수동 게시, 좌표 보강과 PostGIS 검색. [Import](../../specs/001-import-parking-basics/spec.md) · [공간 검색](../../specs/002-parking-spatial-search/spec.md) |
| STEP 8–9-1 | 반응형 작업공간, Kakao와 MapLibre 지도, 영역 및 목적지 반경. [지도](../../specs/004-interactive-parking-map/spec.md) · [벡터](../../specs/005-vector-map-styling/spec.md) |
| STEP 10–12 | 서울·공단 온디맨드 현황과 캐시, 예상 시간제 요금, 근거가 있는 추천과 비교. [현황](../../specs/008-ts-parking-availability/spec.md) · [추천](../../specs/009-parking-recommendation/spec.md) |
| STEP 13–14 | Kafka 이벤트 발행·소비·멱등 저장 및 탐색 분석. [이벤트](kafka-interaction-events.md) · [분석](exploration-analytics.md) |
| STEP 15–15-1 | 로컬 관측 대시보드, 분석 비용 개선, 선택형 Sentry 동기 분산 추적. [관측](observability.md) · [오류 추적](sentry.md) |
| STEP 16–16-1 | 원격 통합 CI, 접근성 개선, Storybook과 승인 기준선 비교. [원격 실행](ci.md) · [디자인 품질](../design/storybook.md) |
| STEP 17 | 공개 문서, 실행·검증 가이드와 검토용 포트폴리오. [수용 기준](../../specs/017-final-documentation/spec.md) |

## 범위와 남은 검증

- 전국 기본정보는 수동 Import 판본을 사용한다. 서울 현황은 공식 HTTPS와 승인된 응답을 확인한 연결에 한한다. 공단의 관측 시각을 확인할 수 없는 보고 잔여면은 현재 가용면으로 해석하지 않는다. 미연결 시설은 현황 미지원이다. [데이터 출처](../architecture/data-ingestion.md)
- 반경과 순위의 거리는 직선거리다. 예정 요금과 운영 규칙은 원천 범위 안에서 제공한다. 분석의 DEMO 1,000건은 합성 탐색 행동이다. 실제 사용자 조사, 운영 트래픽 및 필드 INP 검증은 수행하지 않았다.
- Kafka는 로컬 단일 KRaft 브로커·복제 계수 1이다. 다중 브로커 장애조치와 브로커 이미지의 압축 라이브러리 제약은 별도 운영 검토 대상이다. 분석 API의 합성 10만 건 p95 500ms 목표는 미달했다. 장기 메모리는 로컬 반복 탐색 검증 범위에서 판단한다. [관측과 부하 재현](observability.md)
- Sentry의 Kafka DLT Cloud 전송, SSR 원본 줄 매핑, 선택적 GitHub Source Maps 실행은 미검증이다. [Sentry](sentry.md) · [CI](ci.md)
- Hallmark·Impeccable의 잔여 검토 항목과 기존 TanStack Virtual 린트 경고가 있다. 자동화는 검사한 조건의 접근성 및 시각 차이를 확인한다. [디자인 검토 범위](../design/review-workflow.md)
