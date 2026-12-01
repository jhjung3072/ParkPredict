import { createServer } from "node:http";
import { gunzipSync } from "node:zlib";
import { appendFileSync, mkdirSync } from "node:fs";

const port = Number(process.env.PARKPREDICT_SENTRY_RECEIVER_PORT ?? 18430);
const folder = new URL("../.portfolio-local/sentry/", import.meta.url);
mkdirSync(folder, { recursive: true });
const file = new URL(`envelopes-${port}.ndjson`, folder);
const fail = process.env.PARKPREDICT_SENTRY_RECEIVER_FAIL === "1";
const server = createServer(async (request, response) => {
  const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type,sentry-trace,baggage",
    "Access-Control-Allow-Methods": "POST, OPTIONS" };
  const path = new URL(request.url, "http://localhost").pathname;
  if (request.method === "OPTIONS") return response.writeHead(204, headers).end();
  if (request.method !== "POST" || !/^\/api\/\d+\/envelope\/$/.test(path)) return response.writeHead(404).end();

  try {
    const parts = [];
    let size = 0;
    for await (const part of request) {
      size += part.length;
      if (size > 2_000_000) return response.writeHead(413, headers).end();
      parts.push(part);
    }
    const bytes = Buffer.concat(parts);
    const body = (request.headers["content-encoding"] === "gzip" ? gunzipSync(bytes) : bytes).toString("utf8");
    appendFileSync(file, JSON.stringify({ path, body }) + "\n");
    response.writeHead(fail ? 503 : 200, { ...headers, "Content-Type": "application/json" }).end("{}");
  } catch {
    response.writeHead(400, headers).end();
  }
});
server.listen(port, "127.0.0.1", () => console.log(`Sentry 테스트 수신기 127.0.0.1:${port}`));
