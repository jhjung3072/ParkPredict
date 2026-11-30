import { expect, test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mockVectorTiles } from "../fixtures/vector";

test.skip(process.env.PARKPREDICT_STEP14_LIVE !== "1", "STEP 14 로컬 합성 자료가 필요합니다.");
test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });
test.setTimeout(65_000);

test("실제 Kafka 저장 자료의 대시보드를 데스크톱과 모바일에서 확인한다", async ({ page }) => {
  if (process.env.PARKPREDICT_STEP14_REAL_TILES !== "1") await mockVectorTiles(page);
  const out = process.env.PARKPREDICT_STEP14_SCREENSHOTS;
  if (out) mkdirSync(out, { recursive: true });
  const calls = { dashboard: 0, map: 0, events: 0 };
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/analytics/dashboard") calls.dashboard++;
    if (path === "/api/v1/analytics/map") calls.map++;
    if (path === "/api/v1/analytics/events") calls.events++;
  });
  await page.goto("/analytics");
  await expect(page.getByRole("heading", { name: "시간별 활동" })).toBeVisible();
  await expect(page.locator(".analytics-map-host")).toHaveAttribute("data-drawn", /^[1-9]\d*$/);
  const canvas = page.locator(".analytics-canvas canvas.maplibregl-canvas");
  expect((await canvas.boundingBox())?.height ?? 0).toBeGreaterThan(300);
  expect(calls.dashboard).toBe(1);
  expect(calls.map).toBe(1);
  if (out) await page.screenshot({ path: join(out, "dark-desktop.png"), fullPage: true });
  const perf = await page.evaluate(() => {
    const entries = performance.getEntriesByType("resource").filter((entry): entry is PerformanceResourceTiming =>
      entry instanceof PerformanceResourceTiming && entry.name.includes("/_next/static/") && entry.name.includes(".js"));
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const firstMap = performance.getEntriesByName("analytics-map-drawn")[0];
    const heap = performance as Performance & { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } };
    return { navigationMs: navigation?.duration, mapFirstDrawMs: firstMap?.startTime,
      jsTransferBytes: entries.reduce((sum, entry) => sum + entry.transferSize, 0),
      jsDecodedBytes: entries.reduce((sum, entry) => sum + entry.decodedBodySize, 0),
      heap: heap.memory ? { usedBytes: heap.memory.usedJSHeapSize, totalBytes: heap.memory.totalJSHeapSize } : undefined };
  });
  if (out) writeFileSync(join(out, "browser-performance.json"), JSON.stringify(perf, null, 2));
  await page.getByRole("button", { name: "라이트 모드로 전환" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  const button = page.locator(".analytics-ranking button").first();
  await button.click();
  await expect(page.locator(".analytics-selected")).toBeVisible();
  await expect(page.getByText("시설 단위", { exact: true })).toBeVisible();
  await expect(page.locator(".analytics-map-host")).toHaveAttribute("data-drawn", /^[1-9]\d*$/);
  const legend = await page.locator(".analytics-map-legend").boundingBox();
  const attribution = await page.locator(".analytics-canvas .maplibregl-ctrl-attrib").boundingBox();
  expect((legend?.y ?? 0) + (legend?.height ?? 0)).toBeLessThan(attribution?.y ?? 0);
  if (out) await page.screenshot({ path: join(out, "light-mobile.png"), fullPage: true });
  expect(calls.events).toBe(0);
});
