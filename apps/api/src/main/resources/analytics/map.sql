WITH point_counts AS (
    SELECT p.id, p.name, p.region, p.location, count(*) AS count,
           count(*) FILTER (WHERE e.event_type = 'PARKING_SELECTED') AS selections,
           count(*) FILTER (WHERE e.event_type = 'COMPARISON_EXECUTED') AS comparisons
    FROM interaction_catalog p JOIN interaction_event_facility f ON f.parking_lot_id = p.id
    JOIN interaction_event e ON e.event_id = f.event_id
    WHERE p.location && ST_MakeEnvelope(:west, :south, :east, :north, 4326)
      AND e.data_origin = :origin AND e.occurred_at >= :start AND e.occurred_at < :until
      AND (CAST(:region AS text) IS NULL OR p.region = :region)
      AND (CAST(:type AS text) IS NULL OR e.event_type = :type)
    GROUP BY p.id, p.name, p.region, p.location
), cells AS (
    SELECT CASE WHEN :detail THEN id::text END AS id, CASE WHEN :detail THEN name END AS name,
           CASE WHEN :detail THEN location ELSE ST_SnapToGrid(location, :size, :size) END AS cell,
           ST_X(location) AS lon, ST_Y(location) AS lat, count, selections, comparisons, region
    FROM point_counts
)
SELECT coalesce(id, ST_X(cell)::text || ':' || ST_Y(cell)::text) AS key, id, name,
       CASE WHEN count(DISTINCT region) = 1 AND count(region) = count(*) THEN min(region) END AS region,
       round(avg(lon)::numeric, 6)::double precision AS longitude, round(avg(lat)::numeric, 6)::double precision AS latitude,
       sum(count)::bigint AS count, sum(selections)::bigint AS selections, sum(comparisons)::bigint AS comparisons,
       count(*) AS facilities
FROM cells GROUP BY id, name, cell ORDER BY count DESC, key LIMIT 401
