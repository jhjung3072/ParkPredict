import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { availabilityResult, availabilityRows } from "../fixtures/availability";
import { installKakaoFixture } from "../fixtures/kakao";
import { fixtureDetail, fixturePage } from "../fixtures/parking";
import { mockVectorTiles } from "../fixtures/vector";

test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

const refresh = (page: Page) => page.getByRole("button", { name: "현황 새로고침" });
const lookup = (page: Page) => page.getByRole("button", { name: "주차 현황 조회" });
const view = (page: Page) => page.locator(".availability-control");
const detail = (page: Page) => page.locator("#detail-content .facility-availability");
const style = (page: Page) => page.getByRole("combobox", { name: "지도 스타일", exact: true });
const host = (page: Page) => page.locator(".vector-host");
const queryPath = "**/api/v1/parking-lots/availability/query";
async function setup(page: Page) {
  await mockVectorTiles(page);
  await page.route("https://dapi.kakao.com/**", (route) => route.abort());
  await page.addInitScript(installKakaoFixture, {});
  await page.route(/\/api\/v1\/parking-lots(?:\/(?!availability)[^?]*)?(?:\?|$)/, (route) => {
    const url = new URL(route.request().url());
    const tail = url.pathname.split("/").at(-1);
    if (!tail || ["parking-lots", "map", "nearby"].includes(tail)) {
      const rows = url.searchParams.get("name") === "전환" ? availabilityRows.slice(2, 4) : availabilityRows;
      return route.fulfill({ json: fixturePage(rows) });
    }
    return route.fulfill({ json: fixtureDetail(availabilityRows.find((row) => row.id === tail) ?? availabilityRows[0]) });
  });
}

test("공단 보고 0면을 중립 지도로 표시하고 모바일에 관측 시각과 출처를 안내한다", async ({ page }) => {
  await setup(page);
  await page.route(queryPath, (route) => {
    const ids: string[] = route.request().postDataJSON().ids;
    const now = new Date().toISOString();
    return route.fulfill({ json: {
      queriedAt: now, cache: "HIT", issue: null,
      items: ids.map((id) => id === availabilityRows[0].id
        ? { id, status: "REPORTED", freshness: "UNKNOWN", source: "TS-15099883", totalSpaces: 42,
            reportedAvailableSpaces: 0, fetchedAt: now }
        : { id, status: "UNLINKED", freshness: "UNKNOWN" }),
    } });
  });
  await page.goto("/");
  await lookup(page).click();
  await expect(page.locator(".parking-row").first()).toContainText("보고 0면");
  await expect(detail(page)).toContainText("한국교통안전공단 주차정보");
  await expect(detail(page)).toContainText("원천 관측 시각이 없어");
  await expect(detail(page)).not.toContainText("만차");
  await expect(view(page)).toContainText("최신 0곳");
  await expect(host(page)).toHaveAttribute("data-rendered-availability", /neutral/, { timeout: 12_000 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "목록", exact: true }).click();
  await page.locator(".parking-row").first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("원천 보고 잔여면")).toBeVisible();
  await expect(sheet.getByText("서버 수신", { exact: false })).toBeVisible();
  expect(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze()).toMatchObject({ violations: [] });
});

