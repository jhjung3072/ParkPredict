import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mockVectorTiles } from "../fixtures/vector";

test.skip(process.env.PARKPREDICT_STEP15_LIVE !== "1", "STEP 15 생산 빌드의 실제 서비스 검증에서 실행합니다.");
test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });
const longRun = process.env.PARKPREDICT_STEP16_MEMORY === "1";
test.setTimeout(longRun ? 240_000 : 120_000);

const scope = "/?mode=radius&origin=map&longitude=126.978&latitude=37.5665&radiusM=1000";
const dashboard = "/analytics?from=2026-11-17&to=2026-11-30&origin=DEMO";

async function reading(page: Page) {
  return page.evaluate(() => {
    const resources = performance.getEntriesByType("resource")
      .filter((entry): entry is PerformanceResourceTiming =>
        entry instanceof PerformanceResourceTiming && entry.name.includes("/_next/static/") && entry.name.includes(".js"));
    const metrics = (window as typeof window & {
      serviceTiming: { lcp: number; cls: number; interactions: number[]; firstParkingSymbolsMs: number | null };
    }).serviceTiming;
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    return { ...metrics, readyMs: performance.now(), jsTransferBytes: resources.reduce((sum, entry) => sum + entry.transferSize, 0),
      jsDecodedBytes: resources.reduce((sum, entry) => sum + entry.decodedBodySize, 0), jsHeapBytes: memory?.usedJSHeapSize };
  });
}

