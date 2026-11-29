# 요금과 운영 모델

- `Session.arrivalAt`은 오프셋을 받고 한국 시간으로 정규화한다. `Session.durationMinutes`는 1~1,440 정수다.
- `FeeEstimate.amountWon`은 KRW 정수 또는 null이다. `FeeEstimate.status`와 `FeeEstimate.operatingStatus`는 독립이다.
- `FeeBreakdown`은 원천 기본 시간과 원화 금액, 초과 시간과 추가 단위·횟수·합계를 보존한다.
- `FeeSeries.segments`의 시작과 끝은 분 단위 양끝 포함이다. 한 점마다 SQL을 실행하지 않는다. 금액 없음은 null, 유효한 0원은 0이다.
- 영속 데이터와 외부 키는 다음 기능용으로 복제하지 않는다. 기존 `fee_terms`·`operating_hours`·`reference_date`를 읽는다.
