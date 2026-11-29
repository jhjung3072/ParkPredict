# 확인 절차

1. Docker 및 개발 API를 시작해 V5를 적용한다.
2. TS_PARKING_SERVICE_KEY 또는 공단 서비스가 승인된 PUBLIC_DATA_SERVICE_KEY를 로컬에 설정한다.
3. pnpm data:link:ts를 비교 실행한다. TS_PARKING_DISTRICTS에 쉼표로 최대 8개 시군구 코드를 지정한다. 기본은 서울 종로구 11110이다.
4. 검증된 후보를 승인받은 뒤에만 pnpm data:link:ts --apply로 반영한다. TS_PARKING_APPROVED_IDS에 승인된 UUID를 쉼표로 지정하면 해당 후보가 모두 재검증될 때만 적용한다.
5. 주차 현황을 명시 호출해 원천, 서버 수신 시각, 보고 잔여면을 확인한다. pnpm verify 및 현황·실데이터 브라우저 검증을 수행한다.

Windows에서 기본 개발 서버로 실데이터 E2E를 실행할 때는 PowerShell에서 `$env:PARKPREDICT_WEB_URL='http://localhost:3000'`을 설정한다.
