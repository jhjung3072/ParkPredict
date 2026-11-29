# 공공 주차 데이터 소스 조사

확인일 **2026-11-28 (KST)**. 표에서 **문서**는 명세를 읽은 범위, **응답**은 실행한 요청의 결과입니다. 전국 표준데이터는 STEP 6에 승인 키로 별도 검증했습니다.

| 데이터 | 공식 문서 | 실제 응답 및 남은 검증 |
| --- | --- | --- |
| 전국주차장정보표준데이터 · 15012896 | 포털 상세, 미리보기, Open API 탭 확인 | 공개 미리보기와 승인 키 HTTPS JSON 성공·페이지 확인. STEP 4에서 키 없이 HTTP 401, 공개 테스트 키로 HTTP 403. 파일 전체 검증 대기 |
| 한국교통안전공단_주차정보 제공 API · 15099883 | 포털 상세 및 2026-10-01 기술문서 확인 | 실시간 오퍼레이션은 키 없이 HTTP 401, 같은 공개 테스트 키로 HTTP 403. 세 오퍼레이션의 승인 키 성공 응답 대기 |
| 서울시 공영주차장 안내 정보 · OA-13122 | 데이터셋 및 Open API 탭 확인 | 공개 `sample` JSON 5행과 코드 필터 1행 확인. 운영 키·전체 페이지 검증 대기 |
| 서울시 시영주차장 실시간 주차대수 정보 · OA-21709 | 데이터셋 및 Open API 탭 확인 | 공개 `sample` JSON 5행 확인. 운영 키·전체 대상·지연과 전송 보호 확인 대기 |

