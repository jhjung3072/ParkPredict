# 구현 계획. 인터랙티브 주차장 지도

## 요약

공식 Kakao SDK에 필요한 최소 타입을 선언한다. Singleton Promise로 SDK를 불러오고 지도 인스턴스·리스너·원은 가시 호스트의 생명주기에 묶는다. PostGIS 쿼리와 목적지 REST는 서버 경계를 유지한다.

## 기술 환경 및 구조

- 기존 Next.js 16, React 19, Tailwind, TanStack Query, Zustand, Zod와 TanStack Virtual 3.14.28.
- `apps/web/src/widgets/parking-explorer`의 지도 장치와 기존 탐색 UI, `entities/parking-lot` 확정 공간 조건, `features/destination-search` 장소 검색 및 입력.
- `apps/api/src/main/java/com/parkpredict/api/place`의 REST 클라이언트와 내부 DTO. 기존 Spring Boot·PostGIS 모델 사용.
- 현재 비공개 앱의 무료 뱃지·사용량은 별도 확인 대상이다. 일반 CI는 키 없이 실행한다.

## 헌법 검토

확정 조건만 URL과 서버에 전달한다. 장소 좌표는 사용자 선택으로만 검색하고 원천 응답을 영속화하지 않는다. 실제 가용면·보행 거리 추정 대신 검증한 시설 기본정보와 직선거리를 사용한다. 비교 원본은 로컬에 보관한다.

## 세부 산출물

[조사](research.md) · [모델](data-model.md) · [계약](contracts/map-and-places.md) · [검증](quickstart.md)
