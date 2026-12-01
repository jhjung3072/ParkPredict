INSERT INTO parkpredict.parking_lot
    (id, source_code, external_id, name, road_address, ownership, lot_type, total_spaces,
     location, location_status, fee_type, reference_date)
VALUES
    ('00000000-0016-4000-8000-000000000001', 'kr-standard-15012896', 'ci-1', '통합 검증 광장 주차장',
     '서울특별시 중구 세종대로 1', 'PUBLIC', 'OFF_STREET', 30,
     ST_SetSRID(ST_MakePoint(126.9782, 37.5667), 4326), 'VALID', 'FREE', CURRENT_DATE),
    ('00000000-0016-4000-8000-000000000002', 'kr-standard-15012896', 'ci-2', '통합 검증 도서관 주차장',
     '서울특별시 중구 세종대로 2', 'PUBLIC', 'OFF_STREET', 14,
     ST_SetSRID(ST_MakePoint(126.9803, 37.5671), 4326), 'VALID', 'FREE', CURRENT_DATE);
