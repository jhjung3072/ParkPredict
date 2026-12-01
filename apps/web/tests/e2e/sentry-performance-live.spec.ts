import { expect, test, type Request } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mockVectorTiles } from "../fixtures/vector";

test.skip(process.env.PARKPREDICT_SENTRY_PERFORMANCE !== "1", "Sentry 생산 빌드 성능 비교에서 실행합니다.");
test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

const samples = Number(process.env.PARKPREDICT_PERF_SAMPLES ?? 3);
if (!Number.isInteger(samples) || samples < 1 || samples > 30) throw new Error("Set PARKPREDICT_PERF_SAMPLES between 1 and 30");

function isMapResource(request: Request) {
  const { hostname, pathname } = new URL(request.url());
  return hostname.endsWith("openfreemap.org") || hostname === "parkpredict-vector.invalid" || pathname.startsWith("/map-styles/");
}

for (let trial = 1; trial <= samples; trial++) {
  test(`초기 지도 표본 ${trial}`, async ({ page }) => {
    let requests = 0;
    let envelopes = 0;
    let mapFailures = 0;
    const mapResponses: { status: number; durationMs: number }[] = [];
    if (process.env.PARKPREDICT_PERF_TILES === "fixture") await mockVectorTiles(page);
    page.on("requestfinished", request => {
      if (!isMapResource(request)) return;
      const durationMs = request.timing().responseEnd;
      void request.response().then(response => { if (response) mapResponses.push({ status: response.status(), durationMs }); });
    });
    page.on("requestfailed", request => { if (isMapResource(request)) mapFailures++; });
    page.on("request", request => {
      requests++;
      if (new URL(request.url()).pathname.endsWith("/envelope/")) envelopes++;
    });
    await page.addInitScript(() => {
      const metrics = { lcp: 0, cls: 0, firstSymbolsMs: 0, lcpElement: "", lcpContainer: "", lcpResource: "",
        lcpLoadTime: 0, lcpRenderTime: 0, longTasks: [] as number[] };
      Object.defineProperty(window, "parkPredictTiming", { value: metrics });
      new PerformanceObserver(list => {
        const entry = list.getEntries().at(-1) as (PerformanceEntry & {
          element: Element | null; url: string; loadTime: number; renderTime: number;
        }) | undefined;
        if (!entry) return;
        metrics.lcp = entry.startTime;
        metrics.lcpElement = entry.element ? [entry.element.tagName, entry.element.classList[0]].filter(Boolean).join(".") : "";
        const container = entry.element?.parentElement?.closest("[class], [id]");
        metrics.lcpContainer = container ? [container.tagName, container.id, container.classList[0]].filter(Boolean).join(".") : "";
        metrics.lcpResource = entry.url;
        metrics.lcpLoadTime = entry.loadTime;
        metrics.lcpRenderTime = entry.renderTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver(list => {
        metrics.longTasks.push(...list.getEntries().map(entry => entry.duration));
      }).observe({ type: "longtask", buffered: true });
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
    // 셀렉터가 준비된 뒤 버퍼의 마지막 LCP 후보가 전달되는 고정 관측 구간이다.
    await page.waitForTimeout(750);
    const measurements = await page.evaluate(() => {
      const entries = performance.getEntriesByType("resource").filter((entry): entry is PerformanceResourceTiming =>
        entry instanceof PerformanceResourceTiming && entry.name.includes("/_next/static/") && entry.name.includes(".js"));
      const metrics = Reflect.get(window, "parkPredictTiming");
      const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
      const resource = metrics.lcpResource
        ? performance.getEntriesByName(metrics.lcpResource)[0] as PerformanceResourceTiming | undefined : undefined;
      const api = performance.getEntriesByType("resource").find(entry => entry.name.includes("/api/v1/parking-lots/nearby"));
      const styles = performance.getEntriesByType("resource").filter((entry): entry is PerformanceResourceTiming =>
        entry instanceof PerformanceResourceTiming && /\.(?:css|woff2?)(?:\?|$)/i.test(entry.name));
      return { ...metrics, ttfb: navigation.responseStart, domInteractive: navigation.domInteractive,
        apiStartMs: api?.startTime, apiEndMs: api ? api.startTime + api.duration : undefined,
        lcpResourceDelay: resource ? Math.max(0, resource.requestStart - navigation.responseStart) : 0,
        lcpResourceDuration: resource ? resource.responseEnd - resource.requestStart : 0,
        lcpElementDelay: Math.max(0, metrics.lcp - (resource?.responseEnd ?? navigation.responseStart)),
        styles: styles.map(entry => ({ type: entry.initiatorType, endMs: entry.responseEnd, bytes: entry.transferSize })),
        jsBytes: entries.reduce((sum, entry) => sum + entry.transferSize, 0) };
    });
    const heap = await cdp.send("Runtime.getHeapUsage");
    const { metrics } = await cdp.send("Performance.getMetrics");
    const output = process.env.PARKPREDICT_SENTRY_BROWSER_OUTPUT;
    if (output) {
      mkdirSync(output, { recursive: true });
      writeFileSync(join(output, `sample-${trial}.json`), JSON.stringify({
        ...measurements, requests, envelopes, mapResponses, mapFailures, heapBytes: heap.usedSize,
        threadTaskSeconds: metrics.find(metric => metric.name === "TaskDuration")?.value,
      }, null, 2));
    }
  });
}
