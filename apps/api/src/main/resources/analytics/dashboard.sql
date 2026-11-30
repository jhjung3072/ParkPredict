WITH events AS MATERIALIZED (
    SELECT e.event_id, e.event_type, e.processed_at, e.occurred_at AT TIME ZONE 'Asia/Seoul' AS local_time,
           CASE e.event_type
             WHEN 'PARKING_SEARCHED' THEN e.payload->>'mode'
             WHEN 'AVAILABILITY_REQUESTED' THEN e.payload->>'action'
             WHEN 'FEE_ESTIMATED' THEN e.payload->>'durationBand'
             WHEN 'RECOMMENDATION_PRESET_CONFIRMED' THEN e.payload->>'preset'
             WHEN 'RECOMMENDATION_EXECUTED' THEN e.payload->>'preset'
             WHEN 'COMPARISON_EXECUTED' THEN e.payload->>'facilityCount'
           END AS pattern,
           CASE WHEN e.event_type = 'RECOMMENDATION_EXECUTED' THEN e.payload->'criteria' END AS criteria,
           CASE WHEN e.event_type = 'RECOMMENDATION_PRESET_CONFIRMED' THEN e.payload->'weights' END AS weights
    FROM interaction_event e
    WHERE e.data_origin = :origin AND e.occurred_at >= :start AND e.occurred_at < :until
      /* event type filter */
      /* event region filter */
), timeline AS MATERIALIZED (
    SELECT event_type, local_day, local_hour, iso_day, count(*) AS count, max(processed_at) AS latest
    FROM (
        SELECT event_type, processed_at, local_time::date AS local_day,
               extract(hour FROM local_time)::int AS local_hour, extract(isodow FROM local_time)::int AS iso_day
        FROM events
    ) bucket
    GROUP BY GROUPING SETS ((), (event_type), (local_day), (local_hour), (iso_day))
), links AS MATERIALIZED (
    SELECT e.event_id, e.event_type, p.id AS facility_id, p.region, p.location IS NOT NULL AS located
    FROM events e JOIN interaction_event_facility f USING (event_id)
    LEFT JOIN interaction_catalog p ON p.id = f.parking_lot_id
    WHERE e.event_type IN ('PARKING_SELECTED', 'COMPARISON_EXECUTED')
      /* facility region filter */
), event_coverage AS (
    SELECT event_id, bool_or(located) AS located,
           count(*) FILTER (WHERE facility_id IS NULL) AS missing_facilities,
           count(*) FILTER (WHERE facility_id IS NOT NULL AND NOT located) AS missing_coordinates,
           count(*) FILTER (WHERE facility_id IS NOT NULL AND region IS NULL) AS unknown_regions
    FROM links GROUP BY event_id
), coverage AS (
    SELECT count(*) AS "referencedEvents",
           count(*) FILTER (WHERE located) AS "locatedEvents",
           coalesce(sum(missing_facilities), 0) AS "missingFacilityReferences",
           coalesce(sum(missing_coordinates), 0) AS "missingCoordinateReferences",
           coalesce(sum(unknown_regions), 0) AS "unknownRegionReferences"
    FROM event_coverage
), summary AS (
    SELECT t.count AS total, t.latest AS "latestProcessedAt", coverage.*
    FROM timeline t CROSS JOIN coverage
    WHERE t.event_type IS NULL AND t.local_day IS NULL AND t.local_hour IS NULL AND t.iso_day IS NULL
), types AS (
    SELECT event_type AS key, count FROM timeline WHERE event_type IS NOT NULL ORDER BY event_type
), daily AS (
    SELECT days.day::date::text AS key, coalesce(t.count, 0) AS count
    FROM generate_series(CAST(:from AS date), CAST(:to AS date), interval '1 day') days(day)
    LEFT JOIN timeline t ON t.local_day = days.day::date ORDER BY days.day
), hours AS (
    SELECT n::text AS key, coalesce(t.count, 0) AS count FROM generate_series(0, 23) n
    LEFT JOIN timeline t ON t.local_hour = n ORDER BY n
), weekdays AS (
    SELECT n::text AS key, coalesce(t.count, 0) AS count FROM generate_series(1, 7) n
    LEFT JOIN timeline t ON t.iso_day = n ORDER BY n
), patterns AS (
    SELECT CASE event_type
        WHEN 'PARKING_SEARCHED' THEN 'search'
        WHEN 'AVAILABILITY_REQUESTED' THEN 'availability'
        WHEN 'FEE_ESTIMATED' THEN 'fee'
        WHEN 'RECOMMENDATION_PRESET_CONFIRMED' THEN 'preset'
        WHEN 'RECOMMENDATION_EXECUTED' THEN 'recommendation'
        WHEN 'COMPARISON_EXECUTED' THEN 'comparison'
    END AS metric, pattern AS key, count(*) AS count
    FROM events WHERE pattern IS NOT NULL GROUP BY event_type, pattern ORDER BY metric, count DESC, key
), criteria AS (
    SELECT criterion AS key, count(*) AS count FROM events e
    CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(e.criteria) = 'array'
        THEN e.criteria ELSE '[]'::jsonb END) a(criterion)
    WHERE event_type = 'RECOMMENDATION_EXECUTED' GROUP BY criterion ORDER BY count DESC, criterion
), weights AS (
    SELECT count(*) AS count, avg((weights->>'distance')::numeric) AS distance,
           avg((weights->>'fee')::numeric) AS fee, avg((weights->>'availability')::numeric) AS availability
    FROM events WHERE weights IS NOT NULL
), popular AS (
    SELECT facility_id, count(*) AS count,
           count(*) FILTER (WHERE event_type = 'PARKING_SELECTED') AS selections,
           count(*) FILTER (WHERE event_type = 'COMPARISON_EXECUTED') AS comparisons
    FROM links WHERE facility_id IS NOT NULL GROUP BY facility_id ORDER BY count DESC, facility_id LIMIT :limit
), facilities AS (
    SELECT p.id::text AS id, p.name, p.region, ST_X(p.location) AS longitude, ST_Y(p.location) AS latitude,
           stats.count, stats.selections, stats.comparisons
    FROM popular stats JOIN interaction_catalog p ON p.id = stats.facility_id ORDER BY stats.count DESC, stats.facility_id
), region_events AS (
    SELECT region, event_id, count(*) AS link_count FROM links WHERE region IS NOT NULL GROUP BY region, event_id
), regions AS (
    SELECT region AS key, sum(link_count)::bigint AS count, count(*) AS "distinctEvents"
    FROM region_events GROUP BY region ORDER BY count DESC, region LIMIT :limit
)
SELECT jsonb_build_object(
    'summary', (SELECT to_jsonb(summary) FROM summary),
    'types', coalesce((SELECT jsonb_agg(types) FROM types), '[]'),
    'daily', (SELECT jsonb_agg(daily) FROM daily),
    'hours', (SELECT jsonb_agg(hours) FROM hours),
    'weekdays', (SELECT jsonb_agg(weekdays) FROM weekdays),
    'patterns', coalesce((SELECT jsonb_agg(patterns) FROM patterns), '[]'),
    'criteria', coalesce((SELECT jsonb_agg(criteria) FROM criteria), '[]'),
    'weights', (SELECT to_jsonb(weights) FROM weights),
    'facilities', coalesce((SELECT jsonb_agg(facilities) FROM facilities), '[]'),
    'regions', coalesce((SELECT jsonb_agg(regions) FROM regions), '[]')
)::text
