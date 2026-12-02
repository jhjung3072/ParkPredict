import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { installKakaoFixture } from "../fixtures/kakao";
import { alpha, fixtureDetail, fixturePage } from "../fixtures/parking";
import { quote } from "../fixtures/pricing";
import { mockVectorTiles } from "../fixtures/vector";

test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });
const route = "**/parking-lots/recommendations/query";
const url = "/?mode=radius&origin=map&longitude=126.978&latitude=37.56&radiusM=1000&feeArrival=2026-12-01T11%3A00&feeMinutes=60";
const lots = Array.from({ length: 4 }, (_, i) => ({ ...alpha,
  id: `10000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
  name: `추천 시설 ${i + 1}`, distanceM: 30 * (i + 1), longitude: 126.978 + .002 * i, latitude: 37.56 }));
const open = (page: Page) => page.getByRole("button", { name: "추천 조건", exact: true });
const run = (page: Page) => page.getByRole("button", { name: "추천 실행", exact: true });
const mode = (page: Page) => page.getByRole("combobox", { name: "추천 프리셋", exact: true });

async function setup(page: Page) {
  await mockVectorTiles(page);
  await page.route("https://dapi.kakao.com/**", r => r.abort());
  await page.addInitScript(installKakaoFixture, {});
  await page.route("**/parking-lots/nearby?*", r => r.fulfill({ json: fixturePage(lots) }));
  await page.route(/\/api\/v1\/parking-lots\/[\da-f-]{36}(\?|$)/, r =>
    r.fulfill({ json: fixtureDetail(lots.find(lot => new URL(r.request().url()).pathname.endsWith(lot.id)) ?? lots[0]) }));
  await page.route("**/parking-lots/fee-estimates/query", r => {
    const body = r.request().postDataJSON();
    return r.fulfill({ json: { ...body, departureAt: new Date(Date.parse(body.arrivalAt) + 3600000).toISOString(),
      currency: "KRW", items: body.ids.map((id: string) => quote(id, body.durationMinutes)) } });
  });
}

function evaluation({ ids, radiusMeters, mode: chosen, arrivalAt, durationMinutes, partialScope }: {
  ids: string[]; radiusMeters: number; mode: string; arrivalAt: string; durationMinutes: number; partialScope: boolean;
}) {
  const criterion = chosen === "FEE" ? "FEE" : "DISTANCE";
  const order = chosen === "FEE" ? [...ids].reverse() : ids;
  const now = new Date().toISOString();
  const ranked = order.map((id, i) => {
    const facility = lots.find(lot => lot.id === id);
    return { id, facility, fee: quote(id, durationMinutes), score: 80 - i, rank: i + 1,
      breakdown: [{ criterion, score: 80 - i, appliedWeight: 100, points: 80 - i }],
      reasons: ["WITHIN_HOURS", "SOURCE_REPORTED", "FRESH_AVAILABILITY_UNKNOWN"],
      availability: { id, freshness: "UNKNOWN", status: "REPORTED", source: "TS-15099883", reportedAvailableSpaces: 0, totalSpaces: 42, fetchedAt: now } };
  });
  return { arrivalAt, durationMinutes, radiusMeters, partialScope, evaluatedAt: now, evaluatedCount: ranked.length,
    rankedCount: ranked.length, reviewCount: 0, excludedCount: 0, usesFreshAvailability: false,
    weights: { distance: 30, fee: 30, availability: 40 }, groups: [{ band: "RANKED", criteria: [criterion], items: ranked }] };
}

test("가중치 입력은 명시 실행까지 대기하고 순위·두 지도·세 시설 비교를 동기화한다", async ({ page }) => {
  await setup(page);
  const events: string[] = [];
  await page.route("**/api/v1/analytics/events", route => {
    const { eventId, eventType } = route.request().postDataJSON();
    events.push(eventType);
    return route.fulfill({ status: 202, json: { eventId } });
  });
  let calls = 0;
  await page.route(route, r => {
    calls++;
    return r.fulfill({ json: evaluation(r.request().postDataJSON()) });
  });
  await page.goto(url);
  await open(page).focus();
  await page.keyboard.press("Enter");
  await mode(page).selectOption("CUSTOM");
  const slider = page.getByRole("slider", { name: "접근성 가중치" });
  for (let i = 0; i < 30; i++) await slider.press("ArrowRight");
  expect(calls).toBe(0);
  expect(events).toHaveLength(0);
  await run(page).click();
  await expect(open(page)).toBeFocused();
  await expect(page.locator(".parking-row").first()).toContainText("추천 시설 1");
  await expect(page.getByText("4곳 평가")).toBeVisible();
  await expect(page.locator(".recommend-details")).toContainText("가중치 100%");
  const host = page.locator('.vector-host[data-loaded-style="dark"]');
  await expect.poll(async () => Number(await host.getAttribute("data-rendered-recommendations"))).toBeGreaterThan(0);
  await page.locator(".parking-row").filter({ hasText: "추천 시설 1" }).click();
  for (let i = 1; i <= 3; i++) await page.getByRole("button", { name: `추천 시설 ${i} 비교`, exact: true }).click();
  await expect(page.getByRole("button", { name: "추천 시설 4 비교", exact: true })).toBeDisabled();
  await open(page).click();
  await mode(page).selectOption("FEE");
  await run(page).click();
  await expect(page.locator(".parking-row").first()).toContainText("추천 시설 4");
  await expect(page.locator(".parking-row").filter({ hasText: "추천 시설 1" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("combobox", { name: "지도 스타일", exact: true }).selectOption("kakao");
  await expect(page.getByRole("button", { name: "지도: 비교 1", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "지도: 추천 1", exact: true })).toBeVisible();
  expect(calls).toBe(2);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "주차 조건", exact: true }).click();
  await page.getByRole("button", { name: "시설 비교 3/3" }).click();
  const dialog = page.getByRole("dialog", { name: "주차장 비교" });
  expect(await dialog.getByRole("button", { name: "비교 닫기" }).boundingBox())
    .toMatchObject({ width: 44, height: 44 });
  await expect(dialog.getByText("원천 보고 잔여면", { exact: true })).toBeVisible();
  await expect(dialog.getByText("0면", { exact: true })).toHaveCount(3);
  await expect(dialog.getByText("검증된 현재 가용면", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("columnheader")).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  const comparison = dialog.getByRole("region", { name: "시설별 비교 표" });
  await comparison.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => comparison.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  expect(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze()).toMatchObject({ violations: [] });
  await dialog.getByRole("button", { name: "추천 시설 2 비교 제거" }).click();
  await expect(dialog.getByRole("columnheader")).toHaveCount(3);
  await expect(dialog.getByText("표를 좌우로 스크롤해 시설을 비교할 수 있습니다.")).toBeVisible();
  await dialog.getByRole("button", { name: "비교 초기화" }).click();
  await dialog.getByRole("button", { name: "비교 닫기" }).click();
  await expect(page.getByRole("button", { name: "시설 비교 0/3" })).toBeDisabled();
  await expect.poll(() => [...events].sort()).toEqual([
    "COMPARISON_EXECUTED", "PARKING_SELECTED", "RECOMMENDATION_EXECUTED", "RECOMMENDATION_EXECUTED",
    "RECOMMENDATION_PRESET_CONFIRMED", "RECOMMENDATION_PRESET_CONFIRMED",
  ]);
});

test("선호 재확정 시 이전 추천 요청을 취소한다", async ({ page }) => {
  await setup(page);
  let calls = 0;
  const deferred = Promise.withResolvers<void>();
  await page.route(route, async r => {
    calls++;
    if (calls === 1) await deferred.promise;
    await r.fulfill({ json: evaluation(r.request().postDataJSON()) }).catch(() => {});
  });
  await page.goto(url);
  await open(page).click();
  const first = page.waitForRequest(r => r.url().endsWith("/recommendations/query"));
  await run(page).click();
  await first;
  const canceled = page.waitForEvent("requestfailed", { predicate: r => r.url().endsWith("/recommendations/query") });
  await open(page).click();
  await mode(page).selectOption("FEE");
  await run(page).click();
  await canceled;
  deferred.resolve();
  await expect(page.locator(".parking-row").first()).toContainText("추천 시설 4");
  expect(calls).toBe(2);
});
