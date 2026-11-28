# 구현 계획

공통 MapShell이 탐색 도구와 지도 설정을 소유한다. Kakao와 MapLibre는 각각 브라우저용 컴포넌트에서 SDK를 소유한다. 전환은 WGS84 중심과 실제 경계를 전달한다. 기울어진 지도에서 검색하는 경우 화면 모서리를 포함하는 축 정렬 경계를 사용하고 기존 백엔드 범위 상한을 적용한다.

## 구조

- `apps/web/public/map-styles`에 파생 스타일과 라이선스 보존.
- `apps/web/src/widgets/parking-explorer`의 지도 엔진별 초기화·폐기. MapLibre는 GeoJSON 클러스터, 별도의 선택 레이어, 지리 반경과 building extrusion을 구성.
- `apps/web/src/features/destination-search`와 Workspace의 활성 장소 응답을 메모리에 한정. 기존 서버 계약 유지.
- Playwright, Vitest, OpenAPI, Compose·PostGIS, 프로덕션 빌드 및 비공개 스크린샷을 사용.

## 헌법 점검

확정된 검색만 서버에 전달한다. 과금 또는 상시 수집 없이 기존 카탈로그를 사용한다. 외부 장소 데이터의 저장을 제한하고 라이선스와 출처를 보존한다. 실제 측정과 테스트 조건의 불확실성을 명시한다.

[조사](research.md) · [상태 모델](data-model.md) · [지도 계약](contracts/engines.md) · [검증 절차](quickstart.md)
