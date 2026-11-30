import { execFile, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { promisify } from "node:util";

const project = "parkpredict-step13";
const origin = process.env.PARKPREDICT_STEP13_API ?? "http://127.0.0.1:18081";
const peer = process.env.PARKPREDICT_STEP13_PEER_API;
const label = process.argv[2] ?? "one-consumer";
const rounds = Number(process.argv[3] ?? 3);
const group = "parkpredict-interaction-analytics-v1";
const size = 1000;
const duplicates = 120;
const workers = 6;
const exec = promisify(execFile);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

if (process.env.PARKPREDICT_STEP13_PROJECT !== project
  || !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || !/^[a-z0-9-]+$/.test(label)
  || (peer && (!/^http:\/\/127\.0\.0\.1:\d+$/.test(peer) || peer === origin))
  || !Number.isInteger(rounds) || rounds < 1 || rounds > 10) {
  throw new Error("격리된 STEP 13 스택, 로컬 API, 측정 이름 및 반복 수를 확인하세요.");
}

function lag() {
  return exec("docker", ["exec", "-e", "KAFKA_HEAP_OPTS=-Xms32m -Xmx192m", `${project}-kafka-1`,
    "/opt/kafka/bin/kafka-consumer-groups.sh", "--bootstrap-server", "kafka:29092", "--describe", "--group", group],
    { timeout: 25_000 })
    .then(({ stdout }) => stdout.split(/\r?\n/).map(line => line.trim().split(/\s+/))
      .filter(fields => fields[0] === group && fields[1] === "parkpredict.interaction-events.v1")
      .map(fields => ({ partition: +fields[2], current: fields[3], latest: +fields[4],
        lag: fields[5] === "-" ? +fields[4] : +fields[5] })));
}

async function metric(name, tag, targetOrigin = origin) {
  const target = new URL("/actuator/metrics/parkpredict.analytics." + name, targetOrigin);
  if (tag) target.searchParams.set("tag", tag);
  const response = await fetch(target, { signal: AbortSignal.timeout(4000) });
  if (response.status === 404) return { COUNT: 0, TOTAL_TIME: 0 };
  if (!response.ok) throw new Error("Metric read failed: " + response.status);
  return Object.fromEntries((await response.json()).measurements.map(value => [value.statistic, value.value]));
}

async function consumeMetric(name, tag) {
  const samples = await Promise.all((peer ? [origin, peer] : [origin]).map(host => metric(name, tag, host)));
  return {
    COUNT: samples.reduce((total, sample) => total + (sample.COUNT ?? 0), 0),
    TOTAL_TIME: samples.reduce((total, sample) => total + (sample.TOTAL_TIME ?? 0), 0),
  };
}

function stored(prefix) {
  const sql = `SELECT count(*), coalesce(percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM processed_at - occurred_at) * 1000),0),
    coalesce(percentile_cont(0.95) WITHIN GROUP (ORDER BY extract(epoch FROM processed_at - occurred_at) * 1000),0)
    FROM parkpredict.interaction_event WHERE event_id BETWEEN '${prefix}-0000-0000-0000-000000000000'::uuid AND '${prefix}-ffff-ffff-ffff-ffffffffffff'::uuid`;
  const [rows, p50, p95] = execFileSync("docker", ["exec", `${project}-postgres-1`,
    "psql", "-XAt", "-U", "parkpredict", "-d", "parkpredict", "-c", sql], { encoding: "utf8", timeout: 8000 }).trim().split("|").map(Number);
  return { rows, p50, p95 };
}

function percentile(samples, fraction) {
  return [...samples].sort((a, b) => a - b)[Math.max(0, Math.ceil(samples.length * fraction) - 1)];
}

async function measure() {
  const prefix = randomUUID().slice(0, 8);
  const bodies = new Map();
  const input = Array.from({ length: size }, (_, index) => index).concat(Array.from({ length: duplicates }, (_, index) => index));
  const [publishBefore, consumeBefore, duplicatesBefore, lagBefore] = await Promise.all([
    metric("publish.duration", "outcome:ACCEPTED"), consumeMetric("consume.duration"), consumeMetric("consume", "outcome:DUPLICATE"), lag(),
  ]);
  const outcomes = [];
  let cursor = 0;
  const started = performance.now();
  const midLag = lag();
  await Promise.all(Array.from({ length: workers }, async () => {
    while (cursor < input.length) {
      const index = input[cursor++];
      if (!bodies.has(index)) bodies.set(index, JSON.stringify({
        eventId: `${prefix}-0000-4000-8000-${String(index).padStart(12, "0")}`,
        eventType: "PARKING_SEARCHED", schemaVersion: 1, occurredAt: new Date().toISOString(),
        payload: { mode: "BASIC", filters: [], resultCount: (index % 20) + 1 },
      }));
      const at = performance.now();
      const response = await fetch(origin + "/api/v1/analytics/events", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: bodies.get(index), signal: AbortSignal.timeout(4500) });
      await response.arrayBuffer();
      outcomes.push({ ms: performance.now() - at, status: response.status });
    }
  }));
  const publishedMs = performance.now() - started;
  let db = stored(prefix);
  for (let i = 0; db.rows < size && i < 50; i++) {
    await sleep(100);
    db = stored(prefix);
  }
  const storedMs = performance.now() - started;
  let consumer = await consumeMetric("consume.duration");
  for (let i = 0; consumer.COUNT - consumeBefore.COUNT < input.length && i < 50; i++) {
    await sleep(100);
    consumer = await consumeMetric("consume.duration");
  }
  const [publishAfter, consumeAfter, duplicatesAfter, lagAfter] = await Promise.all([
    metric("publish.duration", "outcome:ACCEPTED"), consumeMetric("consume.duration"), consumeMetric("consume", "outcome:DUPLICATE"), lag(),
  ]);
  const average = (before, after) => (after.TOTAL_TIME - before.TOTAL_TIME) * 1000 / (after.COUNT - before.COUNT);
  const samples = outcomes.filter(item => item.status === 202).map(item => item.ms);
  return { prefix, acknowledged: samples.length, failed: outcomes.length - samples.length,
    httpMs: { p50: percentile(samples, .5), p95: percentile(samples, .95) },
    producerAckMeanMs: average(publishBefore, publishAfter), consumerCommitMeanMs: average(consumeBefore, consumeAfter),
    duplicates: duplicatesAfter.COUNT - duplicatesBefore.COUNT, consumed: consumeAfter.COUNT - consumeBefore.COUNT,
    uniqueStored: db.rows, occurredToDbMs: { p50: db.p50, p95: db.p95 },
    publishedMs, storedMs, uniquePerSecond: db.rows * 1000 / storedMs, lagBefore, lagDuring: await midLag, lagAfter };
}

const measurements = [];
for (let round = 0; round < rounds; round++) {
  const run = await measure();
  measurements.push(run);
  console.log(JSON.stringify(run));
}
const dir = new URL("../.portfolio-local/benchmarks/", import.meta.url);
await mkdir(dir, { recursive: true });
await writeFile(new URL(`step-13-${label}.json`, dir), JSON.stringify({ label, size, duplicates, workers, measurements }, null, 2));
if (measurements.some(run => run.failed || run.uniqueStored !== size || run.duplicates !== duplicates)) process.exitCode = 1;
