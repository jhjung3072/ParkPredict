INSERT INTO parking_source (source_code, dataset_id, display_name) VALUES
    ('seoul-guide-oa13122', 'OA-13122', '서울시 공영주차장 안내 정보'),
    ('seoul-realtime-oa21709', 'OA-21709', '서울시 시영주차장 실시간 주차대수 정보');

CREATE TABLE parking_source_mapping (
    parking_lot_id uuid PRIMARY KEY REFERENCES parking_lot(id) ON DELETE CASCADE,
    guide_code text NOT NULL UNIQUE CHECK (guide_code ~ '^[0-9]{1,20}$'),
    live_code text NOT NULL UNIQUE CHECK (live_code ~ '^[0-9]{1,20}$'),
    catalog_fingerprint text NOT NULL CHECK (catalog_fingerprint ~ '^[0-9a-f]{32}$'),
    seoul_name text NOT NULL CHECK (btrim(seoul_name) <> ''),
    seoul_address text NOT NULL CHECK (btrim(seoul_address) <> ''),
    seoul_type text NOT NULL CHECK (seoul_type IN ('NS', 'NW')),
    seoul_total_spaces integer NOT NULL CHECK (seoul_total_spaces > 0),
    verification_method text NOT NULL CHECK (verification_method IN ('EXACT_ADDRESS', 'EXACT_ADDRESS_AND_COORDINATES')),
    verified_at timestamptz NOT NULL,
    CHECK (guide_code = live_code)
);
