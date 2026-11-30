import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const require = createRequire(new URL("../apps/web/package.json", import.meta.url));
const schema = new URL("../docs/api/parking-openapi.json", import.meta.url);
const types = new URL("../apps/web/src/shared/api/generated/parking.ts", import.meta.url);
const cli = new URL("../bin/cli.js", pathToFileURL(require.resolve("openapi-typescript")));
const web = fileURLToPath(new URL("../apps/web/", import.meta.url));
const mode = process.argv[2];
const routes = [
  ["/api/v1/parking-lots", "get"], ["/api/v1/parking-lots/map", "get"], ["/api/v1/parking-lots/nearby", "get"],
  ["/api/v1/parking-lots/{id}", "get"], ["/api/v1/places/search", "get"], ["/api/v1/parking-lots/availability/query", "post"],
  ["/api/v1/parking-lots/fee-estimates/query", "post"], ["/api/v1/parking-lots/{id}/fee-estimates/series", "post"],
  ["/api/v1/parking-lots/recommendations/query", "post"],
  ["/api/v1/analytics/events", "post", "202"],
  ["/api/v1/analytics/dashboard", "get"], ["/api/v1/analytics/map", "get"],
];

function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, ordered(value[key])]));
  }
  return value;
}

async function snapshot() {
  const env = await readFile(new URL("../.env", import.meta.url), "utf8").then(parseEnv, () => ({}));
  const origin = new URL(process.env.PARKPREDICT_API_ORIGIN ?? env.PARKPREDICT_API_ORIGIN ?? "http://127.0.0.1:8080");
  if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password
    || origin.pathname !== "/" || origin.search || origin.hash) throw new Error("잘못된 API Origin");
  const response = await fetch(new URL("/v3/api-docs", origin), { signal: AbortSignal.timeout(10_000), redirect: "error" });
  if (!response.ok) throw new Error(`OpenAPI HTTP ${response.status}`);
  const live = await response.json();
  if (!live.openapi?.startsWith("3.1.") || !routes.every(([path, method, status = "200"]) => live.paths?.[path]?.[method]?.responses?.[status])) {
    throw new Error("OpenAPI 3.1 응답 계약 누락");
  }
  const document = { openapi: live.openapi, info: { title: "ParkPredict Parking API", version: "1" },
    paths: Object.fromEntries(routes.map(([path]) => [path, live.paths[path]])), components: live.components };
  return JSON.stringify(ordered(document), null, 2) + "\n";
}

async function verifyOrWrite(target, result, check, name) {
  if (!check) await writeFile(target, result);
  else if (await readFile(target, "utf8") !== result) throw new Error(`${name} 불일치`);
}

try {
  if (mode === "schema" || mode === "schema:check") {
    await verifyOrWrite(schema, await snapshot(), mode.endsWith(":check"), "실행 중인 스키마");
  } else if (mode === "types" || mode === "types:check") {
    const generation = spawnSync(process.execPath, [fileURLToPath(cli), fileURLToPath(schema)], {
      cwd: web, encoding: "utf8", windowsHide: true,
    });
    if (generation.status !== 0 || !generation.stdout) throw new Error(generation.stderr || "타입 생성 실패");
    await verifyOrWrite(types, generation.stdout.replace(/\r\n/g, "\n"), mode.endsWith(":check"), "생성 타입");
  } else throw new Error("지원되는 작업은 schema, schema:check, types, types:check입니다.");
  console.log(`OpenAPI ${mode} 통과`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "OpenAPI 작업 실패");
  process.exitCode = 1;
}
