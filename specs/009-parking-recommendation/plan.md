# 구현 계획

parking의 일괄 공간 투영, pricing의 계산과 availability의 캐시 읽기 경계를 조합한다. 순수 점수 계산은 운영 상태 및 적용 가능한 기준의 고정 그룹으로 분리하고 한 그룹에서 같은 가중치를 사용한다. 웹은 초안과 확정 Query를 분리하며 UUID 선택·비교는 Zustand, 원격 결과는 TanStack Query에 둔다. 순위·비교 마커는 기본 공간 Source 및 클러스터에서 분리한다. 새 DB 쓰기와 의존성은 필요하지 않다.
