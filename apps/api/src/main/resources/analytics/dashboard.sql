WITH events AS MATERIALIZED (
    SELECT e.event_id, e.event_type, e.processed_at, e.payload,
           e.occurred_at AT TIME ZONE 'Asia/Seoul' AS local_time
    FROM interaction_event e
    WHERE e.data_origin = :origin AND e.occurred_at >= :start AND e.occurred_at < :until
      AND (CAST(:type AS text) IS NULL OR e.event_type = :type)
      AND (CAST(:region AS text) IS NULL OR EXISTS (
          SELECT 1 FROM interaction_event_facility f JOIN interaction_catalog p ON p.id = f.parking_lot_id
          WHERE f.event_id = e.event_id AND p.region = :region
      ))
), links AS MATERIALIZED (
    SELECT e.event_id, e.event_type, f.parking_lot_id, p.id, p.name, p.region, p.location
    FROM events e JOIN interaction_event_facility f USING (event_id)
    LEFT JOIN interaction_catalog p ON p.id = f.parking_lot_id
    WHERE CAST(:region AS text) IS NULL OR p.region = :region
), groups AS (
    SELECT (SELECT count(*) FROM events) AS total,
           count(DISTINCT event_id) AS "referencedEvents",
           count(DISTINCT event_id) FILTER (WHERE location IS NOT NULL) AS "locatedEvents",
           count(*) FILTER (WHERE id IS NULL) AS "missingFacilityReferences",
           count(*) FILTER (WHERE id IS NOT NULL AND location IS NULL) AS "missingCoordinateReferences",
           count(*) FILTER (WHERE id IS NOT NULL AND region IS NULL) AS "unknownRegionReferences",
           (SELECT max(processed_at) FROM events) AS "latestProcessedAt"
    FROM links
), types AS (
    SELECT event_type AS key, count(*) AS count FROM events GROUP BY event_type ORDER BY event_type
), daily_counts AS (
    SELECT local_time::date AS day, count(*) AS count FROM events GROUP BY 1
), daily AS (
    SELECT days.day::date::text AS key, coalesce(daily_counts.count, 0) AS count
    FROM generate_series(CAST(:from AS date), CAST(:to AS date), interval '1 day') days(day)
    LEFT JOIN daily_counts ON daily_counts.day = days.day::date ORDER BY days.day
), hours AS (
    SELECT n::text AS key, coalesce(counts.count, 0) AS count FROM generate_series(0, 23) n
    LEFT JOIN (SELECT extract(hour FROM local_time)::int AS bucket, count(*) FROM events GROUP BY 1) counts ON counts.bucket = n
    ORDER BY n
), weekdays AS (
    SELECT n::text AS key, coalesce(counts.count, 0) AS count FROM generate_series(1, 7) n
    LEFT JOIN (SELECT extract(isodow FROM local_time)::int AS bucket, count(*) FROM events GROUP BY 1) counts ON counts.bucket = n
    ORDER BY n
), patterns AS (
    SELECT metric, key, count(*) AS count
    FROM events e CROSS JOIN LATERAL (VALUES
        ('search', CASE WHEN event_type = 'PARKING_SEARCHED' THEN payload->>'mode' END),
        ('availability', CASE WHEN event_type = 'AVAILABILITY_REQUESTED' THEN payload->>'action' END),
        ('fee', CASE WHEN event_type = 'FEE_ESTIMATED' THEN payload->>'durationBand' END),
        ('preset', CASE WHEN event_type = 'RECOMMENDATION_PRESET_CONFIRMED' THEN payload->>'preset' END),
        ('recommendation', CASE WHEN event_type = 'RECOMMENDATION_EXECUTED' THEN payload->>'preset' END),
        ('comparison', CASE WHEN event_type = 'COMPARISON_EXECUTED' THEN payload->>'facilityCount' END)
    ) v(metric, key)
    WHERE key IS NOT NULL GROUP BY metric, key ORDER BY metric, count DESC, key
), criteria AS (
    SELECT criterion AS key, count(*) AS count FROM events e
    CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(payload->'criteria') = 'array'
        THEN payload->'criteria' ELSE '[]'::jsonb END) a(criterion)
    WHERE event_type = 'RECOMMENDATION_EXECUTED' GROUP BY criterion ORDER BY count DESC, criterion
), weights AS (
    SELECT count(*) AS count, avg((payload->'weights'->>'distance')::numeric) AS distance,
           avg((payload->'weights'->>'fee')::numeric) AS fee, avg((payload->'weights'->>'availability')::numeric) AS availability
    FROM events WHERE event_type = 'RECOMMENDATION_PRESET_CONFIRMED' AND jsonb_exists(payload, 'weights')
), facilities AS (
    SELECT id::text AS id, name, region, ST_X(location) AS longitude, ST_Y(location) AS latitude, count(*) AS count,
           count(*) FILTER (WHERE event_type = 'PARKING_SELECTED') AS selections,
           count(*) FILTER (WHERE event_type = 'COMPARISON_EXECUTED') AS comparisons
    FROM links WHERE id IS NOT NULL GROUP BY id, name, region, location ORDER BY count DESC, id LIMIT :limit
), regions AS (
    SELECT region AS key, count(*) AS count, count(DISTINCT event_id) AS "distinctEvents"
    FROM links WHERE region IS NOT NULL GROUP BY region ORDER BY count DESC, region LIMIT :limit
)
SELECT jsonb_build_object(
    'summary', (SELECT to_jsonb(groups) FROM groups),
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