test("명시 조회와 두 지도 상태, 만차 0, 미지원, 최신성, 스타일 전환", async ({ page }) => {
  await setup(page);
  let calls = 0;
  await page.route(queryPath, (route) => {
    calls++;
    return route.fulfill({ json: availabilityResult(route.request().postDataJSON().ids) });
  });
  await page.goto("/");
  await expect(host(page)).toHaveAttribute("data-loaded-style", "dark", { timeout: 12_000 });
  await expect(detail(page)).toContainText("미조회");
  expect(calls).toBe(0);
  await lookup(page).focus();
  await page.keyboard.press("Enter");
  await expect(view(page)).toContainText("최신 3곳 · 가용 23면");
  await expect(view(page)).toContainText("미지원 1곳 · 미확인 1곳");
  await expect(lookup(page)).toHaveCount(0);
  await expect(refresh(page)).toBeFocused();
  await expect(page.locator(".parking-row").nth(1)).toContainText(/0\/42면/);
  await expect(page.locator(".parking-row").nth(1)).toContainText("만차");
  await expect(page.locator(".parking-row").nth(2)).toContainText("현황 미지원");
  await expect(page.locator(".parking-row").nth(3)).toContainText("오래된 정보");
  await expect(detail(page)).toContainText("21면");
  await expect(detail(page).getByRole("progressbar")).toBeVisible();
  await expect(host(page)).toHaveAttribute("data-rendered-availability", /available.*full/, { timeout: 12_000 });
  await page.locator(".parking-row").nth(1).click();
  await expect(detail(page)).toContainText("만차");
  await expect(detail(page)).toContainText("0면");
  await style(page).selectOption("light");
  await expect(host(page)).toHaveAttribute("data-loaded-style", "light");
  await expect(host(page)).toHaveAttribute("data-rendered-availability", /full/);
  await style(page).selectOption("kakao");
  await expect(page.getByRole("region", { name: "카카오 지도" })).toBeVisible();
  const kakao = page.locator(".kakao-host");
  await expect(kakao.getByRole("button", { name: /지도: .*만차/ })).toBeVisible();
  const counts = await page.evaluate(() => ({ created: window.kakaoLedger.markers, redraws: window.kakaoLedger.redraws }));
  await refresh(page).click();
  await expect.poll(() => calls).toBe(2);
  await expect(refresh(page)).toBeEnabled();
  expect(await page.evaluate(() => ({ created: window.kakaoLedger.markers, redraws: window.kakaoLedger.redraws }))).toEqual(counts);
  await style(page).selectOption("dark");
  await expect(host(page)).toHaveAttribute("data-rendered-availability", /full/, { timeout: 12_000 });
  await page.getByRole("button", { name: "지도 확대" }).click();
  await page.evaluate(() => { window.dispatchEvent(new Event("focus")); window.dispatchEvent(new Event("online")); });
  expect(calls).toBe(2);
  expect(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze())
    .toMatchObject({ violations: [] });
});

test("이전 범위 요청을 취소하고 부분 장애·재시도와 360px 시트를 제공", async ({ page, baseURL }) => {
  await setup(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.context().addCookies([{ name: "parkpredict-map", value: "kakao", url: baseURL! }]);
  const old = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  let calls = 0;
  await page.route(queryPath, async (route) => {
    const ids: string[] = route.request().postDataJSON().ids;
    calls++;
    if (calls === 1) { started.resolve(); await old.promise; }
    await route.fulfill({ json: availabilityResult(ids, { issue: calls === 2 ? "REDIS_UNAVAILABLE" : null }) }).catch(() => {});
  });
  const canceled = page.waitForEvent("requestfailed", { predicate: (request) => request.url().endsWith("availability/query") });
  await page.goto("/");
  await page.getByRole("button", { name: "주차 조건", exact: true }).click();
  await lookup(page).click();
  await started.promise;
  await expect(view(page)).toContainText("현황 조회 중");
  await page.keyboard.press("Enter");
  expect(calls).toBe(1);
  await page.getByRole("button", { name: "목록", exact: true }).click();
  await page.getByRole("textbox", { name: "주차장 검색어" }).fill("전환");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page.locator(".parking-row")).toHaveCount(2);
  await canceled;
  old.resolve();
  await expect(lookup(page)).toBeEnabled();
  await lookup(page).click();
  await expect(view(page)).toContainText("현황 캐시 연결을 확인 중입니다.");
  await page.getByRole("button", { name: "현황 다시 시도" }).click();
  await expect(view(page)).toContainText("미지원 1곳");
  await page.locator(".parking-row").first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("현황 미지원", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "상세 닫기" }).click();
  await expect(page.locator(".parking-row").first()).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect(calls).toBe(3);
});

test("열린 화면에서 브라우저 타이머만으로 최신 표시가 만료된다", async ({ page, baseURL }) => {
  await setup(page);
  await page.context().addCookies([{ name: "parkpredict-map", value: "kakao", url: baseURL! }]);
  await page.clock.install();
  let calls = 0;
  await page.route(queryPath, (route) => {
    calls++;
    return route.fulfill({ json: availabilityResult(route.request().postDataJSON().ids, { freshMs: 4000 }) });
  });
  await page.goto("/");
  await lookup(page).click();
  await expect(detail(page)).toContainText("여유");
  await page.clock.fastForward(5000);
  await expect(detail(page)).toContainText("오래된 정보");
  await expect(detail(page)).toContainText("확인 불가");
  await page.clock.fastForward(5 * 60_000);
  await expect(detail(page)).toContainText("현황 미확인");
  expect(calls).toBe(1);
});
