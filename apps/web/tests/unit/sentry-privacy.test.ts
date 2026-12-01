import { describe, expect, it } from "vitest";
import { beforeSend, beforeSendTransaction, beforeBreadcrumb } from "@/shared/telemetry/privacy";
import { apiRoute, traceTargets } from "@/shared/telemetry/routes";

describe("Sentry 전송 경계", () => {
  it("페이지와 내부 API 중 허용한 경로와 출처에만 추적 문맥을 보낸다", () => {
    const [target] = traceTargets("http://127.0.0.1:3000");
    expect(target.test("/api/v1/parking-lots/nearby?latitude=37")).toBe(true);
    expect(target.test("http://127.0.0.1:3000/api/v1/analytics/dashboard")).toBe(true);
    expect(target.test("http://127.0.0.1:3000.evil.test/api/v1/parking-lots")).toBe(false);
    expect(target.test("https://openfreemap.org/api/v1/parking-lots")).toBe(false);
    expect(apiRoute("/api/v1/parking-lots/a29b1799-5620-49dd-aede-087a3360f0bb")).toBe("/api/v1/parking-lots/[id]");
  });

  it("민감한 메시지, 콘솔, URL, 사용자, 요청 필드를 제거한다", () => {
    const privateValue = "fixture-token-user-coordinates";
    const result = beforeSend({
      type: undefined, transaction: "/api/v1/parking-lots?q=" + privateValue,
      request: { url: "https://example.test/?token=" + privateValue, headers: { Authorization: privateValue } },
      user: { email: privateValue }, extra: { body: privateValue },
      exception: { values: [{ type: "Error", value: privateValue, stacktrace: { frames: [{
        filename: "http://localhost:3000/_next/static/chunks/park.js?query=" + privateValue,
        context_line: privateValue, lineno: 15,
      }] } }] },
      breadcrumbs: [{ category: "console", message: privateValue }, {
        category: "parkpredict.action", message: "selection", data: { coordinates: privateValue },
      }],
    }, {});
    expect(JSON.stringify(result)).not.toContain(privateValue);
    expect(result).toMatchObject({
      transaction: "/api/v1/parking-lots",
      breadcrumbs: [{ category: "parkpredict.action", message: "selection" }],
      exception: { values: [{ stacktrace: { frames: [{ filename: "_next/static/chunks/park.js", lineno: 15 }] } }] },
    });
    expect(beforeBreadcrumb({ category: "fetch", message: privateValue }, {})).toBeNull();
    expect(beforeSend({ type: undefined }, { originalException: new DOMException(privateValue, "AbortError") })).toBeNull();
  });

  it("스팬의 ID와 표준 측정값을 남기고 요청 본문과 속성을 제거한다", () => {
    const traceId = "a".repeat(32);
    const result = beforeSendTransaction({
      type: "transaction", transaction: "GET /api/v1/analytics/dashboard?raw=fixture-private", start_timestamp: 1,
      contexts: { trace: { trace_id: traceId, span_id: "a".repeat(16), data: { location: "fixture-private" } } },
      measurements: { lcp: { value: 400, unit: "millisecond" } },
      spans: [{ trace_id: traceId, span_id: "b".repeat(16), parent_span_id: "a".repeat(16),
        start_timestamp: 1, timestamp: 1.5, op: "db", status: "ok", description: "fixture-private", data: { sql: "fixture-private" } }],
    }, {});
    expect(JSON.stringify(result)).not.toContain("fixture-private");
    expect(result).toMatchObject({ transaction: "GET /api/v1/analytics/dashboard", contexts: { trace: { trace_id: traceId } },
      measurements: { lcp: { value: 400 } }, spans: [{ parent_span_id: "a".repeat(16) }] });
  });
});
