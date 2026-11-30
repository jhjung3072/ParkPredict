import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const project = "parkpredict-step14-postgres-1";
const origin = "http://127.0.0.1:18084";
const db = sql => execFileSync("docker", ["exec", "-i", "-e", "PGOPTIONS=--search_path=parkpredict,public",
  project, "psql", "-qXAt", "-v", "ON_ERROR_STOP=1", "-U", "parkpredict", "-d", "parkpredict"],
  { input: sql, encoding: "utf8", timeout: 80_000, maxBuffer: 12_000_000 }).trim();
const sqlDirectory = process.env.PARKPREDICT_BENCHMARK_SQL_DIR ?? "apps/api/src/main/resources/analytics";
const dashboard = readFileSync(join(sqlDirectory, "dashboard.sql"), "utf8");
const map = readFileSync(join(sqlDirectory, "map.sql"), "utf8");
const label = process.argv[2];
const scales = process.argv.slice(3).length ? process.argv.slice(3).map(Number) : [1000, 10000, 100000];
if (!/^[a-z][a-z0-9-]{0,31}$/.test(label ?? "") || scales.some(size => ![1000, 10000, 100000].includes(size))) throw new Error("Usage: node scripts/benchmark-exploration.mjs <label> [1000|10000|100000]");
if (process.env.PARKPREDICT_BENCHMARK_PROJECT !== "parkpredict-step14" || db("SELECT count(*) FROM parking_lot;") < 500) throw new Error("Prepare the isolated benchmarking stack and set PARKPREDICT_BENCHMARK_PROJECT");

const deleteFixtures = `
  DELETE FROM interaction_event WHERE data_origin = 'DEMO' AND source_topic = 'step14-isolated-sql-fixture'
    AND event_id BETWEEN 'd1400000-ffff-4000-8000-000000000000'::uuid AND 'd1400000-ffff-4000-8000-ffffffffffff'::uuid;
`;

if (label === "cleanup") {
  db(deleteFixtures);
  console.log("격리된 SQL 측정 합성 이벤트를 정리했습니다.");
  process.exit(0);
}

function fill(size) {
  const unrelated = db(`SELECT count(*) FROM interaction_event WHERE data_origin = 'DEMO'
    AND occurred_at >= '2026-11-17 00:00:00+09'::timestamptz AND occurred_at < '2026-12-01 00:00:00+09'::timestamptz
    AND source_topic <> 'step14-isolated-sql-fixture';`);
  if (Number(unrelated) !== 0) throw new Error("The isolated fixture date range contains unrelated demo records");
  db(`
  BEGIN;
  ${deleteFixtures}
  WITH candidates AS (
      SELECT ARRAY(SELECT id FROM interaction_catalog WHERE location IS NOT NULL AND region IS NOT NULL ORDER BY md5(id::text) LIMIT 800) AS ids
  ), fixture AS (
      SELECT n, ids[1 + (n * 13) % cardinality(ids)] AS a, ids[1 + (n * 13 + 7) % cardinality(ids)] AS b,
           '2026-11-17 00:00:00+09'::timestamptz + (n % 13) * interval '1 day' + (n % 23) * interval '1 hour' AS at
      FROM generate_series(1, ${size}) n CROSS JOIN candidates
  )
  INSERT INTO interaction_event(event_id, event_type, schema_version, occurred_at, received_at, payload, source_topic, source_partition, source_offset, data_origin)
  SELECT ('d1400000-ffff-4000-8000-' || lpad(to_hex(n),12,'0'))::uuid,
      (ARRAY['PARKING_SEARCHED','PARKING_SELECTED','AVAILABILITY_REQUESTED','FEE_ESTIMATED','RECOMMENDATION_PRESET_CONFIRMED','RECOMMENDATION_EXECUTED','COMPARISON_EXECUTED'])[1+n%7],
      1, at, at, CASE n%7
      WHEN 0 THEN '{"mode":"BASIC","filters":[],"resultCount":18}'::jsonb
      WHEN 1 THEN jsonb_build_object('parkingLotId',a,'source','LIST')
      WHEN 2 THEN '{"targetCount":12,"action":"INITIAL"}'
      WHEN 3 THEN '{"durationBand":"UP_TO_1_HOUR","targetCount":12,"calculatedCount":10}'
      WHEN 4 THEN '{"preset":"BALANCED","weights":{"distance":30,"fee":30,"availability":40}}'
      WHEN 5 THEN '{"preset":"BALANCED","weights":{"distance":30,"fee":30,"availability":40},"criteria":["DISTANCE","FEE"],"evaluatedCount":6,"rankedCount":4,"reviewCount":1,"excludedCount":1}'
      ELSE jsonb_build_object('parkingLotIds',jsonb_build_array(a,b),'facilityCount',2) END,
      'step14-isolated-sql-fixture', 0, n, 'DEMO' FROM fixture;
  INSERT INTO interaction_event_facility SELECT e.event_id, f.id FROM interaction_event e
    CROSS JOIN LATERAL interaction_facility_ids(e.event_type,e.payload) f(id)
    WHERE e.source_topic = 'step14-isolated-sql-fixture' AND e.data_origin = 'DEMO'
      AND e.event_id BETWEEN 'd1400000-ffff-4000-8000-000000000000'::uuid AND 'd1400000-ffff-4000-8000-ffffffffffff'::uuid
      AND e.event_type IN ('PARKING_SELECTED','COMPARISON_EXECUTED');
  COMMIT;
  ANALYZE interaction_event;
  ANALYZE interaction_event_facility;
  ANALYZE parking_lot;
  `);
}