무키 응답은 두 공공데이터포털 API 모두 `SERVICE_KEY_IS_NULL`, 사유 코드 `20`이었습니다. 공개 테스트 키는 두 대상에서 `SERVICE_KEY_IS_NOT_REGISTERED_ERROR`를 반환했습니다. 목록 API의 공용 테스트 키는 대상 API의 활용 승인을 대체할 수 없습니다. [공공데이터포털 Swagger 가이드](https://www.data.go.kr/images/biz/swagger-guide/multi_swagger_guide.pdf)

## A. 전국주차장정보표준데이터

지자체 제출 자료를 공공데이터포털이 취합합니다. 지자체 관리 공영·민영 주차장을 전국 단위로 제공하고 거주자우선주차구역은 별도 데이터입니다. 표준 갱신주기는 반기이며, 포털은 지자체 개별 등록분의 전국 자료 병합을 매월 초 수행한다고 설명합니다. 행의 `referenceDate`는 데이터 기준일입니다. 실시간 대수와 시계열 조회 오퍼레이션은 명세에서 확인되지 않았습니다. [전국주차장정보표준데이터](https://www.data.go.kr/data/15012896/standard.do)

- API는 `GET https://api.data.go.kr/openapi/tn_pubr_prkplce_info_api`입니다. `serviceKey`가 필요합니다. 문서의 조회 예시값은 `pageNo=1`, `numOfRows=100`, `type=xml`이며 `type`은 `xml` 또는 `json`입니다. 세 제어 파라미터의 엄격한 필수 여부 및 생략 시 기본값은 미확인으로 두고 호출 시 모두 지정합니다.
- 승인 키로 검색 필터 없이 `type=json`을 요청했습니다. 정상 본문은 최상위 `header.resultCode="00"`과 `body`를 반환합니다. 행 목록은 `body.items.item` 배열이고 `body.pageNo`, `numOfRows`, `totalCount`는 정수였습니다. 페이지당 1,000행, 마지막 부분 페이지, 일관된 총건수를 확인했습니다. 동일 관리번호는 서로 다른 원천 행에서 반복될 수 있습니다. 포털의 개발계정 표기 한도는 10,000이며 계정별 실효 한도와 초당 제한, 1,000행을 넘는 페이지 크기와 고정 스냅샷 보장은 미확인입니다.
- CSV·XLS·XML·JSON·RDF 파일을 별도로 공개합니다. 파일 등록·미리보기와 API 승인 절차는 별개입니다. 공개 미리보기에서 식별자, 위경도, 요금, 빈 셀과 운영요일에 따라 `00:00`이 들어간 사례를 확인했습니다. 전체 파일 다운로드와 파싱은 수행하지 않았습니다.

| 용도 | 포털 Open API 탭 응답 이름 | 표시 형식 또는 정의 |
| --- | --- | --- |
| 주차장 식별·분류 | `prkplceNo`, `prkplceNm`, `prkplceSe`, `prkplceType`, `prkcmprt`, `feedingSe`, `enforceSe` | 관리번호·명칭·공영/민영·노상/노외 등·구획 수·급지·부제. 번호는 문자열로 보존 |
| 주소·좌표 | `rdnmadr`, `lnmadr`, `latitude`, `longitude` | 도로명·지번과 문자열로 제공된 십진 위경도. 공공데이터 제공 표준 20차 전문에서 WGS84 확인 |
| 운영 | `operDay`, `weekdayOperOpenHhmm`, `weekdayOperColseHhmm`, `satOperOperOpenHhmm`, `satOperCloseHhmm`, `holidayOperOpenHhmm`, `holidayCloseOpenHhmm` | 요일과 평일·토요일·공휴일 시작/종료. 미리보기 `HH:mm`, 별도 일요일 필드 미확인 |
| 요금 | `parkingchrgeInfo`, `basicTime`, `basicCharge`, `addUnitTime`, `addUnitCharge`, `dayCmmtktAdjTime`, `dayCmmtkt`, `monthCmmtkt`, `metpay`, `spcmnt` | 유·무료 등, 분·원, 1일 주차권 및 적용 시간, 월 정기권, 결제·특기사항. 할인·야간·일 상한을 나타내는 독립 필드 미확인 |
| 출처·기타 | `institutionNm`, `phoneNumber`, `pwdbsPpkZoneYn`, `referenceDate`, `insttCode`, `insttNm` | 관리기관, 연락처, 장애인구역 여부, 기준일, 제공기관 코드·이름. 포털 표의 제공기관 항목은 `instt_code`, `instt_nm` |

승인 응답의 주차면·요금·좌표는 숫자 형식 문자열, 날짜는 `YYYY-MM-DD`, 시간은 `HH:mm`이었으며 선택 값의 빈 문자열을 확인했습니다. 인코딩한 키를 한 번만 쿼리에 넣어 성공했습니다. HTTP 200에서도 본문 코드를 검사합니다. STEP 4의 인증 실패와 합성 테스트의 쿼터·기타 실패는 별도 근거입니다. 포털 제공 자료는 무료이며 제공기관별 조건과 포털 정책을 확인하고 출처·기준일을 보존합니다. 하나의 공통 보존기간이나 모든 개별 자료의 재배포 조건은 확인되지 않았습니다. [표준데이터 Open API·파일 탭](https://www.data.go.kr/data/15012896/standard.do) · [포털 정책](https://www.data.go.kr/ugs/selectPortalPolicyView.do)

### 요금과 운영 필드 해석

20차 제·개정 표준은 기본·추가 시간을 분, 금액을 원으로 정의한다. 1일 주차권 적용시간은 시간 단위이고 1일 주차권 요금은 일반 시간제 요금 상한과 구분한다. `00:00–23:59`는 24시간 운영, `00:00–00:00`은 휴무다. 전국 공통의 부분 추가단위 올림·할인·할증 규정은 표준에서 확인되지 않아 시작 단위 올림을 예상 정책으로 공개한다. [20차 표준 공지](https://www.data.go.kr/bbs/ntc/selectNotice.do?originId=NOTICE_0000000004399) · [예상 요금 조사](../../specs/007-parking-fee-estimation/research.md)

서울시설공단 안내의 시간제 단가 중 세종로 5분당 430원, 잠실역 5분당 440원은 적재된 원천과 일치했다. 남산예장의 관광버스 전용 조건과 2시간 전후 차등 단가는 단일 시간제 데이터와 다르다. 운영기관이 별도로 안내하는 1일 요금과 할인은 시설별 적용 조건을 확인해야 한다. [서울시설공단 요금표](https://www.sisul.or.kr/open_content/parking/guidance/fee_dust2.jsp)

### 원천 좌표계 확인

행정안전부의 공공데이터 품질 제고 페이지는 2026년 9월 기준 제공 표준 300종과 20차 개정 공지를 연결합니다. 공공데이터포털의 2025-11-17 제20차 개정 공지에 첨부된 전문 HWPX를 ZIP으로 열어 `Contents/section0.xml`의 첫 표준인 주차장정보를 확인했습니다. 상세 항목 29 위도와 30 경도는 주출입구의 WGS84 십진 좌표이며 위도는 정수부 2자리, 경도는 3자리 형식으로 표기합니다. 소수점 이하 6~10자리를 허용하며 둘 다 선택 항목입니다. 국토교통부 소관으로 지자체가 제공하는 공영·민영 노상·노외·부설주차장을 대상으로 하고 거주지우선주차구역은 제외합니다. 이 범위는 데이터셋 15012896의 설명과 일치합니다. 개별 값의 품질은 별도로 판단합니다. [행정안전부](https://www.mois.go.kr/frt/sub/a06/b02/openData_3/screen.do) · [개정 공지](https://www.data.go.kr/bbs/ntc/selectNotice.do?originId=NOTICE_0000000004399) · [공식 전문 HWPX](https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000003528773&fileDetailSn=1) · [데이터셋](https://www.data.go.kr/data/15012896/standard.do)

복구 후 서울·부산·제주의 공개시설을 표본 확인했습니다.

- **서울 세종로**는 원천의 세종로 80-1(지하) 지번과 서울시설공단의 세종대로 지하189 도로명이 같은 이름의 지하 주차장을 가리킵니다. 서로 다른 주소 체계이며 공식 출입구 좌표는 확인되지 않았습니다. [서울시설공단](https://www.sisul.or.kr/open_content/parking/bbs/bbsMsgDetail.do?bcd=parking&msg_seq=20&pgno=4)
- **부산 광안리해수욕장 공영주차장**은 수영구 자료의 광안동 198-3 지번과 원천이 일치합니다. 도로명 남천바다로33번길 75도 공공기관 안내에서 확인했습니다. [수영구 주차장 현황](https://www.suyeong.go.kr/down/part/sta/2018/2018_24.pdf) · [공공기관 위치 안내](https://central.childcare.go.kr/ccef/areaevent/AreaEventSl.jsp?AREAEVENTSEQ=9075&flag=Sl)
- **제주 성산일출봉 주차장**은 원천 일출로 284-6에 있으며 비짓제주의 관광지 대표점(일출로 284-12)과 약 113m 차이가 납니다. 주차장과 관광지 대표점의 차이를 기록하고, 원천 주차장 위치를 수정하지 않았습니다. [제주 공식 관광 안내](https://www.visitjeju.net/kr/detail/view?contentsid=cont_000000000500349)

## B. 한국교통안전공단_주차정보 제공 API

한국교통안전공단 주차안전처 제공. `GET https://apis.data.go.kr/B553881/Parking_v1/{operation}`, 기술문서 서비스 버전 1.5. `serviceKey`(포털 키를 URL 인코딩), `numOfRows`, `pageNo`, `format`은 필수이며 `format=1`은 XML, `2`는 JSON입니다. `sidoCd`(2자리), `sigunguCd`(5자리)는 선택입니다. 페이지당 `10`건은 가이드 예시이며 상한은 미확인입니다. 필드 길이 4는 상한 근거가 아닙니다. 세 오퍼레이션 공통 응답은 `resultCode`, `resultMsg`, `numOfRows`, `pageNo`, `totalCount`이며 JSON 예시에서 숫자처럼 보이는 값도 문자열입니다. 목록은 JSON 배열, XML은 해당 목록 아래 `Prk` 반복입니다. 가이드의 예시 건수는 현재 데이터량이 아닙니다. [공식 API](https://www.data.go.kr/data/15099883/openapi.do?recommendDataYn=Y) · [공식 기술문서 DOCX](https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000007705370&fileDetailSn=1)

| 오퍼레이션 / 목록 키 | 공식 가이드의 필드 |
| --- | --- |
| `PrkSttusInfo_v1` / `PrkSttusInfo` | `prk_center_id`, `prk_plce_nm`, `prk_plce_adres`, `prk_plce_entrc_la`, `prk_plce_entrc_lo`, `prk_cmprt_co`, `prk_plce_adres_sido`, `prk_plce_adres_sigungu`, `parkng_chrge_se`, `parkng_chrge_se_nm`, `prk_manage_agent`, `prk_manage_agent_nm`. 관리 ID·도로명 또는 지번·입구 위경도·구획 수·요금 및 관리 주체 |
| `PrkOprInfo_v1` / `PrkOprInfo` | `prk_center_id`, `opertn_bs_free_time`, `Sunday`, `Monday`, `Tuesday`, `Wednesday`, `Thursday`, `Friday`, `Saturday`, `Holiday`의 `opertn_start_time`, `opertn_end_time`(예시 `HHmmss`). `basic_info`의 `parking_chrge_bs_time`, `parking_chrge_bs_chrge`, `parking_chrge_adit_unit_time`, `parking_chrge_adit_unit_chrge`. `fxamt_info`의 `parking_chrge_one_day_chrge`, `parking_chrge_mon_unit_chrge` |
| `PrkRealtimeInfo_v1` / `PrkRealtimeInfo` | `prk_center_id`, `pkfc_ParkingLots_total`, `pkfc_Available_ParkingLots_total`. 총 면과 직접 가용 면. 차량 점유 수, 관측·갱신시각, 역사 조회 파라미터는 상세 응답 표에서 확인되지 않음 |

세 목록은 관리 ID 또는 확장 ID인 `prk_center_id`로 연결합니다. 공단은 시설 대비 운영·현황 건수가 적다고 밝힙니다. 전국 연계라는 설명과 지역별 실제 커버리지는 구분합니다. 포털 메타는 실시간으로 표기하지만 기술문서 개요는 일 1회이며, 실시간 목록의 실효 갱신 주기·시각 정의·좌표 CRS를 추가 확인합니다. 기술문서는 각 오퍼레이션에 30 TPS를 기재합니다. 개발계정 표시 한도는 10,000이며 일일 제한 코드 `22`가 있습니다. 계정별 실제 부여량, 세 오퍼레이션 공유 여부 및 TPS 강제 적용은 승인 후 확인합니다. 무료·이용허락범위 제한 없음으로 표기되며 운영 증량은 활용사례 등록 후 신청합니다. [공식 API와 가이드](https://www.data.go.kr/data/15099883/openapi.do?recommendDataYn=Y)

가이드의 성공은 `0/SUCCESS`, 오류는 `4` 전송, `12` 미존재·폐기, `20` 접근, `22` 한도, `30` 미등록 키, `31` 만료, `32` 미등록 IP, `99` 기타입니다. 제공기관 오류 목록은 `12`, `99`입니다. API의 JSON 선택과 별개로 인증 오류 XML을 실제 확인했습니다.

## C와 D. 서울특별시 주차 API

공통 명세는 GET이며 기본 주소는 `http://openapi.seoul.go.kr:8088`입니다. 경로는 `/{KEY}/{TYPE}/{SERVICE}/{START_INDEX}/{END_INDEX}`와 선택 필터입니다. 다섯 인자는 필수입니다. `KEY`, `TYPE`, `SERVICE`는 문자열, 시작·끝은 1부터 시작하는 양끝 포함 정수입니다. `TYPE`은 `xml`, `xmlf`, `xls`, `json`이며 이번 호출은 JSON입니다. 운영 키 1회 최대 1,000행, 공개 `sample`은 인덱스 1~5입니다. `SERVICE` 객체 안의 `list_total_count`는 정수, `RESULT.CODE`·`RESULT.MESSAGE`는 문자열, `row`는 배열로 관측했습니다. 아래 타입은 샘플에서 관측한 타입이며 모든 행의 null·자료형 계약은 운영 키로 확인합니다. [서울 Open API 안내](https://data.seoul.go.kr/together/guide/useGuide.do)

| 구분 | C · 서울시 공영주차장 안내 정보 | D · 서울시 시영주차장 실시간 주차대수 정보 |
| --- | --- | --- |
| 서비스·선택 경로 인자 | `GetParkInfo` / `ADDR`(주소 문자열), `PKLT_CD`, `PRK_NOW_INFO_PVSN_YN` 순서. 모두 문자열이며 중간을 건너뛰면 공백을 URL 인코딩 | `GetParkingInfo` / `ADDR`(자치구명 문자열) |
| 제공 범위 | 서울 공영 노상·노외, 일간 갱신. 연결 상태 제공 | 서울 시영, 실시간 표기. 실제 현장과 5분 이상 차이 가능. 상세 호출 간 갱신 간격 미확인 |
| 명칭·주소·분류 (문자열) | `PKLT_NM`, `ADDR`, `PKLT_CD`, `PKLT_KND`, `PKLT_KND_NM`, `OPER_SE`, `OPER_SE_NM`, `TELNO` | `PKLT_CD`, `PKLT_NM`, `ADDR`, `PKLT_TYPE`, `PRK_TYPE_NM`, `OPER_SE`, `OPER_SE_NM`, `TELNO` |
| 좌표·현황 (수량·좌표는 숫자, 상태·시각은 문자열) | `LAT`, `LOT`, `TPKCT`, `PRK_NOW_INFO_PVSN_YN`, `PRK_NOW_INFO_PVSN_YN_NM`, `LAST_DATA_SYNC_TM`. 현 점유 및 직접 가용 대수 필드 미확인 | `TPKCT`, `NOW_PRK_VHCL_CNT`, `NOW_PRK_VHCL_UPDT_TM`, `PRK_STTS_YN`, `PRK_STTS_NM`. 직접 가용면 수와 위경도 필드는 출력표에 없음 |
| 운영 (문자열) | `WD_OPER_BGNG_TM`, `WD_OPER_END_TM`, `WE_OPER_BGNG_TM`, `WE_OPER_END_TM`, `LHLDY_BGNG`, `LHLDY` | `WD_OPER_BGNG_TM`, `WD_OPER_END_TM`, `WE_OPER_BGNG_TM`, `WE_OPER_END_TM`, `LHLDY_OPER_BGNG_TM`, `LHLDY_OPER_END_TM` |
| 일반·버스 요금 (숫자) | `PRK_CRG`, `PRK_HM`, `ADD_CRG`, `ADD_UNIT_TM_MNT`, `BUS_PRK_CRG`, `BUS_PRK_HM`, `BUS_PRK_ADD_HM`, `BUS_PRK_ADD_CRG`, `DLY_MAX_CRG` | `BSC_PRK_CRG`, `BSC_PRK_HR`, `ADD_PRK_CRG`, `ADD_PRK_HR`, `BUS_BSC_PRK_CRG`, `BUS_BSC_PRK_HR`, `BUS_ADD_PRK_HR`, `BUS_ADD_PRK_CRG`, `DAY_MAX_CRG` |
| 요금 구분·기타 (문자열) | `CHGD_FREE_SE`, `CHGD_FREE_NM`, `NGHT_FREE_OPN_YN`, `NGHT_FREE_OPN_YN_NAME`, `SAT_CHGD_FREE_SE`, `SAT_CHGD_FREE_NM`, `LHLDY_YN`, `LHLDY_NM`, `MNTL_CMUT_CRG`, `CRB_PKLT_MNG_GROUP_NO` | `PAY_YN`, `PAY_YN_NM`, `NGHT_PAY_YN`, `NGHT_PAY_YN_NM`, `SAT_CHGD_FREE_SE`, `SAT_CHGD_FREE_NM`, `LHLDY_CHGD_FREE_SE`, `LHLDY_CHGD_FREE_SE_NAME`, `PRD_AMT`, `STRT_PKLT_MNG_NO`, `SHRN_PKLT_MNG_NM`, `SHRN_PKLT_MNG_URL`, `SHRN_PKLT_YN`, `SHRN_PKLT_ETC` |
| 공식 출처 | [데이터셋](https://data.seoul.go.kr/dataList/OA-13122/A/1/datasetView.do) · [요청·응답 명세](https://data.seoul.go.kr/dataList/openApiView.do?infId=OA-13122&srvType=A) | [데이터셋](https://data.seoul.go.kr/dataList/OA-21709/A/1/datasetView.do) · [요청·응답 명세](https://data.seoul.go.kr/dataList/openApiView.do?infId=OA-21709&srvType=A) |

C의 정보 제공 구분은 문서상 `1` 최근 20분 내, `2` 20~120분, `3` 120분~2일, `0` 미연계입니다. D는 별도 `PRK_STTS_YN`을 쓰므로 C와 코드 의미를 공유한다고 가정하지 않습니다. 서울 C의 좌표는 샘플에서 십진도이나 명시 CRS는 미확인입니다. D의 시간 문자열은 `yyyy-MM-dd HH:mm:ss`로 관측됐으며 원천 시간대 및 물리적 측정시각과의 관계는 미확인입니다. 양쪽의 일 최대 요금 값이 0일 때 의미와 주말·공휴일 구체 금액, 할인 및 올림 규칙도 미확인입니다.

서울 공통 응답 코드는 `INFO-000` 성공, `INFO-100` 키 오류, `INFO-200` 결과 없음, `ERROR-300` 필수 누락, `ERROR-301` 형식, `ERROR-310` 서비스 없음, `ERROR-331`~`334` 페이지 인자 오류, `ERROR-335` 샘플 범위, `ERROR-336` 1,000건 초과, `ERROR-500/600/601` 서버·DB·SQL 장애입니다. 두 데이터셋의 개별 일간·초당 한도와 정식 키 승인 소요 시간은 미확인입니다. 지하철 한도는 이 API에 적용하지 않습니다. 두 데이터셋은 무료·이용허락범위 제한 없음이지만 약관상 키 공개 금지, 과다 트래픽 제한 및 활용사례 등록 조건이 있습니다. 내부 관측 저장과 집계 표시에는 출처·기준시각을 남기고, 운영 전 저장·외부 원문 재배포 범위와 보호된 전송 경로를 제공기관에 확인합니다. [인증키 안내](https://data.seoul.go.kr/together/mypage/actkeyMain.do) · [이용약관](https://data.seoul.go.kr/etc/accessTerms.do) · [저작권 안내](https://data.seoul.go.kr/etc/openInfo.do)

### 서울 공개 샘플 결과

- `/sample/json/GetParkInfo/1/5/`는 HTTP 200, `INFO-000`, 총 2,244행 중 5행을 반환했습니다. 이 표본의 5행 모두 `LAT=0`, `LOT=0`이었습니다. 전체의 누락률로 일반화할 수 없습니다.
- `/sample/json/GetParkingInfo/1/5/`는 HTTP 200, `INFO-000`, 총 122행 중 5행을 반환했습니다. 표본 5행에 양수 총면·유효 범위 내 점유 대수·업데이트 문자열이 있었고 시각은 모두 `2026-11-28 08:11:23`이었습니다. 응답 122행은 유효 실시간 고유 시설 122곳을 의미하지 않습니다.
- `/sample/json/GetParkInfo/1/5/%20/171721`에서 HTTP 200과 1행을 확인했습니다. D의 `PKLT_CD=171721`과 일치하고 두 소스 총면은 1,260으로 같았습니다. C의 좌표는 해당 행에서 0이 아니었습니다. 단일 조인 표본입니다.
- 명세의 HTTP 8088에서 공개 키만 사용했습니다. `https://openapi.seoul.go.kr:8443` 공개 키 시험은 연결 시간 초과였습니다. 정식 TLS 엔드포인트와 실 키 전송 허용 여부는 제공기관 확인 대상입니다. 실 키를 요청 경로나 로그에 노출하지 않도록 별도 취급합니다.

## 인증키 신청 및 발급 후 확인

STEP 10에서 공개 표본을 다시 확인했습니다. 안내 및 현황 JSON 모두 HTTP 200, `INFO-000`이고 표본은 각각 5행, 원천 선언 총수는 2,244행과 122행이었습니다. 현황 시트의 상태 1은 최근 20분 이내 연계로 설명됩니다. 8088의 HTTPS 핸드셰이크는 실패했고 443·8443은 연결 시간 초과였습니다. 로컬에 키가 설정되어 있었지만 승인 요청을 보내지 않았습니다. 전체 최신·유효 시설 수, 승인 응답 포맷, 계정 한도는 미확인입니다. [STEP 10 조사](../../specs/006-realtime-parking-availability/research.md)

STEP 4 조사 시에는 로컬 키 구성과 개인 계정의 보유 여부를 확인할 수 없었습니다. 아래 신청 절차는 해당 조사에서 검토한 경로입니다.

STEP 5에서는 수동 Import에 사용할 키 이름을 `PUBLIC_DATA_SERVICE_KEY`로 정했습니다. 아래 표의 다른 이름은 STEP 4 제안 기록입니다. 현재 적용 경계는 [데이터 처리 설계](../architecture/data-ingestion.md)를 따릅니다.

| 신청 대상 | 사용자 절차·승인 | 제안 환경변수와 발급 후 검증 |
| --- | --- | --- |
| [전국주차장정보표준데이터](https://www.data.go.kr/data/15012896/standard.do) | 포털 로그인 → Open API 탭 → 활용신청 → 목적·서비스 정보 제출 → 마이페이지에서 일반 인증키 확인. 개발·운영 자동 승인 표기, 개발계정 10,000 표시. 운영 증량은 활용사례 등록 후 신청 | `PUBLIC_DATA_SERVICE_KEY`. 최초 게시·WGS84 근거와 현재 데이터의 위치 보강 검증 완료. 정렬·스냅샷 보장은 추가 확인 |
| [한국교통안전공단_주차정보 제공 API](https://www.data.go.kr/data/15099883/openapi.do) | 같은 포털에서 이 API에 별도 활용신청. 개발·운영 자동 승인 표기 | 동일 이름은 두 서비스에 승인된 포털 키 사용 전제. 서울과 타지역에서 세 목록의 실제 행수·필드·관리번호·시각·한도 검증 |
| [서울 열린데이터광장 일반 인증키](https://data.seoul.go.kr/together/mypage/actkeyMain.do) | 서울시 계정 로그인 → 나의화면 → 인증키 신청 → 일반 인증키 신청 및 확인. 대량 사용과 기간 조건은 계정·운영기관 확인 | `SEOUL_OPEN_DATA_API_KEY`. 공식 보안 전송 주소, 호출 한도, 전체 122행 수준 페이지, 유효 고유 코드·연계·시각·신선도 확인 |

## 제한적으로 검토한 보조 자료

- 공단의 1회성 [주차장개별정보 파일](https://www.data.go.kr/data/15135783/fileData.do)은 공단 관리번호·표준 ID 연결 가능성을 조사할 보조 후보다. 상세 페이지의 식별자 주의사항을 반영해 현행 두 API에 그대로 적용할 수 있는 매핑으로 확정하지 않았습니다.
- [서울특별시 실시간 도시데이터](https://www.data.go.kr/data/15146211/openapi.do)는 주요 장소 단위 복합 데이터이며 한 번에 한 장소를 조회합니다. 개별 주차장 전수 수집의 기본 소스로 선정하지 않았습니다.
