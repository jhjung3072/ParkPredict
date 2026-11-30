ALTER TABLE interaction_event ADD COLUMN data_origin varchar(8) NOT NULL DEFAULT 'LEGACY'
    CHECK (data_origin IN ('LEGACY', 'BROWSER', 'DEMO'));

CREATE INDEX interaction_event_origin_time_idx ON interaction_event (data_origin, occurred_at);

CREATE FUNCTION interaction_facility_ids(kind text, body jsonb) RETURNS SETOF uuid
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT DISTINCT value::uuid
    FROM jsonb_array_elements_text(CASE
        WHEN kind = 'PARKING_SELECTED' THEN jsonb_build_array(body->>'parkingLotId')
        WHEN kind = 'COMPARISON_EXECUTED' AND jsonb_typeof(body->'parkingLotIds') = 'array' THEN body->'parkingLotIds'
        ELSE '[]'::jsonb END) AS ids(value)
    WHERE value ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
$$;

CREATE TABLE interaction_event_facility (
    event_id uuid NOT NULL REFERENCES interaction_event(event_id) ON DELETE CASCADE,
    parking_lot_id uuid NOT NULL,
    PRIMARY KEY (event_id, parking_lot_id)
);

INSERT INTO interaction_event_facility (event_id, parking_lot_id)
SELECT e.event_id, facility.id
FROM interaction_event e CROSS JOIN LATERAL interaction_facility_ids(e.event_type, e.payload) facility(id)
WHERE e.event_type IN ('PARKING_SELECTED', 'COMPARISON_EXECUTED');

CREATE INDEX interaction_event_facility_lot_idx ON interaction_event_facility (parking_lot_id, event_id);

CREATE FUNCTION interaction_region_token(address text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
    SELECT CASE split_part(btrim(address), ' ', 1)
        WHEN '서울특별시' THEN 'SEOUL' WHEN '서울' THEN 'SEOUL'
        WHEN '부산광역시' THEN 'BUSAN' WHEN '부산' THEN 'BUSAN'
        WHEN '대구광역시' THEN 'DAEGU' WHEN '대구' THEN 'DAEGU'
        WHEN '인천광역시' THEN 'INCHEON' WHEN '인천' THEN 'INCHEON'
        WHEN '광주광역시' THEN 'GWANGJU' WHEN '광주' THEN 'GWANGJU'
        WHEN '대전광역시' THEN 'DAEJEON' WHEN '대전' THEN 'DAEJEON'
        WHEN '울산광역시' THEN 'ULSAN' WHEN '울산' THEN 'ULSAN'
        WHEN '세종특별자치시' THEN 'SEJONG' WHEN '세종' THEN 'SEJONG'
        WHEN '경기도' THEN 'GYEONGGI' WHEN '경기' THEN 'GYEONGGI'
        WHEN '강원특별자치도' THEN 'GANGWON' WHEN '강원도' THEN 'GANGWON' WHEN '강원' THEN 'GANGWON'
        WHEN '충청북도' THEN 'CHUNGBUK' WHEN '충북' THEN 'CHUNGBUK'
        WHEN '충청남도' THEN 'CHUNGNAM' WHEN '충남' THEN 'CHUNGNAM'
        WHEN '전북특별자치도' THEN 'JEONBUK' WHEN '전라북도' THEN 'JEONBUK' WHEN '전북' THEN 'JEONBUK'
        WHEN '전라남도' THEN 'JEONNAM' WHEN '전남' THEN 'JEONNAM'
        WHEN '경상북도' THEN 'GYEONGBUK' WHEN '경북' THEN 'GYEONGBUK'
        WHEN '경상남도' THEN 'GYEONGNAM' WHEN '경남' THEN 'GYEONGNAM'
        WHEN '제주특별자치도' THEN 'JEJU' WHEN '제주도' THEN 'JEJU' WHEN '제주' THEN 'JEJU'
    END
$$;

CREATE VIEW interaction_catalog AS
SELECT id, name, location, coalesce(interaction_region_token(road_address), interaction_region_token(lot_address)) AS region
FROM parking_lot;
