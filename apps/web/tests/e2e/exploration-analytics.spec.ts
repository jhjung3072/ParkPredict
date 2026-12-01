import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { mockVectorTiles } from "../fixtures/vector";

test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

const at = "2026-11-30T01:02:03Z";
const base = "http://localhost";
const row = { id: "a1400000-0000-4000-8000-000000000001", name: "서울 관측 시설", region: "SEOUL",
  longitude: 127.01, latitude: 37.55, count: 12, selections: 9, comparisons: 3 };

function report(total: number) {
  return { queriedAt: at, report: {
    summary: { total, referencedEvents: total, locatedEvents: total, missingFacilityReferences: 0,
      missingCoordinateReferences: 0, unknownRegionReferences: 0, latestProcessedAt: total ? at : null },
    types: total ? [{ key: "PARKING_SELECTED", count: total }] : [],
    daily: [{ key: "2026-11-30", count: total }],
    hours: Array.from({ length: 24 }, (_, key) => ({ key: String(key), count: key === 14 ? total : 0 })),
    weekdays: Array.from({ length: 7 }, (_, key) => ({ key: String(key + 1), count: key === 0 ? total : 0 })),
    patterns: [], criteria: [], weights: { count: 0, distance: null, fee: null, availability: null },
    facilities: total ? [row] : [], regions: total ? [{ key: "SEOUL", count: total, distinctEvents: total }] : [],
  } };
}

test("지도·순위·필터·차트가 연동되고 테마와 모바일 동작에 탐색 이벤트가 없다", async ({ page }) => {
  await mockVectorTiles(page);
  let events = 0;
  const requests: string[] = [];
  await page.route("**/api/v1/analytics/events", route => { events++; return route.fulfill({ status: 202 }); });
  await page.route("**/api/v1/analytics/dashboard?*", route => {
    const url = new URL(route.request().url(), base);
    const region = url.searchParams.get("region");
    requests.push(region ?? "ALL");
    return route.fulfill({ json: report(region === "JEJU" ? 0 : 12) });
  });
  await page.route("**/api/v1/analytics/map?*", route => {
    const url = new URL(route.request().url(), base);
    const detail = Number(url.searchParams.get("zoom")) >= 13;
    return route.fulfill({ json: { queriedAt: at, resolution: detail ? "FACILITY" : "GRID", gridDegrees: detail ? null : 1,
      truncated: false, cells: url.searchParams.get("region") === "JEJU" ? [] : [
        { ...row, key: detail ? row.id : "127:38", id: detail ? row.id : null, name: detail ? row.name : null, facilities: 1 },
      ] } });
  });
  await page.goto("/analytics?from=2026-11-30&to=2026-11-30&origin=DEMO");
  await expect(page.getByRole("heading", { name: "탐색 분석" })).toBeVisible();
  await expect(page.getByText("합성 데모 데이터", { exact: false })).toBeVisible();
  await expect(page.locator(".analytics-map-host")).toHaveAttribute("data-drawn", "1");
  await page.getByLabel("지도 항목 선택").selectOption("127:38");
  await expect(page.getByRole("heading", { name: "선택한 격자" })).toBeVisible();
  await page.getByRole("button", { name: /서울 관측 시설/ }).click();
  await expect(page.getByRole("heading", { name: "서울 관측 시설" })).toBeVisible();
  await expect(page.getByText("시설 단위", { exact: true })).toBeVisible();
  await page.getByText("일별 탐색 활동 수치 표", { exact: true }).click();
  await expect(page.getByRole("columnheader", { name: "건수" })).toBeVisible();
  await page.getByRole("button", { name: "시·도 관심도" }).click();
  await page.locator(".analytics-ranking").getByRole("button").first().click();
  await expect(page.getByLabel("시·도", { exact: true })).toHaveValue("SEOUL");
  await page.getByLabel("시·도", { exact: true }).selectOption("JEJU");
  await page.getByLabel("이벤트 유형", { exact: true }).selectOption("PARKING_SELECTED");
  await page.getByLabel("시작일").fill("2026-11-29");
  await page.getByRole("button", { name: "조건 적용" }).click();
  await expect(page.getByText("선택한 조건에 탐색 활동이 없습니다")).toBeVisible();
  await expect(page).toHaveURL(/from=2026-11-29/);
  expect(requests.filter(region => region !== "ALL")).toEqual(["SEOUL", "JEJU"]);
  expect(requests.filter(region => region === "ALL").length).toBeLessThanOrEqual(2);

  await page.getByRole("button", { name: "라이트 모드로 전환" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await expect(page.getByRole("button", { name: "조건 적용" })).toBeVisible();
  const zoom = page.getByRole("button", { name: "지도 확대", exact: true });
  await expect(zoom).toBeVisible();
  expect(await zoom.boundingBox()).toMatchObject({ width: 44, height: 44 });
  expect(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze())
    .toMatchObject({ violations: [] });
  expect(events).toBe(0);
});

test("지도 오류와 요약 성공을 분리하고 빠른 조건 변경의 오래된 응답을 무시한다", async ({ page }) => {
  await mockVectorTiles(page);
  const old = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  await page.route("**/api/v1/analytics/dashboard?*", async route => {
    const region = new URL(route.request().url()).searchParams.get("region");
    if (!region) { started.resolve(); await old.promise; }
    await route.fulfill({ json: report(region ? 8 : 99) }).catch(() => undefined);
  });
  await page.route("**/api/v1/analytics/map?*", route => route.fulfill({ status: 503, json: {} }));
  await page.goto("/analytics?from=2026-11-30&to=2026-11-30&origin=DEMO");
  await started.promise;
  await expect(page.locator(".analytics-chart-placeholder")).toBeVisible();
  await page.getByLabel("시·도", { exact: true }).selectOption("SEOUL");
  await page.getByRole("button", { name: "조건 적용" }).click();
  await expect(page.locator(".analytics-summary")).toContainText("8건");
  old.resolve();
  await expect(page.getByText("지도 집계 요청에 실패했습니다.")).toBeVisible();
  await expect(page.locator(".analytics-summary")).not.toContainText("99건");
  await expect(page.getByRole("heading", { name: "시간별 활동" })).toBeVisible();
});
