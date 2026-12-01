import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const envelopeFile = process.env.PARKPREDICT_SENTRY_ENVELOPE_FILE;
test.skip(!envelopeFile, "루프백 수신기를 사용하는 생산 빌드에서 실행합니다.");

function observed(after: number): string[] {
  try {
    return readFileSync(envelopeFile!, "utf8").split("\n").filter(Boolean)
      .map(line => JSON.parse(line) as { path: string; body: string }).slice(after).map(value => value.path + "\n" + value.body);
  } catch {
    return [];
  }
}

test("브라우저 오류와 API 추적이 수신기에 도착하며 민감한 입력을 포함하지 않는다", async ({ page }) => {
  const before = observed(0).length;
  await page.goto("/");
  await expect(page.locator(".parking-row").first()).toBeVisible();
  const path = "/api/v1/parking-lots?limit=2";
  const outbound = page.waitForRequest(request => request.url().endsWith(path));
  const result = await page.evaluate(async path => (await fetch(path)).status, path);
  const sent = (await outbound).headers()["sentry-trace"];
  expect(result).toBe(200);
  expect(sent).toMatch(/^[a-f0-9]{32}-[a-f0-9]{16}-1$/);
  const traceId = sent.split("-")[0];

  await page.evaluate(() => {
    window.setTimeout(() => { throw new Error("fixture-private-token-user-location-37.56"); }, 0);
    window.setTimeout(() => { throw new DOMException("fixture-private-aborted", "AbortError"); }, 0);
  });
  await expect.poll(() => observed(before).some(item => item.startsWith("/api/1/") && item.includes("ParkPredict error")),
    { timeout: 20_000 }).toBe(true);

  await expect.poll(() => observed(before).some(item => item.startsWith("/api/2/") && item.includes(traceId)
    && item.includes("PostgreSQL")), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => observed(before).some(item => item.startsWith("/api/1/") && item.includes(traceId)
    && item.includes("parking-lots")), { timeout: 20_000 }).toBe(true);

  const received = observed(before);
  expect(received.join("\n")).not.toContain("fixture-private-token-user-location-37.56");
  expect(received.join("\n")).not.toContain("fixture-private-aborted");
  expect(received.filter(item => item.includes("ParkPredict error"))).toHaveLength(1);
  const apiEnvelope = received.find(item => item.startsWith("/api/2/") && item.includes(traceId) && item.includes("PostgreSQL"));
  const apiTrace = JSON.parse(apiEnvelope!.trimEnd().split("\n").at(-1)!).contexts.trace;
  expect(apiTrace.parent_span_id).toMatch(/^[0-9a-f]{16}$/);
  expect(received.some(item => item.startsWith("/api/1/") && item.includes(traceId)
    && item.includes(`"span_id":"${apiTrace.parent_span_id}"`))).toBe(true);
});
