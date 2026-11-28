CREATE TABLE parking_source (
    source_code text PRIMARY KEY CHECK (btrim(source_code) <> ''),
    dataset_id text NOT NULL UNIQUE CHECK (btrim(dataset_id) <> ''),
    display_name text NOT NULL CHECK (btrim(display_name) <> '')
);

INSERT INTO parking_source (source_code, dataset_id, display_name)
VALUES ('kr-standard-15012896', '15012896', '전국주차장정보표준데이터');

CREATE TABLE parking_lot (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_code text NOT NULL REFERENCES parking_source ON DELETE RESTRICT,
    external_id text NOT NULL CHECK (btrim(external_id) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    road_address text CHECK (btrim(road_address) <> ''),
    lot_address text CHECK (btrim(lot_address) <> ''),
    ownership text CHECK (ownership IN ('PUBLIC', 'PRIVATE')),
    lot_type text CHECK (lot_type IN ('ON_STREET', 'OFF_STREET', 'ATTACHED')),
    total_spaces integer CHECK (total_spaces >= 0),
    location public.geometry(Point, 4326),
    location_status text NOT NULL CHECK (location_status IN ('VALID', 'MISSING', 'INVALID', 'UNVERIFIED_CRS')),
    fee_type text CHECK (fee_type IN ('FREE', 'PAID', 'MIXED')),
    operating_hours jsonb CHECK (jsonb_typeof(operating_hours) = 'object'),
    fee_terms jsonb CHECK (jsonb_typeof(fee_terms) = 'object'),
    manager_name text CHECK (btrim(manager_name) <> ''),
    provider_code text CHECK (btrim(provider_code) <> ''),
    provider_name text CHECK (btrim(provider_name) <> ''),
    reference_date date,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (source_code, external_id),
    CHECK ((location_status = 'VALID') = (location IS NOT NULL)),
    CHECK (location IS NULL OR (
        NOT ST_IsEmpty(location)
        AND ST_X(location) BETWEEN -180 AND 180
        AND ST_Y(location) BETWEEN -90 AND 90
        AND (ST_X(location) <> 0 OR ST_Y(location) <> 0)
    ))
);

CREATE INDEX parking_lot_location_gist ON parking_lot USING gist (location);

CREATE TABLE import_run (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_code text NOT NULL REFERENCES parking_source ON DELETE RESTRICT,
    status text NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING', 'SUCCEEDED', 'FAILED', 'INTERRUPTED')),
    started_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at timestamptz,
    received_count bigint NOT NULL DEFAULT 0 CHECK (received_count >= 0),
    inserted_count bigint NOT NULL DEFAULT 0 CHECK (inserted_count >= 0),
    updated_count bigint NOT NULL DEFAULT 0 CHECK (updated_count >= 0),
    unchanged_count bigint NOT NULL DEFAULT 0 CHECK (unchanged_count >= 0),
    duplicate_count bigint NOT NULL DEFAULT 0 CHECK (duplicate_count >= 0),
    review_count bigint NOT NULL DEFAULT 0 CHECK (review_count >= 0),
    failed_page_count bigint NOT NULL DEFAULT 0 CHECK (failed_page_count >= 0),
    reason_code text CHECK (reason_code IN (
        'SOURCE_AUTH', 'SOURCE_LIMIT', 'SOURCE_TIMEOUT', 'SOURCE_RESPONSE',
        'INCOMPLETE_SOURCE', 'DATABASE', 'INTERRUPTED'
    )),
    CHECK ((status = 'RUNNING') = (finished_at IS NULL)),
    CHECK (finished_at >= started_at),
    CHECK ((status IN ('FAILED', 'INTERRUPTED')) = (reason_code IS NOT NULL)),
    CHECK (status <> 'SUCCEEDED' OR (
        failed_page_count = 0
        AND received_count = inserted_count + updated_count + unchanged_count + duplicate_count + review_count
    )),
    CHECK (status = 'SUCCEEDED' OR (inserted_count = 0 AND updated_count = 0))
);

CREATE INDEX import_run_source_started_idx ON import_run (source_code, started_at DESC);
