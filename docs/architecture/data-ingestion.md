# 수동 Import와 온디맨드 현황

## 전국 기본정보 수동 Import

`pnpm data:import`는 기존 Spring Boot 코드와 Gradle Wrapper를 공유하는 비웹 일회성 명령입니다. 명시 실행 인자와 Import 전용 모드를 확인하므로 일반 애플리케이션이나 테스트 컨텍스트 시작 시 수집하지 않습니다. [CLI 계약](../../specs/001-import-parking-basics/contracts/import-cli.md)

```mermaid
sequenceDiagram
    actor D as 개발자
    participant I as 일회성 Import
    participant E as 전국 표준 원천
    participant P as PostgreSQL
    D->>I: 명시적 pnpm data:import
    I->>P: 원천 잠금과 실행 시작 기록
    loop 예상 페이지
        I->>E: 페이지 요청과 제한된 재시도
        E-->>I: 원천 응답
        I->>P: 검증과 정규화 후 임시 영역에 저장
    end
    I->>E: 복수 페이지일 때 첫 페이지 재확인
    alt 모든 페이지가 완전함
        I->>P: 최신값 upsert 및 완료 기록을 함께 커밋
        I-->>D: 요약 출력과 종료
    else 페이지 실패 또는 완전성 불명
        I->>P: 실패 기록과 임시 결과 폐기
        I-->>D: 실패 이유 출력과 종료
    end
```

