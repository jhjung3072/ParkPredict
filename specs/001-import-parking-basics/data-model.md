# 수동 Import 데이터 모델

스키마는 `parkpredict`입니다. 이 문서는 구현할 제약을 정의합니다. 기존 V1은 수정하지 않으며 V2 후보는 [작업 목록](tasks.md)에서만 계획합니다. 용어는 [기능 명세](spec.md), 후속 공간 검색은 [DB 개요](../../docs/architecture/database.md)를 따릅니다.

## parking_source

| 컬럼 | PostgreSQL 타입 / NULL / 기본값 | 제약과 생성 정책 |
| --- | --- | --- |
| `parking_source.source_code` | `text` / 아니오 / 없음 | PK, 공백 문자열 금지. V2에서 승인 원천 코드 `kr-standard-15012896` 한 건 등록 |
| `parking_source.dataset_id` | `text` / 아니오 / 없음 | UNIQUE 및 공백 금지. 초기 `15012896` |
| `parking_source.display_name` | `text` / 아니오 / 없음 | 공백 금지, 원천 표시용 명칭 |

## parking_lot

| 컬럼 | PostgreSQL 타입 / NULL / 기본값 | 제약과 의미 |
| --- | --- | --- |
| `parking_lot.id` | `uuid` / 아니오 / `gen_random_uuid()` | PK, 최초 삽입의 내부 ID이며 갱신 시 유지 |
| `parking_lot.source_code` | `text` / 아니오 / 없음 | `parking_source.source_code` FK, `ON DELETE RESTRICT` |
| `parking_lot.external_id` | `text` / 아니오 / 없음 | 공백 금지, `(source_code, external_id)` UNIQUE. 외부 공백 제거, 선행 0과 내부 구분자 유지 |
| `parking_lot.name` | `text` / 아니오 / 없음 | 공백 금지 |
| `parking_lot.road_address`, `parking_lot.lot_address` | `text` / 예 / null | 주소 빈 문자열은 null |
| `parking_lot.ownership` | `text` / 예 / null | 확인된 값만 `PUBLIC`·`PRIVATE`, 그 밖의 값은 미확인 |
| `parking_lot.lot_type` | `text` / 예 / null | 확인 매핑 `ON_STREET`, `OFF_STREET`, `ATTACHED`. 미확인 값은 null |
| `parking_lot.total_spaces` | `integer` / 예 / null | 0 이상만 허용. 결측과 유효 0 분리 |
| `parking_lot.location` | `geometry(Point,4326)` / 예 / null | 빈 geometry, 유효 범위 밖과 `0,0` 금지. 원천에서 확인된 좌표로만 생성 |
| `parking_lot.location_status` | `text` / 아니오 / 없음 | `VALID`, `MISSING`, `INVALID`, `UNVERIFIED_CRS`. `VALID`일 때만 location이 있고 나머지는 null |
| `parking_lot.fee_type` | `text` / 예 / null | `FREE`, `PAID`, `MIXED`, 확인 불가 null |
| `parking_lot.operating_hours` | `jsonb` / 예 / null | 값이 있으면 객체. `days`는 확인된 요일·휴일 표기 목록, `weekdayOpen`, `weekdayClose`, `saturdayOpen`, `saturdayClose`, `holidayOpen`, `holidayClose`는 확인된 `HH:mm` 문자열 또는 null. 운영 의미가 확인되지 않은 `00:00`은 판단에 사용하지 않음 |
| `parking_lot.fee_terms` | `jsonb` / 예 / null | 값이 있으면 객체. `basicMinutes`, `basicWon`, `extraMinutes`, `extraWon`, `dayPermitMinutes`, `dayPermitWon`, `monthlyPermitWon`은 0 이상 정수 또는 null. 시간·가격이 0일 때 뜻이 불명확하면 계산 근거에서 제외. `paymentMethods`는 공개 문자열 또는 null |
| `parking_lot.manager_name`, `parking_lot.provider_code`, `parking_lot.provider_name` | `text` / 예 / null | 공란 null. 기관 코드도 문자열로 보존 |
| `parking_lot.reference_date` | `date` / 예 / null | 원천의 유효 기준일. 공란·형식 오류·실행일 KST 이후는 null로 평가하며 미래값은 검토 사유 |
| `parking_lot.created_at`, `parking_lot.updated_at` | `timestamptz` / 아니오 / `CURRENT_TIMESTAMP` | 승인된 최초 게시와 실변경 시각. 재실행의 무변경·과거·충돌 행은 갱신시각 유지 |

DB는 enum 집합·비음수 범위·JSON 객체 및 좌표 상태/값의 관계를 검사합니다. JSON 내부 형식, 좌표 정규화, 날짜 유효성과 빈값·원천 충돌은 Import 경계에서 검증합니다. UNIQUE 복합 인덱스와 `location` geometry GiST를 계획합니다. 식별자별 검증된 시설 대응을 이 스키마에서 추측해 병합하지 않습니다.

## import_run

| 컬럼 | PostgreSQL 타입 / NULL / 기본값 | 제약과 의미 |
| --- | --- | --- |
| `import_run.id` | `uuid` / 아니오 / `gen_random_uuid()` | PK 및 CLI 출력 식별자 |
| `import_run.source_code` | `text` / 아니오 / 없음 | 원천 FK, `ON DELETE RESTRICT` |
| `import_run.status` | `text` / 아니오 / `RUNNING` | `RUNNING`, `SUCCEEDED`, `FAILED`, `INTERRUPTED` 중 하나 |
| `import_run.started_at` | `timestamptz` / 아니오 / `CURRENT_TIMESTAMP` | 잠금 획득 이후 기록 |
| `import_run.finished_at` | `timestamptz` / 예 / null | 종료 상태일 때만 존재하며 시작 이상 |
| `import_run.received_count`, `import_run.inserted_count`, `import_run.updated_count`, `import_run.unchanged_count`, `import_run.duplicate_count`, `import_run.review_count`, `import_run.failed_page_count` | `bigint` / 아니오 / `0` | 모두 0 이상. 성공이면 추가·갱신·유지·중복·검토 합계가 수신 수이며 실패 페이지 0. 실패/중단의 추가·갱신은 0이며 수신 수는 확보할 수 있었던 범위 |
| `import_run.reason_code` | `text` / 예 / null | 성공 또는 실행 중은 null. 실패/중단은 [CLI 계약](contracts/import-cli.md)의 분류 코드 중 하나 |

