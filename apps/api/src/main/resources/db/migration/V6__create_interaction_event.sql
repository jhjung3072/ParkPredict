CREATE TABLE interaction_event (
    event_id uuid PRIMARY KEY,
    event_type varchar(40) NOT NULL CHECK (event_type IN (
        'PARKING_SEARCHED', 'PARKING_SELECTED', 'AVAILABILITY_REQUESTED', 'FEE_ESTIMATED',
        'RECOMMENDATION_EXECUTED', 'RECOMMENDATION_PRESET_CONFIRMED', 'COMPARISON_EXECUTED'
    )),
    schema_version integer NOT NULL CHECK (schema_version > 0),
    occurred_at timestamptz NOT NULL,
    received_at timestamptz NOT NULL,
    processed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    source_topic varchar(249) NOT NULL,
    source_partition integer NOT NULL CHECK (source_partition >= 0),
    source_offset bigint NOT NULL CHECK (source_offset >= 0)
);

CREATE INDEX interaction_event_type_time_idx ON interaction_event (event_type, occurred_at DESC);
CREATE INDEX interaction_event_processed_at_idx ON interaction_event (processed_at DESC);