- 한 원천의 중복 실행은 PostgreSQL 세션 advisory lock으로 여러 프로세스에서 차단합니다. 잠금, 임시 테이블, 게시를 동일 전용 물리 연결에서 수행합니다. 페이지는 짧은 트랜잭션에 적재하고 네트워크 대기 중에는 트랜잭션을 열어두지 않습니다. 검증을 통과한 경우에만 마지막 트랜잭션에서 공개 기본정보와 성공 기록을 함께 커밋합니다.
- 부분 자료, 반복 페이지, 건수 변경이나 첫 페이지 재조회 불일치가 감지되면 기존 자료를 유지합니다. 정상 판본에 빠진 시설도 유지합니다. 이 검사는 원천이 안정된 동안의 전체 범위를 검증하며 제공처는 스냅샷을 보장한다고 명시하지 않습니다. [실행 계획](../../specs/001-import-parking-basics/plan.md)
- 전국 원천 API에는 `PUBLIC_DATA_SERVICE_KEY` 승인 키가 필요합니다. 1,000행 단위 요청과 최종 부분 페이지를 승인 응답으로 확인했습니다. 파일 Import는 향후 공식 CSV의 출처·기준일·인코딩·헤더·범위를 검증한 뒤 별도로 검토합니다. [전국 표준 포털](https://www.data.go.kr/data/15012896/standard.do) · [API 조사](../research/parking-data-sources.md)
- 전국 원천의 위경도와 장애인 전용 주차구역은 제공 표준 20차의 상세 항목으로 확인했습니다. 숫자·범위 검사를 통과한 WGS84 위경도에 SRID를 지정하고 원천 문자를 보존합니다. 기존 판본은 같은 식별자·기준일의 비좌표 기본정보가 같을 때 안전하게 보강합니다. [좌표 근거](../research/parking-data-sources.md#원천-좌표계-확인)

## 서울 온디맨드 현황

[OA-13122](https://data.seoul.go.kr/dataList/OA-13122/A/1/datasetView.do)의 안내 정보는 시설 후보 검증에, [OA-21709](https://data.seoul.go.kr/dataList/OA-21709/A/1/datasetView.do)의 현황은 사용자 요청에 사용합니다. 두 서울 코드, 명칭·주소·유형·면수를 확인한 뒤 같은 조건으로 전국 시설을 찾습니다. 비교할 수 있는 좌표는 150m 이내를 요구합니다. 지역 표기, 공백, 시설명의 '(시)' 꼬리표를 정규화하고 주소의 번지 구분은 유지합니다. 중복·구획·면수 충돌과 명확하지 않은 연결은 자동 반영에서 제외합니다. 카탈로그 식별 정보가 바뀌면 연결도 재검증합니다. [시설 연결 모델](database.md)

`pnpm data:link:seoul`은 공식 HTTPS 원천에서 수동 검토 결과를 출력합니다. `pnpm data:link:seoul --apply`는 검증 조건을 모두 통과한 후보를 반영하고 기존 충돌을 기록합니다. 드라이런은 테이블이나 관계를 수정하지 않습니다. 두 명령은 API에서 V4 마이그레이션을 적용한 DB를 사용합니다.

시설 ID 필터가 없는 OA-21709는 최대 1,000행씩 읽습니다. 프로젝트는 현재 최대 4,000행과 전체 예산을 정하고 총량, 페이지 길이, 코드 중복을 검증합니다. 개별 관측값 오류는 해당 행의 미확인으로 응답합니다. 외부에 단일 시점의 다중 페이지 일관성 보장이 명시되어 있지 않습니다. [공식 계약](https://data.seoul.go.kr/dataList/openApiView.do?infId=OA-21709&srvType=A)

| 항목 | 동작과 기본값 |
| --- | --- |
| 범위 | 요청 UUID 최대 300개를 한 SQL로 매핑합니다. 전부 미지원이면 Redis와 원천 조회가 없습니다. |
| 스냅샷 | `parkpredict:availability:seoul:v1:snapshot`에 코드별 행, 외부 수신 `fetchedAt`과 Redis 게시 직전 `cachedAt`을 저장합니다. 마지막 정상 응답 한 개만 유지합니다. |
| 갱신·최신성 | 수신 후 5분까지 캐시를 재사용합니다. 개별 원천 시간이 10분 이상이면 오래된 관측입니다. 원천·수신 시각 각각 15분을 비교해 먼저 끝나는 쪽에서 값을 제외합니다. Redis 물리 TTL은 게시 후 15분입니다. |
| 갱신 경쟁 | JVM 내 요청을 합치고 Redis `refresh-lock`을 최대 12초 획득합니다. 획득 후 캐시를 다시 확인하고 Lua로 토큰 검증과 게시·해제를 원자적으로 실행합니다. 대기 기본값은 1.1초입니다. |
| 실패 | 정상 캐시를 보존하고 유효한 이전 관측만 반환합니다. Redis `retry-after`는 재요청을 공유 조절합니다. 일반 실패는 30초, 인증과 한도 오류는 기본 5분이며 `Retry-After`가 더 길면 최대 1일까지 사용합니다. |
| 원천 요청 | 전체 예산 9초와 회당 2.3초를 사용합니다. 일시적인 연결·5xx 오류는 최대 1회 다시 요청합니다. 운영 키는 공식 TLS 설정이 확인된 호스트에만 전달합니다. |
| Redis 장애 | Redis를 건너뛰어 원천으로 직접 조회하지 않습니다. 기본정보, 지도 영역, 반경과 기본 상세는 PostgreSQL에서 유지합니다. |

원천 시각 문자열은 서울 지역 시간으로 해석해 UTC로 전달합니다. `NOW_PRK_VHCL_UPDT_TM`은 제공자 업데이트 시각입니다. 스냅샷의 수신 시각과 분리하며 센서 측정 시각으로 단정할 수 없습니다. `NOW_PRK_VHCL_CNT`는 점유입니다. 활성 연계 상태의 검증된 같은 원천 행에서 전체 면과 점유 대수의 차이를 가용면으로 표시하되, 실제 현장과 차이가 날 수 있음을 명시합니다. 누락·미지원·미확인·만차를 구분합니다. [현황 계약](../api/overview.md) · [스냅샷 ADR](../adr/0010-seoul-availability-cache.md)

테스트는 실제 PostgreSQL·Redis와 모의 HTTP 정상·지연·오류 응답을 사용합니다. 공식 계약과 공개 표본을 확인했으며, 승인 키로 공식 HTTPS에서 전체 실제 연동을 확인하는 과제는 남아 있습니다. [서울 검증 상태](../../specs/006-realtime-parking-availability/tasks.md)

## 한국교통안전공단 보고값

전국 카탈로그와 검증된 연결을 V5의 `ts_parking_mapping`에 저장합니다. 승인된 HTTPS 응답에서 공단 보고 잔여면을 확인한 시설을 연결합니다. 런타임 캐시와 갱신 잠금은 서울과 독립적으로 관리합니다. 원천 관측 시각이 없는 값은 보고 잔여면으로 표시하며, 검증된 현재 가용면과 추천의 주차 여유 점수에 포함하지 않습니다. [원천 검증](../../specs/008-ts-parking-availability/quickstart.md) · [다중 원천 결정](../adr/0012-ts-availability.md)
