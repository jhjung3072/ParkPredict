import { expect, test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

test.skip(process.env.PARKPREDICT_SENTRY_PERFORMANCE !== "1", "Sentry 생산 빌드 성능 비교에서 실행합니다.");
test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

for (const trial of [1, 2, 3]) {
  test(`초기 지도 표본 ${trial}`, async ({ page }) => {
    let requests = 0;
    let envelopes = 0;
    page.on("request", request => {
      requests++;
      if (new URL(request.url()).pathname.endsWith("/envelope/")) envelopes++;
    });
    await page.addInitScript(() => {
      const metrics = { lcp: 0, cls: 0, firstSymbolsMs: 0 };
      Object.defineProperty(window, "parkPredictTiming", { value: metrics });
      new PerformanceObserver(list => {
        metrics.lcp = list.getEntries().at(-1)?.startTime ?? metrics.lcp;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver(list => {
        for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
          if (!entry.hadRecentInput) metrics.cls += entry.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
      const firstParking = new MutationObserver(changes => {
        if (!changes.some(({ target }) => target instanceof HTMLElement && Number(target.dataset.renderedParking) > 0)) return;
        metrics.firstSymbolsMs = performance.now();
        firstParking.disconnect();
      });
      firstParking.observe(document, { subtree: true, attributes: true, attributeFilter: ["data-rendered-parking"] });
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    await page.goto("/?mode=radius&origin=map&longitude=126.978&latitude=37.5665&radiusM=1000");
    await expect(page.locator(".vector-host")).toHaveAttribute("data-rendered-parking", /^[1-9]\d*$/, { timeout: 20_000 });
    const measurements = await page.evaluate(() => {
      const entries = performance.getEntriesByType("resource").filter((entry): entry is PerformanceResourceTiming =>
        entry instanceof PerformanceResourceTiming && entry.name.includes("/_next/static/") && entry.name.includes(".js"));
      const metrics = Reflect.get(window, "parkPredictTiming");
      return { ...metrics, jsBytes: entries.reduce((sum, entry) => sum + entry.transferSize, 0) };
    });
    const heap = await cdp.send("Runtime.getHeapUsage");
    const { metrics } = await cdp.send("Performance.getMetrics");
    const output = process.env.PARKPREDICT_SENTRY_BROWSER_OUTPUT;
    if (output) {
      mkdirSync(output, { recursive: true });
      writeFileSync(join(output, `sample-${trial}.json`), JSON.stringify({
        ...measurements, requests, envelopes, heapBytes: heap.usedSize,
        threadTaskSeconds: metrics.find(metric => metric.name === "TaskDuration")?.value,
      }, null, 2));
    }
  });
}