인덱스는 원천과 시작 시점 조회용 `(source_code, started_at DESC)`입니다. 최근 성공은 같은 원천의 가장 최근 완료 성공 결과로 찾습니다. 잠금 획득 후 이전 프로세스가 남긴 동일 원천 `RUNNING`은 `INTERRUPTED`로 종결한 뒤 새 시도를 기록합니다. 실패 기록이 불가능한 경우 CLI로 현재 오류와 실행 ID의 확인 가능 범위를 제공합니다. 잠금 거절은 원천 수집 및 실행 행 생성 전의 CLI 결과입니다.

## 원천 필드 매핑

| 포털 공식 이름 | 게시 모델과 처리 |
| --- | --- |
| `prkplceNo`, `prkplceNm` | `external_id`, `name`. 둘 중 하나가 공란이면 행 검토 |
| `rdnmadr`, `lnmadr` | `road_address`, `lot_address` |
| `prkplceSe`, `prkplceType`, `prkcmprt` | `ownership`, `lot_type`, `total_spaces`. 공식 허용값·실응답 검증 후 분류표 고정 |
| `latitude`, `longitude` | `location`, `location_status`. 입력은 위도·경도 필드이며 점은 경도·위도 순. CRS 미검증이면 주소와 상태만 게시 |
| `operDay`, `weekdayOperOpenHhmm`, `weekdayOperColseHhmm`, `satOperOperOpenHhmm`, `satOperCloseHhmm`, `holidayOperOpenHhmm`, `holidayCloseOpenHhmm` | `operating_hours`의 요일·평일·토요일·공휴일 필드. 오탈자를 포함한 공식 키로 읽음 |
| `parkingchrgeInfo`, `basicTime`, `basicCharge`, `addUnitTime`, `addUnitCharge`, `dayCmmtktAdjTime`, `dayCmmtkt`, `monthCmmtkt`, `metpay` | `fee_type`과 `fee_terms`. 1일권 적용 시간·금액과 월 정기권을 독립 필드로 보존 |
| `institutionNm`, `insttCode`, `insttNm`, `referenceDate` | `manager_name`, `provider_code`, `provider_name`, `reference_date`. 제공기관 필드는 승인 JSON 명칭을 사용 |
| `feedingSe`, `enforceSe`, `spcmnt`, `phoneNumber`, `pwdbsPpkZoneYn` | 첫 검색·요금에 필요한 범위를 넘거나 자유문장인 항목. 첫 기능에서 게시하지 않음 |

[공식 필드 조사](../../docs/research/parking-data-sources.md#a-전국주차장정보표준데이터)

## 판본, 임시 영역과 집계

전용 DB 세션의 임시 영역에는 행 순서와 정규화 후보, 검토 분류를 저장합니다. 세션 종료 시 폐기하며 원천 전체 응답은 영속화하지 않습니다. 게시 전 전체 행 수, 각 페이지 지문과 첫 페이지 재조회를 확인합니다. 안정 식별자로 `prkplceNo`를 사용하며 원천 정렬·스냅샷 보장 한계는 [연구](research.md)에 기록합니다.

같은 외부 ID 후보의 처리 후보는 최신의 확인된 기준일로 좁힙니다. 같은 기준일에 정규화 값이 다르면 판정 불가로 두고 그 시설의 기존 값을 유지합니다. 신규 무기준일 행은 유효 기본 필드가 있으면 게시할 수 있습니다. 기존 값은 더 최신의 확인된 날짜가 있는 완전 자료로만 갱신하며 먼저 게시된 날짜 없는 값은 확인 날짜를 갖춘 행으로 교체할 수 있습니다. 동일 판본은 무변경, 오래된 행도 유지로 집계합니다. 최신 행의 확인되지 않은 필드는 새 기준일의 미확인 상태를 반영하며 과거 필드와 섞지 않습니다.

원천 CRS가 확인된 뒤에는 다른 정규화 필드가 모두 같은 판본의 `UNVERIFIED_CRS`만 검증된 `VALID`로 갱신할 수 있습니다. Geometry 생성은 국내 예상 범위의 경도 123–133도, 위도 32–40도를 확인한 뒤 경도·위도 순으로 적용합니다.

후속 V3는 공식 확인한 전국 원천 WGS84의 위도·경도 문자를 별도 컬럼에 보존하고 같은 판본의 미제공 필드만 보강합니다. [공간 검색 데이터 모델](../002-parking-spatial-search/data-model.md)

완전한 실행에서는 수신 행을 추가, 갱신, 유지, 중복, 검토 중 한 집합에만 넣습니다. 원천 내 동일 후보 중 대표 외의 복제 행은 중복, 판정 불가·식별 불가 행은 검토로 기록합니다. 좌표 등 일부 필드만 누락된 유효 게시 행은 게시 결과에 따라 추가·갱신·유지로 분류하고 좌표 상태를 별도로 기록합니다. 구조적 페이지 실패는 성공 분류 합계에 합산하지 않습니다. 공개 시설 게시와 실행 성공 상태를 같은 트랜잭션에 넣습니다.
