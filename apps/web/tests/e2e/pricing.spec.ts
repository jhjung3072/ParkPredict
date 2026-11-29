import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { feeBatch, feeGraph, pricingRows } from "../fixtures/pricing";
import { installKakaoFixture } from "../fixtures/kakao";
import { fixtureDetail, fixturePage } from "../fixtures/parking";
import { mockVectorTiles } from "../fixtures/vector";

test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });
const batchPath = "**/parking-lots/fee-estimates/query";
const detail = (page: Page) => page.locator("#detail-content .fee-detail");
const mode = (page: Page) => page.getByRole("combobox", { name: "지도 표시 모드", exact: true });
const style = (page: Page) => page.getByRole("combobox", { name: "지도 스타일", exact: true });
const row = (page: Page, name: string) => page.locator(".parking-row").filter({ hasText: name });
const edit = (page: Page) => page.getByRole("button", { name: "주차 예정 조건", exact: true });
const commit = (page: Page) => page.getByRole("button", { name: "예상 요금 계산", exact: true });

async function basics(page: Page) {
  await mockVectorTiles(page);
  await page.route("https://dapi.kakao.com/**", (route) => route.abort());
  await page.addInitScript(installKakaoFixture, {});
  await page.route(/\/api\/v1\/parking-lots(?:\/(?!fee-estimates|availability)[a-f0-9-]{36}|\/(?:map|nearby))?(?:\?|$)/, (route) => {
    const url = new URL(route.request().url());
    const name = url.pathname.split("/").at(-1);
    if (["parking-lots", "map", "nearby"].includes(name ?? "")) {
      return route.fulfill({ json: fixturePage(url.searchParams.get("name") === "새 범위" ? [pricingRows[1]] : pricingRows) });
    }
    return route.fulfill({ json: fixtureDetail(pricingRows.find((item) => item.id === name) ?? pricingRows[0]) });
  });
}

test("조건 확정, 0원과 미확인, 가격순, 두 엔진과 그래프", async ({ page }) => {
  await basics(page);
  let batches = 0;
  let charts = 0;
  await page.route(batchPath, (route) => {
    batches++;
    return route.fulfill({ json: feeBatch(route.request().postDataJSON()) });
  });
  await page.route("**/fee-estimates/series", (route) => {
    charts++;
    const { arrivalAt, maxDurationMinutes } = route.request().postDataJSON();
    return route.fulfill({ json: feeGraph(new URL(route.request().url()).pathname.split("/").at(-3)!, arrivalAt, maxDurationMinutes) });
  });
  await page.goto("/");
  const ready = page.locator('.vector-host[data-loaded-style="dark"]');
  await expect(ready).toBeVisible({ timeout: 12_000 });
  await edit(page).focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("도착 예정일").fill("2026-12-01");
  await page.getByLabel("도착 예정 시각").fill("23:30");
  await page.getByRole("slider", { name: "주차 시간 조절" }).press("ArrowRight");
  await page.getByRole("button", { name: "1시간", exact: true }).click();
  await expect(page.getByText(/출차 예정.*00:30/)).toBeVisible();
  expect(batches).toBe(0);
  await commit(page).click();
  await expect(edit(page)).toBeFocused();
  await expect(page).toHaveURL(/feeMinutes=60/);
  await expect(mode(page)).toHaveValue("fee");
  await expect(detail(page)).toContainText("1,900원");
  await expect(detail(page)).toContainText("운영 시간과 일부 겹침");
  await expect(row(page,"나루 무료주차장")).toContainText("무료");
  await expect(row(page,"수목 혼합주차장")).toContainText("계산 불가");
  await row(page,"가람").click();
  await expect.poll(async () => Number(await ready.getAttribute("data-rendered-fees"))).toBeGreaterThan(0);
  await page.getByRole("button", { name: "불러온 범위 요금순" }).click();
  await expect(page.locator(".parking-row").first()).toContainText("나루 무료주차장");
  await expect(page.locator(".parking-row").last()).toContainText("계산 불가");
  await detail(page).getByRole("button", { name: "시간별 요금 그래프" }).click();
  await expect(page.getByText("31분부터 계산할 수 없는 구간이 있습니다.")).toBeVisible();
  await page.locator(".fee-chart svg").hover();
  await expect(page.locator(".fee-chart-tooltip")).toBeVisible();
  const chartControl = page.getByRole("slider", { name: "그래프 시간 살펴보기" });
  await chartControl.press("Home");
  await expect(chartControl).toHaveAttribute("aria-valuetext", /1분, 1,000원/);
  expect(charts).toBe(1);

  await style(page).selectOption("kakao");
  const kakao = page.getByRole("region", { name: "카카오 지도" });
  await expect(kakao.getByRole("button", { name: /지도: 가람.*1,900원/ })).toBeVisible();
  await mode(page).selectOption("base");
  await expect(kakao.getByRole("button", { name: "지도: 가람 공영주차장", exact: true })).toBeVisible();
  await mode(page).selectOption("availability");
  await expect(kakao.getByRole("button", { name: "지도: 가람 공영주차장", exact: true })).toBeVisible();
  await mode(page).selectOption("fee");
  await style(page).selectOption("light");
  await expect.poll(async () => Number(await page.locator('.vector-host[data-loaded-style="light"]').getAttribute("data-rendered-fees"))).toBeGreaterThan(0);
  expect(batches).toBe(1);
  expect(charts).toBe(1);
  expect(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).toMatchObject({ violations: [] });
  await row(page, "나루 무료주차장").click();
  await expect(detail(page)).toContainText("무료");
  await expect(page.locator(".fee-chart")).toHaveCount(0);
  await detail(page).getByRole("button", { name: "시간별 요금 그래프" }).click();
  const nextChart = page.getByRole("slider", { name: "그래프 시간 살펴보기" });
  await nextChart.press("Home");
  await expect(nextChart).toHaveAttribute("aria-valuetext", /1분, 0원/);
  expect(charts).toBe(2);
});

