# 시각 비교 계약

고정 Linux amd64와 Chromium에서 동일 viewport, 테마, 시간 및 지도·API Fixture로 각 Story를 연다. Playwright 비교는 기준 누락이나 기대값 차이를 실패로 처리하고 Actual, Expected, Diff를 보관한다. 후보 생성은 명시적 명령에서만 허용된다. 임시 파일이나 프로덕션 데이터는 공식 기준에 포함되지 않는다.

CI 기본 디자인 Job은 카탈로그 빌드와 브라우저 컴포넌트 테스트를 수행한다. 공식 기준 등록 전에는 승인 대기를 표시하며 이후에는 동일한 Job에서 시각 비교가 필수다.
