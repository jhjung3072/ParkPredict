SELECT version();
SELECT PostGIS_Full_Version();

DO $$
DECLARE
    origin geometry := ST_SetSRID(ST_MakePoint(126.9780, 37.5665), 4326);
    nearby geometry := ST_SetSRID(ST_MakePoint(126.9790, 37.5665), 4326);
    distance_m double precision := ST_Distance(origin::geography, nearby::geography);
BEGIN
    IF current_setting('server_encoding') <> 'UTF8'
        OR ST_GeometryType(origin) <> 'ST_Point'
        OR ST_SRID(origin) <> 4326
        OR distance_m NOT BETWEEN 80 AND 100
        OR NOT ST_DWithin(origin::geography, nearby::geography, 100)
        OR ST_DWithin(origin::geography, nearby::geography, 50) THEN
        RAISE EXCEPTION 'PostgreSQL encoding or PostGIS spatial check failed';
    END IF;
    RAISE NOTICE 'SRID 4326, distance % m, within 100 m and outside 50 m', distance_m;
END;
$$;
