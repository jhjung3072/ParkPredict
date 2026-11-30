// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { startInteraction } from "@/shared/api/interaction-events";

afterEach(() => { vi.unstubAllGlobals(); });

it("재전송은 같은 이벤트 ID를 사용하고 하나의 완료 핸들러는 한 번만 전송한다", async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new TypeError("network")).mockResolvedValue(new Response(null, { status: 202 }));
  vi.stubGlobal("fetch", fetch);
  const emit = startInteraction("AVAILABILITY_REQUESTED");
  emit({ targetCount: 2, action: "INITIAL" });
  emit({ targetCount: 3, action: "REFRESH" });
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(fetch.mock.calls[0][1].body).toBe(fetch.mock.calls[1][1].body);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ eventId: expect.any(String),
    eventType: "AVAILABILITY_REQUESTED", schemaVersion: 1, payload: { targetCount: 2, action: "INITIAL" } });
  expect(fetch.mock.calls[0][1].keepalive).toBe(true);
});

it("분석 비활성 응답에서 재전송하지 않는다", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ code: "ANALYTICS_DISABLED" }, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  startInteraction("AVAILABILITY_REQUESTED")({ targetCount: 2, action: "REFRESH" });
  await new Promise(resolve => setTimeout(resolve, 325));
  expect(fetch).toHaveBeenCalledTimes(1);
});
