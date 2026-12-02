---
name: ParkPredict
description: 주차장 탐색과 분석을 위한 지도 작업공간
colors:
  dark-canvas: "#0d1725"
  dark-panel: "#101a28"
  dark-foreground: "#eef4fd"
  dark-muted: "#a5b3c8"
  dark-primary: "#2563eb"
  light-canvas: "#eaf1fa"
  light-panel: "#ffffff"
  light-foreground: "#172539"
  light-muted: "#485b73"
  light-primary: "#1d55c7"
  light-analysis-ink: "#076562"
typography:
  body:
    fontFamily: "Segoe UI, Malgun Gothic, Apple SD Gothic Neo, Noto Sans CJK KR, sans-serif"
    fontSize: "14px"
rounded:
  control: "7px"
spacing:
  sm: "4px"
  md: "8px"
---
# Design System · ParkPredict

## Overview

지도에서 상태를 보고 목록과 상세에서 확인한다. 이 파일은 Impeccable 문맥용으로 기존 화면과 토큰을 요약한다. 의사결정 기준은 [시각 방향](docs/design/visual-direction.md), [디자인 시스템](docs/design/design-system.md), [인터랙션](docs/design/interaction-guidelines.md)이고, 기계 판독 토큰은 [CSS 구현](apps/web/src/app/workspace.css)을 따라 갱신한다.

## Colors

다크·라이트 모드는 각각 지면, 패널, 경계, 기본·보조 텍스트와 상태 토큰을 사용한다. 파랑은 실행·선택, 앰버 지도 외곽선은 선택 표시, 보라는 목적지와 요금에 사용한다. 현황은 색과 기호·텍스트를 함께 표시한다. 분석의 청색·청록 차트, 공간 관심도의 건수 범례, DEMO 출처 안내는 각각 데이터를 읽는 역할을 한다.

## Typography

로컬 시스템 글꼴, 13–14px 기본 크기, 15–22px 탐색 제목, tabular numerals 수치를 사용한다. 분석에서 제목과 대표 수치를 크게 하고 단위·시각·근거를 가까이 배치한다.

## Layout

데스크톱에서는 좌측 목록, 중앙 지도, 우측 상세를 사용한다. 태블릿은 목록·지도와 별도 상세 시트, 모바일은 지도·목록 탭과 하단 시트를 사용한다. 조작은 지도 타일에서 분리하고 기본 간격은 4px 또는 8px 단위로 정렬한다.

## Elevation & Depth

패널은 얇은 경계와 면색 차이로 구분한다. 상세 시트·비교 대화상자는 배경을 어둡게 하고 필요할 때 제한된 그림자를 쓴다.

## Shapes

입력과 버튼의 작은 모서리, 시설 마커의 P, 클러스터의 원과 개수, 목적지 핀을 사용한다.

## Components

- 버튼·배지·툴팁은 공통 변형을 사용한다. 검색은 입력 레이블과 제출 동작으로, 필터는 적용 조건과 초기화로 구분한다.
- 목록에서 선택 상태와 가격·거리를 찾을 수 있고 상세 시트는 Escape와 닫기 조작을 제공한다. 종료하면 선택 위치에 포커스를 돌려준다.
- 로딩은 목록 행에 맞춘 스켈레톤, 빈 결과는 조건 조정, 오류는 다시 시도를 제공한다. 차트는 범례와 상세 수치 표를 제공한다.
- 포커스 표시와 모바일 터치 영역을 점검하고, 짧은 지도 동작에도 감소 동작 설정을 적용한다.

## 검증

실제 CSS 토큰을 Storybook에서 공유합니다. 합성 응답으로 다크·라이트, 좁은 상세 시트와 비교 표를 검사하고, 변경된 화면을 승인 기준선과 대조합니다. Hallmark·Impeccable 결과는 제품 문맥과 실제 조작 검증에 맞춰 검토합니다. [디자인 검증 절차](docs/design/review-workflow.md) · [기준선](docs/design/storybook.md)

## Do's and Don'ts

- 금액·시설 횟수·관측 시각에는 근거와 단위를 붙인다.
- 장식 그라데이션, 의미 없는 배지, 과도한 카드 중첩, 작은 터치 표적, 움직임에 의존하는 상태 설명을 피한다.
- 조작·상태 대비와 텍스트 길이를 다크·라이트, 360px 및 데스크톱에서 검증한다.
