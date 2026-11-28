# 주차장 REST 계약 개요

아래는 향후 서비스 경계와 오류 의미입니다. 첫 구현의 상세 계약은 개발자용 [Import CLI](../../specs/001-import-parking-basics/contracts/import-cli.md)이며 공개 Import 엔드포인트는 없습니다. 다음 REST 경로는 후속 기능에서 OpenAPI 스키마와 함께 확정합니다.

## 요청과 응답

| 메서드와 경로 | 주요 요청 | 성공 응답 |
| --- | --- | --- |
| `GET /api/v1/parking-lots` | `mode=bbox`: `west,south,east,north`, 선택 `destinationLongitude,destinationLatitude`. `mode=radius`: `longitude,latitude,radiusM`, 선택 `cursor`. 공통 `ownership,lotType,feeType,minSpaces,sort,limit`. 운영·요금 제한 시 `arrivalAt,durationMinutes,openOnly,minFeeWon,maxFeeWon` | `items`의 기본 시설 요약과 선택한 모드에 맞는 거리·요금 상태. `nextCursor` 또는 null. bbox 마커 상한 초과 시 `truncated=true`와 확대 안내. 현황 호출 없음 |
| `GET /api/v1/parking-lots/{id}` | 내부 UUID | 시설, 주소, 좌표, 용량과 출처·기준일, 공개 운영·요금 필드 및 확인 상태. 현황 호출 없음 |
| `POST /api/v1/parking-lots/{id}/fee-estimates` | `arrivalAt,durationMinutes` | `status,amountWon,basis,reason,arrivalAt,exitAt`. 미제공·확인 필요에도 금액 없이 상태 반환 |
| `POST /api/v1/parking-availability/lookup` | 명시적인 사용자 동작, 유한한 내부 ID 배열 `parkingLotIds` | ID별 `status,totalSpaces,occupiedSpaces,availableSpaces,availabilityKind,sourceUpdatedAt,observedAt,receivedAt,cachedAt,freshUntil,expiresAt,reason`. `observedAt`은 확인된 센서 시각이 없으면 null |
| `POST /api/v1/parking-recommendations` | 목적지 좌표·반경·도착·체류·조건, `mode,weights,includeAvailability=false` | 모드·사용 평가 기준별 그룹, 상위 후보의 `lot,distanceM,fee,availability,score,reasons`. 현황 선택 실패 시 부분 상태와 기본 추천 반환 |
| `POST /api/v1/parking-lots/compare` | 같은 도착·체류와 목적지, 서로 다른 시설 2~4개. 현황 포함은 별도 명시 | 시설별 동일 기준의 상세, 거리, 요금, 운영 상태. 요청으로 확인한 현황만 결합 |

목록과 상세의 원천 조회 경계를 분리해 서울 장애·쿼터 소진·미연계에도 기본정보가 유지됩니다. 현황이 명시된 비교·추천도 한 번의 일괄 조회를 사용합니다. 현황의 6개 상태와 `DIRECT`·`DERIVED` 구분은 [현황 신뢰성](../architecture/data-ingestion.md#데이터-상태)을 따릅니다. 가용값을 제공할 수 없으면 `availableSpaces`와 `availabilityKind`는 null입니다. 요금 계산의 상태·기준은 [요금 규칙](../architecture/backend.md#예상-요금)을 따릅니다. 향후 OpenAPI 코드에는 `CALCULATED`, `CONFIRMED_FREE`, `UNAVAILABLE`, `RULE_UNCONFIRMED`, `OPERATING_HOURS_UNCONFIRMED`를 정의하고 `CLOSED`도 별도로 반환합니다.

### 제한과 단위

- 좌표는 WGS84의 경도·위도이며 경도 −180~180, 위도 −90~90에 속하는 유한한 값입니다. bbox는 역전 없이 지정하고 반경 모드의 인자와 함께 보낼 수 없습니다. bbox 목적지는 거리 계산에만 쓰며 반드시 경도·위도 한 쌍으로 보냅니다. 반경은 1~10,000m 후보, `durationMinutes`는 1~1,440분 후보입니다. 초과하면 더 작은 조건으로 재조회하도록 안내합니다.
- `distanceM`은 목적지 기준 직선거리(미터), `amountWon`은 원화 정수, `arrivalAt`의 형식은 오프셋을 포함한 ISO 8601입니다. 운영과 과금은 KST 기준이며 API의 관측·수신·캐시 시각은 UTC를 사용합니다. bbox에서 목적지가 주어지지 않으면 거리 필드와 거리 정렬은 비활성입니다.
- bbox 마커 응답은 최대 300건, 반경 목록 기본 30·최대 100건, 현황 요청은 최대 50개 ID, 추천은 최대 20개 결과를 후보로 둡니다. 반경의 커서는 적용 조건, 정렬값과 UUID, 기본 자료 판본에 묶습니다. 조건·판본이 바뀌면 첫 페이지부터 재요청합니다. 미확인 운영·비용은 해당 필터를 충족하지 않습니다.
- 비용 필터·정렬이나 추천은 페이지를 먼저 자른 뒤 평가하지 않습니다. 전체 유효 후보를 평가할 수 있도록 후보 한도(초기 1,000건)를 두고 초과 시 `422 QUERY_TOO_BROAD`를 반환합니다. 현황 포함 추천은 검증 매핑이 있는 후보 중 기본 추천 순서로 최대 50개를 선택합니다. 범위 밖 후보에는 현황을 확인하지 않았다고 표시하고 현황 신호 없는 그룹에 둡니다. 실제 한도는 구현 성능 검증으로 확인합니다.
- 누락·검증 실패 필드는 명시적인 null과 이유로 표현합니다. 빈 검색 결과와 검색 실패는 구분합니다. 현황은 브라우저의 HTTP 캐시 저장을 사용하지 않습니다.

## 상태 코드와 오류

| HTTP | 의미 |
| --- | --- |
| 200 | 성공, 빈 결과 또는 리소스별 알려진 미제공·지연·실패 상태 |
| 400 | 잘못된 필드, 모드 혼용, 범위·타입·가중치 검증 오류 |
| 404 | 단일 ID가 현재 기본정보에 없음. 묶음 요청에서 일부만 없으면 항목별 사유를 반환 |
| 409 | 이전 기본정보 판본을 가리키는 커서. 새 조회 필요 |
| 422 | 중요한 범위를 조정해야 처리 가능한 요청 |
| 429 | ParkPredict 자체 요청 한도. 정해진 경우 `Retry-After` 포함 |
| 503 | PostgreSQL 조회처럼 요청의 필수 기반이 불가. 현황 원천 장애는 일반 검색·추천 전체의 503 사유로 사용하지 않음 |

공통 오류는 `application/problem+json` 기준으로 `type,title,status,detail,instance,code,requestId,fieldErrors`를 사용합니다. `fieldErrors`에는 필드명과 오류 코드만 넣고 원문 값·전체 원천 URL·스택·키를 제외합니다. 정상 응답의 현황 상태는 오류 객체와 별개입니다. [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html)

Spring Boot 4.2.x와 호환되는 springdoc-openapi 후보는 공식 표의 3.2.1입니다. 실제 REST 구현 시 OpenAPI 3 계약을 게시하고, 해당 계약에서 `openapi-typescript`로 웹 타입을 생성해 변경 여부를 CI에서 검증하는 방향을 채택합니다. 첫 Import는 CLI이므로 관련 의존성은 REST 기능 이후 도입합니다. [springdoc 호환성 표](https://springdoc.org/) · [openapi-typescript](https://openapi-ts.dev/introduction)
