CREATE TABLE parkpredict.ts_parking_mapping (
    parking_lot_id uuid PRIMARY KEY REFERENCES parkpredict.parking_lot(id) ON DELETE CASCADE,
    source_code varchar(64) UNIQUE NOT NULL,
    total_spaces integer NOT NULL CHECK (total_spaces > 0),
    catalog_fingerprint char(32) NOT NULL,
    verified_at timestamptz NOT NULL
);
