package com.parkpredict.api.parking;

import java.sql.Connection;
import java.sql.SQLException;

/**
 * 검증이 완료된 임시 자료를 Import 세션의 최종 트랜잭션에서 게시한다.
 */
public final class ParkingCatalogPublisher {
    public Counts publish(Connection session, String sourceCode) throws SQLException {
        try (var statement = session.prepareStatement("""
            WITH ranked AS (
                SELECT *, dense_rank() OVER (
                    PARTITION BY external_id ORDER BY (payload->>'reference_date') DESC NULLS LAST
                ) AS version_rank
                FROM pg_temp.parking_import_stage
                WHERE payload IS NOT NULL
            ), latest AS (
                SELECT external_id, min(ordinal) AS ordinal, count(*) AS copies,
                       count(DISTINCT payload) AS variants
                FROM ranked WHERE version_rank = 1
                GROUP BY external_id
            ), candidates AS (
                SELECT stage.external_id, stage.payload, latest.copies
                FROM latest JOIN ranked stage USING (ordinal)
                WHERE latest.variants = 1
            ), compared AS (
                SELECT candidate.*, lot.id AS existing_id, lot.reference_date AS existing_date,
                       lot.location_status AS existing_location_status,
                       (candidate.payload->>'reference_date')::date AS incoming_date,
                       jsonb_strip_nulls(
                           (to_jsonb(lot) - ARRAY['id','source_code','external_id','location','created_at','updated_at'])
                           || jsonb_build_object('longitude', ST_X(lot.location), 'latitude', ST_Y(lot.location))
                       ) AS existing_payload
                FROM candidates candidate
                LEFT JOIN parkpredict.parking_lot lot
                    ON lot.source_code = ? AND lot.external_id = candidate.external_id
            ), classified AS (
                SELECT *, CASE
                    WHEN existing_id IS NULL THEN 'INSERT'
                    WHEN incoming_date IS NOT NULL AND (existing_date IS NULL OR incoming_date > existing_date)
                        THEN 'UPDATE'
                    WHEN incoming_date IS NOT DISTINCT FROM existing_date AND payload = existing_payload
                        THEN 'UNCHANGED'
                    WHEN incoming_date IS NOT DISTINCT FROM existing_date
                         AND payload - ARRAY['location_status','latitude','longitude','source_latitude','source_longitude',
                                             'accessible_parking']
                             = existing_payload - ARRAY['location_status','latitude','longitude','source_latitude',
                                                        'source_longitude','accessible_parking']
                         AND (existing_payload->'source_latitude' IS NULL OR payload->'source_latitude' = existing_payload->'source_latitude')
                         AND (existing_payload->'source_longitude' IS NULL OR payload->'source_longitude' = existing_payload->'source_longitude')
                         AND (existing_payload->'accessible_parking' IS NULL OR payload->'accessible_parking' = existing_payload->'accessible_parking')
                         AND (
                             (existing_location_status = 'UNVERIFIED_CRS' AND payload->>'location_status' = 'VALID')
                             OR (payload->'location_status' = existing_payload->'location_status'
                                 AND payload->'latitude' IS NOT DISTINCT FROM existing_payload->'latitude'
                                 AND payload->'longitude' IS NOT DISTINCT FROM existing_payload->'longitude')
                         )
                        THEN 'UPDATE'
                    WHEN incoming_date IS NOT DISTINCT FROM existing_date THEN 'REVIEW'
                    ELSE 'UNCHANGED'
                END AS action
                FROM compared
            ), written AS (
                INSERT INTO parkpredict.parking_lot AS target (
                    source_code, external_id, name, road_address, lot_address, ownership, lot_type,
                    total_spaces, location, location_status, fee_type, operating_hours, fee_terms,
                    manager_name, provider_code, provider_name, reference_date,
                    source_latitude, source_longitude, accessible_parking
                )
                SELECT ?, candidate.external_id, normalized.name, normalized.road_address, normalized.lot_address,
                       normalized.ownership, normalized.lot_type, normalized.total_spaces,
                       CASE WHEN normalized.location_status = 'VALID'
                            THEN ST_SetSRID(ST_MakePoint(normalized.longitude, normalized.latitude), 4326) END,
                       normalized.location_status, normalized.fee_type, normalized.operating_hours, normalized.fee_terms,
                       normalized.manager_name, normalized.provider_code, normalized.provider_name, normalized.reference_date,
                       normalized.source_latitude, normalized.source_longitude, normalized.accessible_parking
                FROM classified candidate
                CROSS JOIN LATERAL jsonb_to_record(candidate.payload) AS normalized (
                    name text, road_address text, lot_address text, ownership text, lot_type text,
                    total_spaces integer, longitude double precision, latitude double precision,
                    location_status text, fee_type text, operating_hours jsonb, fee_terms jsonb,
                    manager_name text, provider_code text, provider_name text, reference_date date,
                    source_latitude text, source_longitude text, accessible_parking boolean
                )
                WHERE candidate.action IN ('INSERT', 'UPDATE')
                ON CONFLICT (source_code, external_id) DO UPDATE SET
                    name = EXCLUDED.name, road_address = EXCLUDED.road_address, lot_address = EXCLUDED.lot_address,
                    ownership = EXCLUDED.ownership, lot_type = EXCLUDED.lot_type, total_spaces = EXCLUDED.total_spaces,
                    location = EXCLUDED.location, location_status = EXCLUDED.location_status, fee_type = EXCLUDED.fee_type,
                    operating_hours = EXCLUDED.operating_hours, fee_terms = EXCLUDED.fee_terms,
                    manager_name = EXCLUDED.manager_name, provider_code = EXCLUDED.provider_code,
                    provider_name = EXCLUDED.provider_name, reference_date = EXCLUDED.reference_date,
                    source_latitude = EXCLUDED.source_latitude, source_longitude = EXCLUDED.source_longitude,
                    accessible_parking = EXCLUDED.accessible_parking,
                    updated_at = CURRENT_TIMESTAMP
                RETURNING 1
            )
            SELECT count(*) FILTER (WHERE action = 'INSERT') AS inserted,
                   count(*) FILTER (WHERE action = 'UPDATE') AS updated,
                   count(*) FILTER (WHERE action = 'UNCHANGED')
                       + (SELECT count(*) FROM ranked WHERE version_rank > 1) AS unchanged,
                   coalesce(sum(copies - 1), 0) AS duplicates,
                   count(*) FILTER (WHERE action = 'REVIEW')
                       + (SELECT count(*) FROM pg_temp.parking_import_stage WHERE payload IS NULL)
                       + (SELECT coalesce(sum(copies), 0) FROM latest WHERE variants > 1) AS reviewed,
                   (SELECT count(*) FROM written) AS written
            FROM classified
            """)) {
            statement.setString(1, sourceCode);
            statement.setString(2, sourceCode);
            try (var rows = statement.executeQuery()) {
                rows.next();
                var inserted = rows.getLong("inserted");
                var updated = rows.getLong("updated");
                if (rows.getLong("written") != inserted + updated) throw new SQLException("Unexpected publication count");
                return new Counts(inserted, updated, rows.getLong("unchanged"), rows.getLong("duplicates"),
                    rows.getLong("reviewed"));
            }
        }
    }

    public record Counts(long inserted, long updated, long unchanged, long duplicates, long reviewed) {
        public static final Counts EMPTY = new Counts(0, 0, 0, 0, 0);
    }
}