test("검색 범위 변경 시 이전 예상 요금을 취소하고 모바일에서 재시도한다", async ({ page, baseURL }) => {
  await basics(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.context().addCookies([{ name: "parkpredict-map", value: "kakao", url: baseURL! }]);
  const delayed = Promise.withResolvers<void>();
  let calls = 0;
  await page.route(batchPath, async (route) => {
    const turn = ++calls;
    if (turn === 1) await delayed.promise;
    if (turn === 2) await route.fulfill({ status: 503, json: { code: "DATABASE_UNAVAILABLE" } });
    else await route.fulfill({ json: feeBatch(route.request().postDataJSON()) }).catch(() => {});
  });
  const canceled = page.waitForEvent("requestfailed", { predicate: (request) => request.url().endsWith("/fee-estimates/query") });
  await page.goto("/?feeArrival=2026-12-01T11%3A00&feeMinutes=60");
  await expect.poll(() => calls).toBe(1);
  await page.getByRole("button", { name: "목록", exact: true }).click();
  await page.getByRole("textbox", { name: "주차장 검색어" }).fill("새 범위");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await canceled;
  delayed.resolve();
  await expect(page.getByText("이 범위의 요금 계산 실패")).toBeVisible();
  await expect(page.locator(".parking-row")).toHaveCount(1);
  await page.getByRole("button", { name: "요금 다시 계산" }).click();
  await expect(page.locator(".row-fees .row-count")).toContainText("무료");
  await page.locator(".parking-row").click();
  await expect(page.getByRole("dialog").getByRole("region", { name: "시설 예상 요금" })).toContainText("무료");
  await page.getByRole("button", { name: "상세 닫기" }).click();
  await expect(page.locator(".parking-row")).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect(calls).toBe(3);
});

test("300개 요금 갱신에서도 가상 목록 끝의 선택과 키보드 위치를 유지한다", async ({ page }) => {
  await basics(page);
  const rows = Array.from({ length: 300 }, (_, index) => ({ ...pricingRows[0],
    id: `c0000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, name: `시설 ${index + 1}` }));
  await page.route("**/api/v1/parking-lots/map?*", (route) => route.fulfill({ json: fixturePage(rows) }));
  await page.route(batchPath, (route) => {
    const input = route.request().postDataJSON();
    expect(input.ids).toHaveLength(300);
    return route.fulfill({ json: feeBatch(input) });
  });
  await page.goto("/?mode=bbox&west=126.96&south=37.54&east=127.01&north=37.58&feeArrival=2026-12-01T11%3A00&feeMinutes=60");
  const visible = page.locator(".parking-rows-virtual .parking-row");
  await expect(visible.first()).toContainText("1,900원");
  expect(await visible.count()).toBeLessThan(30);
  await visible.first().focus();
  await page.keyboard.press("End");
  const last = row(page, "시설 300");
  await expect(last).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await edit(page).click();
  await page.getByRole("button", { name: "2시간", exact: true }).click();
  await commit(page).click();
  await expect(last).toContainText("3,700원");
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect(last).toBeInViewport();
  expect(await visible.count()).toBeLessThan(30);
});

test("다음 페이지를 불러오면 저장된 주차 조건으로 새 UUID를 함께 계산한다", async ({ page }) => {
  await basics(page);
  await page.route("**/api/v1/parking-lots?*", (route) => {
    const next = new URL(route.request().url()).searchParams.has("cursor");
    return route.fulfill({ json: next ? fixturePage([pricingRows[1]]) : fixturePage([pricingRows[0]], "fee-page-2") });
  });
  const sizes: number[] = [];
  await page.route(batchPath, (route) => {
    const input = route.request().postDataJSON();
    sizes.push(input.ids.length);
    return route.fulfill({ json: feeBatch(input) });
  });
  await page.goto("/?feeArrival=2026-12-01T11%3A00&feeMinutes=60");
  await expect(row(page, "가람")).toContainText("1,900원");
  await row(page, "가람").click();
  await page.getByRole("button", { name: "더 보기" }).click();
  await expect(row(page, "나루 무료주차장")).toContainText("무료");
  await expect(row(page, "가람")).toHaveAttribute("aria-pressed", "true");
  await expect(row(page, "가람")).toContainText("1,900원");
  expect(sizes).toEqual([1, 2]);
});
