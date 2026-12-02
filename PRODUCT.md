# ParkPredict

## Platform

web

## Stack

Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui와 Radix UI를 사용한다. 지도는 MapLibre 기반 벡터 지도와 Kakao Standard를 제공한다. [프론트엔드 구조](docs/architecture/frontend.md)

## Users

주차할 시설을 찾는 차량 운전자가 주 사용자다. 좁은 화면에서는 목적지 검색과 시설 상세를 빠르게 확인하고, 넓은 화면에서는 두세 시설을 대조한다. 로컬 분석에서는 기간·지역·출처별 탐색 행동을 살펴보고 합성 이벤트를 DEMO로 구분한다. 추천은 시설 정보와 사용자 선호를 바탕으로 규칙에 따라 계산한다.

## Product Purpose

목적지 근처의 주차장 검색부터 시설 선택, 현황 조회, 예상 요금 계산, 추천과 비교까지 한 작업공간에서 지원한다.

## Positioning

공간정보 관제 화면의 지도·정보 밀도를 소비자 서비스의 검색과 키보드·터치 사용성에 결합한다.

## Operating Context

전국 기본정보는 수동으로 가져오고, 일부 지역의 현황은 사용자 요청에서 조회한다. 확인 범위와 원천 관측 시각을 표시한다. 탐색 분석에서 브라우저 행동, 합성 DEMO, 기존 미분류 자료의 출처를 구분한다.

## Capabilities and Constraints

예상 요금에는 도착 시각·체류 시간·계산 근거를 표시한다. 거리의 의미와 추천 평가의 기준을 드러내고, 현황 미지원과 요청 실패에 각각 맞는 상태를 사용한다. 기본정보, 요금과 추천은 외부 현황이나 분석 수집의 가용성에 독립적으로 동작한다.

## Brand Commitments

지도 중심의 전문적인 작업공간, 절제된 경계, 빠르게 읽을 수 있는 수치를 유지한다. 디자인 기준은 [시각 방향](docs/design/visual-direction.md), [디자인 시스템](docs/design/design-system.md), [인터랙션](docs/design/interaction-guidelines.md)이 관리한다.

## Evidence on Hand

기존 탐색·분석 화면, 웹 의미 토큰, 지도 심벌, 테스트 Fixture와 공개 API 계약이 현재 맥락의 근거다. [API 계약](docs/api/overview.md)

## Product Principles

검색 결과, 지도 위치, 시설 상세의 연결을 명확히 한다. 실제 값, 예상값, 데이터가 없는 상태를 구분한다. 복구 가능한 오류에는 바로 실행할 수 있는 다음 동작을 제공한다.

## Accessibility & Inclusion

다크·라이트, 키보드, 좁은 화면에서 주요 작업을 완료할 수 있어야 한다. 아이콘의 이름, 보이는 포커스, 시트 종료 후 포커스 복귀, 색 외 상태 표현과 감소 동작 설정을 검증한다.
