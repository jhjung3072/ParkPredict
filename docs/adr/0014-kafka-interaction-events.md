# 0014 탐색 행동 이벤트와 Kafka

## 결정

브라우저의 명시적인 확정 동작을 별도 분석 API로 전송한다. API는 Kafka 승인을 확인한 뒤 202를 반환하며, 소비자는 트랜잭션으로 이벤트 원본을 저장한 뒤 레코드 오프셋을 커밋한다. 검색·상세·요금·현황·추천과 수동 Import는 Kafka를 호출하지 않는다. [기능 명세](../../specs/010-kafka-interaction-events/spec.md)

Spring Boot 4.2.0의 의존성 관리가 Spring Kafka 4.2.0과 Kafka Client 4.4.0을 선택한다. 로컬은 공식 Kafka 4.4.0 이미지의 단일 KRaft 브로커·컨트롤러와 전용 볼륨을 이용한다. 주 토픽과 DLT 각각 3개 파티션, 복제 계수 1이다. 사건 UUID를 키로 사용하여 동일 ID 재전송을 같은 파티션으로 보내고 시설이나 유형 집중을 피한다. 순서는 파티션 단위의 오프셋으로만 해석한다. 브로커·Docker 연결 주소 및 보존 한도는 [운영 절차](../engineering/kafka-interaction-events.md)를 따른다. [Apache Kafka Quickstart](https://kafka.apache.org/quickstart/)

## 계약과 데이터

`POST /api/v1/analytics/events`는 UTF-8 JSON 요청을 받는다. `eventId`는 행동별 UUID이고, `eventType`은 아래 유형 중 하나이며, `schemaVersion`은 1이다. 브라우저 `occurredAt`은 서버 수신 기준 과거 24시간부터 미래 5분까지 허용한다. 브로커 레코드에는 서버 `receivedAt`을 추가한다. 요청 및 브로커 값은 4,096바이트 제한과 필수 필드·enum·엄격한 숫자 형식·목록 크기·허용 필드 검사를 적용한다. [OpenAPI](../api/parking-openapi.json)

| 이벤트 | 브라우저 동작 | Payload |
| --- | --- | --- |
| `PARKING_SEARCHED` | 기본·영역·반경 검색을 확정하고 첫 페이지 조회 성공 | 모드, 반경 구간, 필터 종류, 첫 페이지 결과 수 |
| `PARKING_SELECTED` | 목록 또는 지도에서 시설 선택 | 시설 UUID, 목록/지도 |
| `AVAILABILITY_REQUESTED` | 현황 조회·새로고침 요청 | 대상 수, 기존 결과 유무에 따른 첫 조회/갱신 |
| `FEE_ESTIMATED` | 주차 조건 확정 결과 수신 | 체류 구간, 대상 수, 무료 또는 계산 가능 시설 수 |
| `RECOMMENDATION_PRESET_CONFIRMED` | 첫 추천 실행 또는 직전 확정값과 다른 프리셋·가중치로 실행 | 프리셋, 가중치 |
| `RECOMMENDATION_EXECUTED` | 명시적인 실행의 최신 유효 응답 수신 | 프리셋, 요청 가중치, 점수에 적용된 평가 기준, 평가·추천·확인·제외 수 |
| `COMPARISON_EXECUTED` | 2~3개 시설의 비교 화면 열기 | 시설 UUID 목록, 시설 수 |

STEP 14 이후 브로커 레코드에는 저장 출처를 추가한다. 웹 입력 계약은 기존과 같은 필드를 받는다. 출처가 없던 브로커 레코드는 기존 미분류로 처리한다. [분석 출처와 재현 절차](../engineering/exploration-analytics.md)

정확한 목적지 좌표, 검색어·주소의 원문, 외부 자료 원문, 인증정보, 개인정보와 장기 추적 ID를 저장하지 않는다. 집계 입력은 브라우저가 보고한 사용 관측이며 STEP 14 공간 분석은 시설 UUID와 기존 PostGIS 좌표를 결합한다. 이 기록을 방문·주차 성공이나 혼잡도 지표로 해석하면 안 된다. Kafka/DLT는 7일·파티션당 64MiB의 세그먼트 삭제 정책을 적용한다. DB는 삭제 배치 없이 분석 원본을 보관하므로 운영 보존 기간과 정리 정책은 운영 환경에서 별도로 정한다.

## 전달과 복구

- 생산자는 `acks=all`, 멱등성 활성, in-flight 5, `max.block.ms=400`, 요청 1,200ms, 전체 전달 2,500ms, 버퍼 1MiB를 사용한다. 최대 8개의 전용 실행 스레드가 메타데이터 대기와 Future 대기를 담당하고 응답 시간은 3.2초로 제한한다. 503은 미승인·과부하·비활성을 구분하며 타임아웃 이후 브로커에 남아 있을 수 있다. 브라우저는 일시 실패에만 동일 본문으로 한 차례 재전송한다. [Kafka 생산자 설정](https://kafka.apache.org/44/configuration/producer-configs/)
- 소비 그룹은 `parkpredict-interaction-analytics-v1`이다. 자동 커밋을 끄고 초기 오프셋이 없을 때 earliest부터, 최대 5건 poll과 세션 10초·최대 poll 간격 5분을 적용한다. 유효성 확인과 DB 트랜잭션이 끝난 뒤 RECORD 모드로 커밋한다. PostgreSQL PK와 `ON CONFLICT`를 사용한다. 동일 ID의 비교에는 유형·판본·발생 시각·JSONB가 포함되며, 서버 재수신 시각은 비교에서 제외한다. 첫 저장의 수신 시각과 원본 위치를 보존한다.
- 일시 DB 오류는 250ms 간격으로 두 번 더 처리한다. 계약 오류와 ID 충돌은 즉시 DLT로 보낸다. DLT 쓰기의 승인이 없으면 원본 오프셋을 진행하지 않으므로 다음 처리 주기에 다시 시도된다. DLT는 원본 위치와 안전한 오류 코드, 해당 주기의 시도 횟수를 저장하고 수동 재처리에 필요한 검증된 이벤트만 남긴다. [Spring Kafka 오류 처리](https://docs.spring.io/spring-kafka/reference/kafka/annotation-error-handling.html)

Kafka는 DB 직접 삽입과 달리 그룹별 소비 지점과 재처리를 지원한다. Redis Pub/Sub의 연결 중인 구독자에게는 휘발성 전송을 제공하고, Kafka는 오프셋 기반 재읽기와 소비자 그룹 분배를 제공한다. 현 단계는 하나의 검증 소비자와 일곱 가지 버전형 JSON 계약이어서 Schema Registry의 운영 요소를 추가하지 않았다. 분석과 원자적으로 결합해야 할 비즈니스 DB 변경이 없어서 Outbox를 두지 않았다. 브라우저 종료, 실행 한도, 브로커 승인 전 종료, 단일 브로커 디스크 장애 또는 보존 만료로 유실될 수 있다. 브로커 승인은 로컬 단일 복제본에 적용된다. 브로커 이후 at-least-once 소비와 DB 멱등성을 결합하며 DB 커밋 후 오프셋 커밋 전 재수신 가능성이 있다.
