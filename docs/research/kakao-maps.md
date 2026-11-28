# 카카오맵 활용 가능성

확인일 **2026-11-28 (KST)**. 공식 문서에서 아래 사용 조건을 확인했습니다. 프로젝트 키 설정은 확인되지 않았으며 계정 생성, 키 발급, 인증 호출은 수행하지 않았습니다.

## 지도와 검색

| 필요 기능 | 공식 기능과 사용 조건 |
| --- | --- |
| 지도 표시 | Kakao Maps Web JavaScript SDK. JavaScript 키를 사용하고 SDK 도메인을 등록합니다. [Web 시작 가이드](https://apis.map.kakao.com/web/guide/) |
| 현재 지도 영역 | `Map#getBounds()`가 반환한 남서·북동 좌표를 지도 영역 검색에 사용합니다. [Web SDK 레퍼런스](https://apis.map.kakao.com/web/documentation/#Map_getBounds) |
| 마커와 클러스터 | `kakao.maps.Marker`, 선택 라이브러리 `clusterer`의 `kakao.maps.MarkerClusterer`. 표시하는 주차장은 ParkPredict의 공공데이터에서 가져옵니다. [마커 클러스터러 예제](https://apis.map.kakao.com/web/sample/basicClusterer/) |
| 목적지 이름 검색 | `GET https://dapi.kakao.com/v2/local/search/keyword.json`. 필수 `query`, 선택 `x`, `y`, `radius`, `rect`, `page`, `size`, `sort`, `category_group_code`. `documents`에서 명칭·주소·`x`(경도)·`y`(위도)를 받고 후보를 사용자가 선택합니다. 웹 SDK의 선택 `services` 라이브러리에는 `Places.keywordSearch`도 있습니다. [REST 명세](https://developers.kakao.com/docs/ko/kakaomap/rest-api#search-by-keyword) · [SDK 레퍼런스](https://apis.map.kakao.com/web/documentation/) |
| 주소 검색·좌표 변환 | `GET https://dapi.kakao.com/v2/local/search/address.json`, 필수 `query`, 선택 `analyze_type`, `page`, `size`. 결과의 `x`, `y`를 확인합니다. SDK의 `Geocoder.addressSearch`도 가능합니다. [REST 명세](https://developers.kakao.com/docs/ko/kakaomap/rest-api#address-to-coord) · [주소 검색 예제](https://apis.map.kakao.com/web/sample/addr2coord/) |
| 도보 경로 | 카카오맵 REST의 `GET https://dapi.kakao.com/v2/routing/walk`, 필수 `start_x`, `start_y`, `end_x`, `end_y`. 성공 경로의 `route.properties.totalDistance`는 미터, `totalTime`은 초입니다. 카카오모빌리티의 별도 제휴 도보 API와 구분합니다. [카카오맵 REST](https://developers.kakao.com/docs/ko/kakaomap/rest-api) · [카카오모빌리티 제휴 API](https://developers.kakaomobility.com/affiliate/walking/directions.html) |

REST 요청은 서버에서 `Authorization: KakaoAK ${REST_API_KEY}`로 보냅니다. 주소·키워드 REST의 페이지 범위는 문서상 1~45이며 `size`는 주소 1~30, 키워드 1~15입니다. `meta.is_end`로 다음 페이지를 판단합니다. 사용자가 선택한 목적지 좌표와 주차장 좌표는 경도·위도 순서로 처리합니다. 주차장 거리·반경은 P0에서 PostGIS의 미터 단위 **직선거리**로 제공하며, 도보 경로·이동 시간 표시는 후속 선택 사항입니다. [카카오맵 REST](https://developers.kakao.com/docs/ko/kakaomap/rest-api) · [공간 기준](../architecture/overview.md)

## 키와 앱 설정

1. [카카오디벨로퍼스 앱 관리](https://developers.kakao.com/console/app)에서 프로젝트 소유 계정으로 앱을 등록하거나 사용할 앱을 결정합니다. [카카오맵] → [사용 설정] → [상태]를 ON으로 바꾼 뒤 [앱 정보]에서 **카카오맵 무료 쿼터** 배지를 확인합니다. 계정의 기존 앱 보유 또는 사용 동의를 가정하지 않습니다.
2. [앱] → [플랫폼 키] → [JavaScript 키] → [JavaScript SDK 도메인]에 `http://localhost:3000`과 확정된 운영 HTTPS 도메인을 등록합니다. 실제 사용하는 프로토콜·호스트·포트를 기준으로 등록하고 미등록 origin 실패도 확인합니다. 제안 환경변수는 웹의 `NEXT_PUBLIC_KAKAO_MAPS_JAVASCRIPT_KEY`입니다. 브라우저 SDK에 전달되는 플랫폼 키이므로 허용 도메인과 등록 상태로 제어합니다.
3. REST를 적용할 때 [플랫폼 키] → [REST API 키]를 확인하고 서버 전용 `KAKAO_REST_API_KEY`로 주입합니다. 허용 IP 등 적용 가능한 키 제한을 운영 환경에 맞춰 검토합니다. 서버 키는 브라우저, URL, 로그, Git에 포함하지 않습니다.
4. 발급 후 등록 origin에서 지도를 로드하고, 미등록 origin, 검색 성공·무결과·키 오류·쿼터 오류, 주소 좌표 순서를 소량 요청으로 검증합니다. 필요한 경우 도보를 1건 확인하고 쿼터 통계와 대조합니다. [카카오맵 설정](https://developers.kakao.com/docs/ko/kakaomap/common) · [플랫폼 키](https://developers.kakao.com/docs/ko/app-setting/app) · [키 보안](https://developers.kakao.com/docs/ko/getting-started/security-guideline)

## 무료 조건과 실패 처리

2026-07-21 이후 활성화 앱에는 개발자 계정 기준 카카오맵 API를 **첫 번째로 활성화한 앱**에 무료 쿼터가 적용됩니다. 기존 활성 앱이 해당 무료 슬롯을 쓰는 경우 새 앱도 무료라고 가정할 수 없습니다. 변경일 이전 사용 중이던 앱의 기존 쿼터는 공지에서 유지된다고 안내합니다. 프로젝트 앱의 배지와 앱 설정이 최종 판단 증거입니다. 비즈월렛 연결이나 유료 활성화는 P0의 조건으로 삼지 않습니다. 무료 자격이 없으면 앱 소유자가 사용하기로 한 기존 적격 앱의 도메인·키를 별도 관리할 수 있는지 확인하거나 화면·검색의 다른 무료 제공자 또는 목록·좌표 기반 범위를 결정합니다. [정책 변경 공지](https://devtalk.kakao.com/t/api-notice-on-new-kakao-map-api-features-and-free-quota-policy/150222) · [공식 이용 정책](https://developers.kakao.com/docs/ko/kakaomap/common#policy)

| 항목 | 문서상 무료 쿼터 |
| --- | ---: |
| 앱 전체 API 월간 | 3,000,000건 |
| 지도 Web SDK 일간 | 300,000건 |
| REST 주소 변환 / 키워드 장소 검색 일간 | 각각 100,000건 |
| REST 도보 경로 일간 | 1,000건 |

일간·월간을 함께 확인합니다. 지도·검색·도보의 별도 초당 한도는 공식 쿼터 표에서 확인되지 않았습니다. 무료 쿼터 초과 오류는 공식 안내의 HTTP 400 및 코드 `-10`입니다. ParkPredict는 이를 HTTP 429로 정규화하고 장소 요청의 자동 재시도를 중지합니다. 기존 주차장 목록과 상세는 카탈로그 조회를 사용합니다. [공식 쿼터](https://developers.kakao.com/docs/ko/getting-started/quota)

2026-11-28 개발 점검에서 `http://localhost:3000`의 SDK 스크립트와 지도 타일이 로드되었으며, Spring의 키워드 검색은 HTTP 200과 8건을 반환했습니다. 앱 소유 콘솔의 **카카오맵 무료 쿼터** 배지와 잔여량은 확인이 필요합니다. 설정 변경이나 유료 활성화 없이 한 차례씩 호출했습니다.

## 데이터 사용

카카오 운영정책은 사용자 환경 개선과 무관한 캐시, 최신 상태가 유지되지 않는 캐시, 사전 승낙 없는 응답 데이터 복제·재배포를 제한합니다. 공개 문서에서 모든 카카오맵 데이터에 적용되는 고정 TTL이나 영구 저장 허락은 확인되지 않았습니다. MVP의 주차장 원천은 공공데이터로 유지하며 검색 결과는 현재 사용자 흐름에 사용합니다. 카카오 주소·장소 응답을 별도의 대량 자료로 축적·재배포하거나 지도 타일을 복제하지 않습니다. 만료 정책이 필요한 캐시는 최신 운영정책과 해당 기능의 조건을 확인한 뒤 도입합니다. SDK에서 표시하는 로고와 저작권 표시는 유지하고, 로고를 별도로 쓸 경우 디자인 가이드를 따릅니다. [운영정책 제5조](https://developers.kakao.com/terms/ko/site-policies) · [로고 가이드](https://developers.kakao.com/tool/resource/static/pdf/map/kakaomap_design_guidelines.pdf)
## MapLibre에서 장소 검색

카카오 Local의 실시간 서버 경유 조회는 타사 지도와 함께 표시할 수 있다. 장소 선택 데이터를 즉시 탐색에 사용하고 URL·History·브라우저 저장소·Redis·PostgreSQL과 향후 Kafka에서는 보관하지 않는다. 검색마다 비영속 요청 키를 사용하고 제안이 닫히면 요청과 결과를 정리한다. 장소 목록에는 제공자 출처를 표시하고 HTTP 전달은 `no-store` 정책을 따른다. 과거 출처 미표기 목적지 링크는 비공간 검색으로 정규화한다. [혼용 유형](https://devtalk.kakao.com/t/local-api-sdk/150397) · [서버 경유](https://devtalk.kakao.com/t/api/152137) · [좌표와 장소명 저장 범위](https://devtalk.kakao.com/t/api/152721)
