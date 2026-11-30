import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";

const [command, seedText, countText, end] = process.argv.slice(2);
const seed = Number(seedText);
const count = Number(countText);
const project = process.env.PARKPREDICT_DEMO_COMPOSE_PROJECT;
const group = "parkpredict-interaction-analytics-v1";
const topic = "parkpredict.interaction-events.v1";
const cwd = new URL("../", import.meta.url);
const lastDay = end && new Date(end + "T00:00:00+09:00");
const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());

if (!["seed", "clean"].includes(command) || !/^\d{1,5}$/.test(seedText) || seed > 65535
  || (project && !/^[a-z0-9][a-z0-9_-]*$/.test(project))
  || (command === "seed" && (!Number.isInteger(count) || count < 1 || count > 100_000
    || !/^20\d{2}-\d{2}-\d{2}$/.test(end) || !Number.isFinite(lastDay?.valueOf()) || end > today
    || new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(lastDay) !== end))
  || (command === "clean" && countText !== undefined)) {
  throw new Error("사용법: pnpm analytics:demo seed <0~65535> <1~100000> <YYYY-MM-DD> | pnpm analytics:demo clean <시드>");
}

const compose = project ? ["compose", "-p", project] : ["compose"];
const prefix = "d1400000-" + seed.toString(16).padStart(4, "0") + "-4000-8000-";
const scope = `data_origin = 'DEMO' AND event_id BETWEEN '${prefix}000000000000'::uuid AND '${prefix}ffffffffffff'::uuid`;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const psql = "exec psql -XAt -v ON_ERROR_STOP=1 -U \"$POSTGRES_USER\" -d \"$POSTGRES_DB\"";
const kafka = (tool, args) => [...compose, "exec", "-T", "-e", "KAFKA_HEAP_OPTS=-Xms32m -Xmx256m", "kafka",
  "/opt/kafka/bin/" + tool, "--bootstrap-server", "kafka:29092", ...args];

function sql(input) {
  return execFileSync("docker", [...compose, "exec", "-T", "postgres", "sh", "-ec", psql],
    { input, encoding: "utf8", cwd, timeout: 25_000 }).trim();
}

function pendingRecords() {
  const output = execFileSync("docker", kafka("kafka-consumer-groups.sh", ["--describe", "--group", group]),
    { encoding: "utf8", cwd, timeout: 25_000 });
  return output.split(/\r?\n/).map(line => line.trim().split(/\s+/))
    .filter(parts => parts[0] === group && parts[1] === topic)
    .some(parts => parts[5] === "-" ? Number(parts[4]) > 0 : Number(parts[5]) > 0);
}

