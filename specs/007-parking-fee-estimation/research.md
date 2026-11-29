# 예상 요금 조사

전국 표준은 요금 구분, 기본 시간·원화 금액, 추가 단위 시간·금액, 1일 주차권과 월정기권, 운영일과 시간의 원천이다. 부분 단위 계산, 할인 및 구매 방식이 정형화돼 있지 않아 일반 시간제에 올림 가정을 표시한다. 일권과 운영기관의 하루 주차 요금은 각각 문맥과 적용 조건을 확인해야 한다. [전국 표준데이터](https://www.data.go.kr/data/15012896/standard.do) · [20차 개정 공지](https://www.data.go.kr/bbs/ntc/selectNotice.do?originId=NOTICE_0000000004399)

기존 카탈로그에서는 기본·추가 항목이 누락된 요금, 무료 분류와 시간제 금액이 함께 있는 요금, 자정을 넘기는 운영 구간을 구별한다. 순수 계산과 운영 평가에서 이 상태를 각각 처리한다.

공식 제공표준 20차 상세 항목은 `00:00~23:59`를 24시간 운영, `00:00~00:00`을 미운영으로 설명한다. 1일권 적용시간의 단위는 시간이다. 기존 JSON 키 `dayPermitMinutes`에 저장된 값은 그대로 두고 1~24의 정수만 시간 단위 참고 값으로 전달한다. 검증 범위를 벗어난 값은 제외한다. 특기사항은 현재 DB에서 복원할 수 없다. [공식 전문](https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000003528773&fileDetailSn=1)

2026·2027년 공휴일은 공식 연력과 2026년 노동절·제헌절 변경을 사용한다. 지원 연도 밖에는 알려지지 않은 평일·토요일의 운영 구분을 추측하지 않는다. [2026 월력 자료](https://astro.kasi.re.kr/kor/life/post/calendarData?search_year=2026) · [2027 우주항공청 발표](https://www.kasa.go.kr/prog/plcyBrf/brief/kor/sub01_01_04/view.do?plcyBrfNo=431) · [공휴일 개정](https://www.law.go.kr/nwRvsLsInfoR.do?lsiSeq=285439)

서울시설공단이 게시한 세종로 430원, 잠실역 440원은 DB의 5분 단가와 일치한다. 남산예장은 공식 안내에서 관광버스 전용이며 첫 2시간과 이후의 단가가 다르다. 표준의 단일 추가 단위로는 이 규칙과 차량 제한을 표현할 수 없다. 공단은 별도 1일 요금의 24시간 기준도 안내하며, 시간제에 상한을 결합하려면 적용 조건이 있는 구조화된 정책이 필요하다. [공단 요금표](https://www.sisul.or.kr/open_content/parking/guidance/fee_dust2.jsp)
