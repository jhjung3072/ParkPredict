// @vitest-environment node
import { createServer, type RequestListener } from "node:http";
import { once } from "node:events";
import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/v1/parking-lots/[[...segments]]/route";
import { GET as places } from "@/app/api/v1/places/search/route";

const path = "/api/v1/parking-lots";

async function upstream(behavior: RequestListener) {
  const server = createServer(behavior).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no fixture port");
  vi.stubEnv("PARKPREDICT_API_ORIGIN", `http://127.0.0.1:${address.port}`);
  return async () => {
    const done = once(server, "close");
    server.close();
    server.closeAllConnections();
    await done;
  };
}
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("장소 검색은 고정 Spring 경로만 사용하고 브라우저 인증 헤더를 전달하지 않는다", async () => {
  const close = await upstream((request, response) => {
    response.writeHead(429, { "Content-Type": "application/problem+json", "Cache-Control": "no-store" });
    response.end(JSON.stringify({ path: request.url, hasAuthorization: Boolean(request.headers.authorization) }));
  });
  try {
    const result = await places(new NextRequest("http://localhost/api/v1/places/search?query=a%2Bb",
      { headers: { Authorization: "fixture-only" } }));
    expect(result.status).toBe(429);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(await result.json()).toEqual({ path: "/api/v1/places/search?query=a%2Bb", hasAuthorization: false });
  } finally { await close(); }
});

it("허용 쿼리와 409 상태·본문·응답 헤더를 보존한다", async () => {
  const close = await upstream((request, response) => {
    response.writeHead(409, { "Content-Type": "application/problem+json", "Retry-After": "3", "Cache-Control": "private, no-store" });
    response.end(JSON.stringify({ code: "STALE_CURSOR", path: request.url }));
  });
  try {
    const result = await GET(new NextRequest(`http://localhost${path}?cursor=opaque%2Ftoken`), { params: Promise.resolve({}) });
    expect(result.status).toBe(409);
    expect(result.headers.get("retry-after")).toBe("3");
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(await result.json()).toEqual({ code: "STALE_CURSOR", path: path + "?cursor=opaque%2Ftoken" });
    const denied = await GET(new NextRequest(`http://localhost${path}/other/path`), { params: Promise.resolve({ segments: ["other", "path"] }) });
    expect(denied.status).toBe(404);
  } finally { await close(); }
});

it("다운스트림 요청 취소를 실제 업스트림 연결로 전달한다", async () => {
  const started = Promise.withResolvers<void>();
  const canceled = Promise.withResolvers<void>();
  const close = await upstream((_request, response) => {
    response.once("close", () => canceled.resolve());
    started.resolve();
  });
  const controller = new AbortController();
  try {
    const result = GET(new NextRequest(`http://localhost${path}`, { signal: controller.signal }), { params: Promise.resolve({}) });
    await started.promise;
    controller.abort();
    expect((await result).status).toBe(499);
    await canceled.promise;
  } finally { await close(); }
});

it("타임아웃을 504로 변환한다", async () => {
  const close = await upstream(() => undefined);
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const configured = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => timeout(100));
  try {
    const result = await GET(new NextRequest(`http://localhost${path}`), { params: Promise.resolve({}) });
    expect(configured).toHaveBeenCalledWith(8000);
    expect(result.status).toBe(504);
    expect((await result.json()).code).toBe("UPSTREAM_TIMEOUT");
  } finally { await close(); }
});

it("현황 JSON 일괄 요청만 고정 Spring POST 경로에 전달한다", async () => {
  const close = await upstream(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ method: request.method, path: request.url, body, auth: Boolean(request.headers.authorization) }));
  });
  try {
    const params = Promise.resolve({ segments: ["availability", "query"] });
    const body = JSON.stringify({ ids: ["00000000-0000-4000-8000-000000000001"] });
    const result = await POST(new NextRequest(`http://localhost${path}/availability/query?ignored=x`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "fixture-only" }, body,
    }), { params });
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(await result.json()).toEqual({ method: "POST", path: path + "/availability/query", body, auth: false });
    const tooBig = await POST(new NextRequest(`http://localhost${path}/availability/query`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "x".repeat(24_001),
    }), { params });
    expect(tooBig.status).toBe(413);
  } finally { await close(); }
});
