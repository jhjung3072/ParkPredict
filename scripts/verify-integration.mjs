import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { closeSync, copyFileSync, mkdtempSync, openSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout } from "node:timers/promises";

const origin = "http://127.0.0.1:28080";
const project = "parkpredict-integration-" + randomUUID().slice(0, 12);
const temp = mkdtempSync(join(tmpdir(), "parkpredict-integration-"));
const jar = join(temp, "api.jar");
const log = join(temp, "api.log");
const envFile = join(temp, "compose.env");
const password = randomUUID();
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/^(?:SPRING|SERVER|MANAGEMENT|PARKPREDICT|COMPOSE|SENTRY|NEXT_PUBLIC)_/i.test(name))),
  POSTGRES_HOST: "127.0.0.1", POSTGRES_PORT: "25432", POSTGRES_DB: "parkpredict",
  POSTGRES_USER: "parkpredict", POSTGRES_PASSWORD: password,
  REDIS_HOST: "127.0.0.1", REDIS_PORT: "26379", REDIS_PASSWORD: password, KAFKA_PORT: "29092",
  KAFKA_BOOTSTRAP_SERVERS: "127.0.0.1:29092",
  COMPOSE_PROFILES: "", SERVER_ADDRESS: "127.0.0.1", SERVER_PORT: "28080", SPRING_PROFILES_ACTIVE: "local",
  PARKPREDICT_ANALYTICS_ENABLED: "true", PARKPREDICT_SENTRY_ENABLED: "false",
  SENTRY_API_DSN: "", NEXT_PUBLIC_SENTRY_DSN: "", SENTRY_AUTH_TOKEN: "", KAKAO_REST_API_KEY: "",
  SEOUL_PARKING_INFO_API_KEY: "", SEOUL_PARKING_REALTIME_API_KEY: "",
  TS_PARKING_SERVICE_KEY: "", PUBLIC_DATA_SERVICE_KEY: "",
  PARKPREDICT_API_ORIGIN: origin, PARKPREDICT_INTEGRATION_LIVE: "1", PARKPREDICT_WEB_URL: "",
  NEXT_TELEMETRY_DISABLED: "1",
};
const docker = (...args) => ["compose", "--file", "compose.yaml", "--env-file", envFile, "-p", project, ...args];
function run(command, args, input) {
  return execFileSync(command, args, { env, input, encoding: "utf8", stdio: [input ? "pipe" : "ignore", "pipe", "inherit"], timeout: 240_000 });
}
function pnpm(...args) {
  const windows = process.platform === "win32";
  const command = windows ? (process.env.ComSpec || "cmd.exe") : "pnpm";
  const childArgs = windows ? ["/d", "/c", "pnpm", ...args] : args;
  execFileSync(command, childArgs, { env, stdio: "inherit", timeout: 180_000 });
}
async function ready() {
  const expires = Date.now() + 60_000;
  while (Date.now() < expires) {
    if (!api.pid || api.exitCode !== null || api.signalCode !== null) break;
    const statuses = await Promise.all(["core", "analytics"].map(group =>
      fetch(origin + "/actuator/health/" + group, { signal: AbortSignal.timeout(1500) })
        .then(response => response.status, () => 0)));
    if (statuses.every(status => status === 200)) return;
    await setTimeout(500);
  }
  throw new Error("Core and analytics Health did not reach 200");
}
let api;
let provisioned = false;
try {
  copyFileSync("apps/api/build/libs/api-0.0.1-SNAPSHOT.jar", jar);
  writeFileSync(envFile, "");
  run("docker", docker("config", "--quiet"));
  provisioned = true;
  run("docker", docker("up", "--wait", "--wait-timeout", "180", "postgres", "redis", "kafka", "kafka-init"));
  run("docker", docker("wait", "kafka-init"));

  const fd = openSync(log, "w");
  try {
    const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", process.platform === "win32" ? "java.exe" : "java") : "java";
    api = spawn(java, ["-jar", jar], { env, stdio: ["ignore", fd, fd], windowsHide: true });
    api.on("error", error => console.error("Java startup:", error.message));
  } finally {
    closeSync(fd);
  }
  await ready();
  console.log("PASS Core Health, Kafka Health and Flyway startup");
  run("docker", docker("exec", "-T", "postgres", "psql", "-X", "-v", "ON_ERROR_STOP=1", "-U", "parkpredict", "-d", "parkpredict"),
    readFileSync("scripts/fixtures/integration.sql", "utf8"));

  // 다른 프로세스가 API 포트를 사용하면 브라우저가 이벤트를 보내기 전에 중단한다.
  const fixture = await fetch(origin + "/api/v1/parking-lots/00000000-0016-4000-8000-000000000001",
    { signal: AbortSignal.timeout(5000) });
  if (!fixture.ok || (await fixture.json()).name !== "통합 검증 광장 주차장") {
    throw new Error("Packaged API did not return the isolated fixture");
  }

  pnpm("api:schema:check");
  pnpm("test:e2e:live", "full-stack-live");
  const rows = run("docker", docker("exec", "-T", "postgres", "psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "parkpredict", "-d", "parkpredict",
    "-c", "SELECT count(*) FROM parkpredict.interaction_event WHERE event_id='00000000-0016-4000-8000-000000000003' AND data_origin='BROWSER'"));
  if (rows.trim() !== "1") throw new Error("Expected one PostgreSQL row after two Kafka publications");
  console.log("PASS Duplicate Kafka publication resulted in one stored row");
} catch (error) {
  process.exitCode = 1;
  console.error("Integration:", error.message);
  if (api) console.error(readFileSync(log, "utf8").replaceAll(password, "[fixture password]").split(/\r?\n/).slice(-20).join("\n"));
} finally {
  if (api && api.exitCode === null && api.signalCode === null && api.pid) {
    const exited = once(api, "exit");
    api.kill();
    await Promise.race([exited, setTimeout(6000, undefined, { ref: false }).then(() => api.kill("SIGKILL"))]);
  }
  if (provisioned) {
    try { run("docker", docker("down", "--volumes", "--timeout", "5")); }
    catch { process.exitCode = 1; }
  }
  for (const path of [jar, log, envFile]) {
    try { unlinkSync(path); } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  rmdirSync(temp);
}
