ALTER TABLE parking_lot
    ADD COLUMN source_latitude text,
    ADD COLUMN source_longitude text,
    ADD COLUMN accessible_parking boolean;

CREATE INDEX parking_lot_geography_gist
    ON parking_lot USING gist ((location::public.geography))
    WHERE location IS NOT NULL;

CREATE INDEX import_run_success_revision_idx
    ON import_run (finished_at DESC, id DESC)
    WHERE status = 'SUCCEEDED';
