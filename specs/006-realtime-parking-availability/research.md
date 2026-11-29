# 원천 조사. 서울 주차 현황

- OA-13122 GetParkInfo에서 PKLT_CD·PKLT_NM·ADDR, PKLT_KND, LAT/LOT, TPKCT를 사용한다. 현재 주차대수는 제공하지 않는다. OA-21709 GetParkingInfo는 컬럼 PKLT_CD·PKLT_NM·ADDR, PKLT_TYPE, TPKCT, NOW_PRK_VHCL_CNT(점유), NOW_PRK_VHCL_UPDT_TM(제공자 업데이트), PRK_STTS_YN을 제공한다. 공개 시트는 상태 1을 최근 20분 이내 연계로 설명한다. 원천 시각은 시간대 표기가 없는 서울 지역 시각으로 해석한다.
- 공개 sample 호출의 HTTP 200·INFO-000과 총수 2,244/122, 각 5행을 확인했다. 122는 전체 응답 행 수이며 최신·유효·고유 122시설을 확정할 수 없다. 요청 최대 1,000행, 공개 sample 5행. 운영 계정 일일 실효 한도는 미확인이다. OA-21709는 실시간 갱신 표기와 5분 이상 차이 가능성을 안내한다.
- 추가 공개 현황 표본의 5행에서 유효한 총면·점유 범위와 조회 시점 기준 10분 이내의 업데이트를 확인했다. 이 표본의 관측으로 시설 전체의 유효율 또는 갱신 주기를 확정할 수 없다.
- 공식 명세의 HTTP 8088은 공개 sample에만 사용했다. 같은 호스트의 HTTPS 8088은 TLS 오류, 443과 8443은 시간 초과였다. 승인 키의 전송과 실데이터 반영은 보류하고 공식 응답 구조를 재현한다.
- [안내 정보](https://data.seoul.go.kr/dataList/openApiView.do?infId=OA-13122&srvType=A) · [시영 현황](https://data.seoul.go.kr/dataList/openApiView.do?infId=OA-21709&srvType=A) · [공개 시트](https://data.seoul.go.kr/dataList/OA-21709/S/1/datasetView.do)