function randomFor(value) {
  let x = value;
  return () => {
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ x >>> 15, 1 | x);
    t ^= t + Math.imul(t ^ t >>> 7, 61 | t);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const types = ["PARKING_SEARCHED", "PARKING_SELECTED", "AVAILABILITY_REQUESTED", "FEE_ESTIMATED",
  "RECOMMENDATION_PRESET_CONFIRMED", "RECOMMENDATION_EXECUTED", "COMPARISON_EXECUTED"];
const modes = ["BASIC", "BOUNDS", "RADIUS"];
const radius = ["UP_TO_500_M", "UP_TO_1_KM", "UP_TO_3_KM", "UP_TO_10_KM"];
const durations = ["UP_TO_30_MIN", "UP_TO_1_HOUR", "UP_TO_2_HOURS", "UP_TO_4_HOURS", "OVER_4_HOURS"];
const presets = ["BALANCED", "DISTANCE", "FEE", "AVAILABILITY", "CUSTOM"];
const fixedWeights = [[30, 30, 40], [100, 0, 0], [0, 100, 0], [0, 0, 100]];

function randomEvent(index, byRegion) {
  const random = randomFor(seed * 100_003 + index);
  const pick = (items) => items[Math.floor(random() * items.length)];
  const eventType = types[index % types.length];
  const day = 1 + Math.floor(random() * 13);
  const hour = pick([7, 8, 9, 10, 11, 12, 12, 13, 14, 17, 17, 18, 18, 19, 20, 22]);
  const at = lastDay.valueOf() - day * 86_400_000 + (hour * 60 + index % 60) * 60_000;
  const occurredAt = new Date(at).toISOString();
  const region = pick(["SEOUL", "SEOUL", "SEOUL", "BUSAN", "GYEONGGI", "INCHEON", ...byRegion.keys()]);
  const pool = byRegion.get(region) ?? byRegion.values().next().value;
  const parkingLotId = pick(pool);
  const targetCount = 2 + Math.floor(random() * 18);
  const mode = pick(modes);
  const [distance, fee, availability] = fixedWeights[index % presets.length]
    ?? [20 + Math.floor(random() * 65), 20 + Math.floor(random() * 50), 10 + Math.floor(random() * 65)];
  const preference = { preset: presets[index % presets.length], weights: { distance, fee, availability } };
  const compared = [...new Set([parkingLotId, pick(pool), pick(pool)])];
  if (compared.length < 2) compared.push(pool.find(id => id !== parkingLotId));

  const payload = {
    PARKING_SEARCHED: { mode, filters: index % 3 ? [] : ["FEE_TYPE"], resultCount: targetCount,
      ...(mode === "RADIUS" ? { radiusBand: pick(radius) } : {}) },
    PARKING_SELECTED: { parkingLotId, source: index % 3 ? "MAP" : "LIST" },
    AVAILABILITY_REQUESTED: { targetCount, action: index % 4 ? "INITIAL" : "REFRESH" },
    FEE_ESTIMATED: { durationBand: pick(durations), targetCount, calculatedCount: targetCount - 1 },
    RECOMMENDATION_PRESET_CONFIRMED: preference,
    RECOMMENDATION_EXECUTED: { ...preference, criteria: index % 3 ? ["DISTANCE", "FEE"] : ["DISTANCE"],
      evaluatedCount: targetCount, rankedCount: targetCount - 2, reviewCount: 1, excludedCount: 1 },
    COMPARISON_EXECUTED: { parkingLotIds: compared, facilityCount: compared.length },
  }[eventType];
  const eventId = prefix + index.toString(16).padStart(12, "0");
  return { eventId, eventType, occurredAt, receivedAt: new Date(Date.parse(occurredAt) + 1000).toISOString(),
    schemaVersion: 1, dataOrigin: "DEMO", payload };
}

async function seedEvents() {
  if (Number(sql(`SELECT count(*) FROM parkpredict.interaction_event WHERE ${scope};`)) !== 0) {
    throw new Error("이 시드에 저장된 합성 기록이 있습니다. 새 시드를 선택하거나 해당 시드를 정리하세요.");
  }
  const rows = sql(`
    SELECT region, id FROM (
      SELECT region, id, row_number() OVER (PARTITION BY region ORDER BY md5(id::text || '${seed}')) AS rank
      FROM parkpredict.interaction_catalog WHERE location IS NOT NULL AND region IS NOT NULL
    ) candidates WHERE rank <= 48 ORDER BY region, rank;`);
  const all = Map.groupBy(rows.split(/\r?\n/).filter(Boolean).map(line => line.split("|")), ([region]) => region);
  const byRegion = new Map([...all].filter(([, entries]) => entries.length > 1).map(([region, entries]) => [region, entries.map(([, id]) => id)]));
  if (!byRegion.size) throw new Error("좌표와 시도가 확인된 카탈로그가 필요합니다.");
  const producer = spawn("docker", kafka("kafka-console-producer.sh", ["--topic", topic, "--reader-property", "parse.key=true",
    "--command-property", "acks=all", "--command-property", "enable.idempotence=true"]), { cwd, stdio: ["pipe", "ignore", "inherit"] });
  producer.stdin.on("error", () => {});
  const completed = once(producer, "close");
  for (let index = 0; index < count; index++) {
    const event = randomEvent(index, byRegion);
    const line = event.eventId + "\t" + JSON.stringify(event) + "\n";
    if (!producer.stdin.write(line)) {
      const closed = await Promise.race([once(producer.stdin, "drain").then(() => false), completed.then(() => true)]);
      if (closed) throw new Error("Kafka 콘솔 생산자가 입력을 마치기 전에 종료되었습니다.");
    }
  }
  producer.stdin.end();
  const [status] = await completed;
  if (status !== 0) throw new Error("Kafka 발행에 실패했습니다.");
  for (let attempt = 0; attempt < 600; attempt++) {
    const rows = Number(sql(`SELECT count(*) FROM parkpredict.interaction_event WHERE ${scope};`));
    if (rows === count) {
      console.log(JSON.stringify({ seed, published: count, stored: rows, origin: "DEMO" }));
      return;
    }
    if (attempt % 10 === 0) console.log(`PostgreSQL 저장 확인 ${rows}/${count}`);
    await sleep(1000);
  }
  throw new Error("요청한 합성 데이터의 DB 저장을 확인하지 못했습니다.");
}

if (command === "seed") await seedEvents();
else {
  if (pendingRecords()) throw new Error("소비가 끝난 뒤 정리를 다시 실행하세요.");
  const removed = sql(`WITH removed AS (DELETE FROM parkpredict.interaction_event WHERE ${scope} RETURNING 1)
    SELECT count(*) FROM removed;`);
  console.log(JSON.stringify({ seed, removed: Number(removed), origin: "DEMO" }));
}
