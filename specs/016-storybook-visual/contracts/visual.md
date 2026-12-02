# 시각 비교 계약

고정 Linux amd64와 Chromium에서 동일 viewport, 테마, 시간 및 지도·API Fixture로 각 Story를 연다. Playwright 비교는 기준 누락이나 기대값 차이를 실패로 처리하고 Actual, Expected, Diff를 보관한다. 후보 생성은 명시적 명령에서만 허용된다. 임시 파일이나 프로덕션 데이터는 공식 기준에 포함되지 않는다.

CI의 Design Quality Gate는 카탈로그 빌드, 브라우저 컴포넌트·axe 검사와 공식 기준선 비교를 필수로 실행한다.