const substitutions = { origin: "'DEMO'", from: "'2026-11-17'", to: "'2026-11-30'", type: "NULL", region: "NULL",
  start: "'2026-11-17T00:00:00+09:00'", until: "'2026-12-01T00:00:00+09:00'", limit: 12,
  detail: "false", size: 0.035, west: 126.82, south: 37.41, east: 127.17, north: 37.70 };
function plan(template) {
  const sql = template.replace(/(?<!:):([a-z]+)\b/g, (_, name) => String(substitutions[name]));
  return JSON.parse(db("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) " + sql + ";"))[0];
}

const prefix = "/api/v1/analytics/";
const query = "?origin=DEMO&from=2026-11-17&to=2026-11-30";
const metrics = async (name, params, size) => {
  const samples = [];
  let bytes = 0;
  for (let run = 0; run < 25; run++) {
    const at = performance.now();
    const response = await fetch(origin + prefix + name + query + params, { signal: AbortSignal.timeout(8000) });
    const body = await response.text();
    if (!response.ok) throw new Error(name + ": " + response.status);
    if (run === 0 && name === "dashboard" && JSON.parse(body).report?.summary?.total !== size) {
      throw new Error("The API is not reading the expected benchmark fixture");
    }
    bytes = Buffer.byteLength(body);
    if (run >= 5) samples.push(performance.now() - at);
  }
  const sorted = samples.toSorted((a,b) => a-b);
  return { p50: (sorted[9] + sorted[10]) / 2, p95: sorted[18], bytes, samples };
};

const result = [];
for (const size of scales) {
  fill(size);
  const observation = { size, dashboard: await metrics("dashboard", "", size),
    map: await metrics("map", "&west=126.82&south=37.41&east=127.17&north=37.70&zoom=10", size),
    plans: { dashboard: plan(dashboard), map: plan(map) } };
  console.log(JSON.stringify({ size, dashboardP50: observation.dashboard.p50, dashboardP95: observation.dashboard.p95,
    dashboardBytes: observation.dashboard.bytes, mapP50: observation.map.p50, mapP95: observation.map.p95, mapBytes: observation.map.bytes,
    sql: Object.fromEntries(Object.entries(observation.plans).map(([k,v]) => [k, v["Execution Time"]])) }));
  result.push(observation);
}
const output = new URL("../.portfolio-local/benchmarks/", import.meta.url);
mkdirSync(output, { recursive: true });
writeFileSync(new URL("step-15-" + label + ".json", output), JSON.stringify(result, null, 2));