test("탐색, 상세, 요금, 추천, 비교와 분석 화면의 생산 빌드와 반복 이동을 확인한다", async ({ page }) => {
  if (longRun) {
    await mockVectorTiles(page);
    await page.route("**/api/v1/analytics/events", route => route.fulfill({ status: 202 }));
  }
  await page.addInitScript(() => {
    const timing = { lcp: 0, cls: 0, interactions: [] as number[], firstParkingSymbolsMs: null as number | null };
    Object.defineProperty(window, "serviceTiming", { value: timing });
    const firstParking = new MutationObserver(changes => {
      for (const change of changes) {
        if (change.target instanceof HTMLElement && Number(change.target.dataset.renderedParking) > 0) {
          timing.firstParkingSymbolsMs = performance.now();
          firstParking.disconnect();
          return;
        }
      }
    });
    firstParking.observe(document, { subtree: true, attributes: true, attributeFilter: ["data-rendered-parking"] });
    new PerformanceObserver(list => {
      const entry = list.getEntries().at(-1);
      if (entry) timing.lcp = entry.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver(list => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
        if (!entry.hadRecentInput) timing.cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver(list => {
      for (const entry of list.getEntries() as (PerformanceEventTiming & { interactionId?: number })[]) {
        if (entry.interactionId) timing.interactions.push(entry.duration);
      }
    }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  });
  const calls = new Map<string, number>();
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/")) calls.set(path, (calls.get(path) ?? 0) + 1);
  });
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    const { usedSize } = await cdp.send("Runtime.getHeapUsage");
    const dom = await cdp.send("Memory.getDOMCounters");
    const detachedRoots = longRun ? (await cdp.send("DOM.getDetachedDomNodes")).detachedNodes.length : undefined;
    return { usedBytes: usedSize, ...dom, detachedRoots };
  };

  await page.goto(scope);
  await expect(page.locator(".parking-row").first()).toBeVisible();
  const map = page.locator(".vector-host");
  await expect(map).toHaveAttribute("data-rendered-parking", /^[1-9]\d*$/, { timeout: 20_000 });
  const initial = await reading(page);
  expect(initial.firstParkingSymbolsMs).not.toBeNull();
  const beforeZoom = calls.get("/api/v1/parking-lots/nearby") ?? 0;
  const zoom = Number(await map.getAttribute("data-zoom"));
  const zoomStarted = Date.now();
  await page.getByRole("button", { name: "지도 확대" }).click();
  await expect.poll(async () => Number(await map.getAttribute("data-zoom"))).toBeGreaterThan(zoom);
  const zoomObservedMs = Date.now() - zoomStarted;
  expect(calls.get("/api/v1/parking-lots/nearby") ?? 0).toBe(beforeZoom);

  await page.locator(".parking-row").first().click();
  await expect(page.locator("#detail-content").getByRole("heading").first()).toBeVisible();
  await page.getByRole("button", { name: "주차 예정 조건", exact: true }).click();
  await page.getByLabel("도착 예정일").fill("2026-12-01");
  await page.getByLabel("도착 예정 시각").fill("11:30");
  await page.getByRole("button", { name: "예상 요금 계산", exact: true }).click();
  await expect(page.locator("#detail-content .fee-detail")).toBeVisible();
  await page.getByRole("button", { name: "추천 조건" }).click();
  await page.getByRole("button", { name: "추천 실행", exact: true }).click();
  await expect(page.locator(".recommend-details")).toBeVisible();
  const compare = page.locator(".row-compare button");
  await compare.nth(0).click();
  await compare.nth(1).click();
  await page.getByRole("button", { name: "시설 비교 2/3" }).click();
  await expect(page.getByRole("dialog", { name: "주차장 비교" })).toBeVisible();
  await page.getByRole("button", { name: "비교 닫기" }).click();

  const afterInteractions = await reading(page);
  const snapshots: Awaited<ReturnType<typeof heap>>[] = [];
  const analyticsCalls = calls.get("/api/v1/analytics/dashboard") ?? 0;
  const mapCalls = calls.get("/api/v1/analytics/map") ?? 0;
  await page.goto(dashboard);
  const grid = page.locator(".analytics-map-host");
  await expect(grid).toHaveAttribute("data-drawn", /^[1-9]\d*$/, { timeout: 20_000 });
  const analytics = await reading(page);
  const firstAnalyticsSymbolsMs = await page.evaluate(() =>
    performance.getEntriesByName("analytics-map-drawn")[0]?.startTime ?? null);
  expect(calls.get("/api/v1/analytics/dashboard")).toBe(analyticsCalls + 1);
  expect(calls.get("/api/v1/analytics/map")).toBe(mapCalls + 1);
  snapshots.push(await heap());

  const repetitions = longRun ? 75 : process.env.PARKPREDICT_STEP15_EXTENDED === "1" ? 30 : 10;
  for (let i = 0; i < repetitions; i++) {
    await page.getByRole("link", { name: "주차장 탐색", exact: true }).click();
    await expect(page.locator(".parking-row").first()).toBeVisible();
    await expect(page.locator(".analytics-map-host")).toHaveCount(0);
    if (longRun) await page.goBack(); // 이전 분석 URL의 기간과 DEMO 출처를 유지한다.
    else await page.getByRole("link", { name: "탐색 분석", exact: true }).click();
    await expect(grid).toHaveAttribute("data-drawn", /^[1-9]\d*$/);
    await expect(page.locator(".analytics-canvas canvas.maplibregl-canvas")).toHaveCount(1);
    await expect(page.locator(".vector-host")).toHaveCount(0);
    snapshots.push(await heap());
  }
  await page.setViewportSize({ width: longRun ? 360 : 390, height: 844 });
  await page.getByRole("button", { name: "라이트 모드로 전환" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);

  const output = process.env.PARKPREDICT_STEP15_BROWSER_OUTPUT;
  if (output) {
    mkdirSync(output, { recursive: true });
    await page.screenshot({ path: join(output, "light-mobile.png"), fullPage: true });
    writeFileSync(join(output, "browser-performance.json"), JSON.stringify({
      initial, afterInteractions, analytics, firstAnalyticsSymbolsMs, zoomObservedMs,
      analyticsHeapAfterGc: snapshots, counts: Object.fromEntries(calls),
    }, null, 2));
  }
  if (longRun) {
    await page.getByRole("link", { name: "주차장 탐색", exact: true }).click();
    await page.getByRole("button", { name: "지도 영역", exact: true }).click();
    await expect(page.locator(".vector-host canvas.maplibregl-canvas")).toBeVisible();
    await page.getByRole("button", { name: "주차장 검색 및 필터" }).click();
    await expect(page.getByRole("textbox", { name: "주차장 검색어" })).toBeVisible();
    await page.getByRole("button", { name: "주차장 검색 및 필터" }).click();
    await page.getByRole("button", { name: "목록", exact: true }).click();
    const row = page.locator(".parking-row").first();
    await row.click();
    const sheet = page.getByRole("dialog", { name: "주차장 상세" });
    await expect(sheet.getByRole("heading").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    if (output) await page.screenshot({ path: join(output, "light-mobile-detail.png") });
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(row).toBeFocused();
  }
});

test("웹 프록시가 API 오류의 요청 추적 ID를 전달한다", async ({ request }) => {
  const missing = await request.get("/api/v1/parking-lots/00000000-0000-4000-8000-000000000000", {
    headers: { "X-Request-ID": "fixture-caller-id" },
  });
  expect(missing.status()).toBe(404);
  const trace = missing.headers()["x-request-id"];
  expect(trace).toMatch(/^[a-f0-9-]{36}$/);
  expect((await missing.json()).requestId).toBe(trace);
});
