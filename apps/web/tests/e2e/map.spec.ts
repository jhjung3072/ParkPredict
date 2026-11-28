import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { installKakaoFixture } from "../fixtures/kakao";
import { alpha, beta, extra, fixtureDetail, fixturePage } from "../fixtures/parking";

const base = "/api/v1/parking-lots";
const places = "/api/v1/places/search";
const destination = { id: "place-1", name: "서울역 테스트", address: "서울 중구", roadAddress: "서울 중구 한강대로", longitude: 126.97, latitude: 37.55 };
const outside = { ...extra, longitude: 127.02, latitude: 37.56 };
const second = { ...alpha, id: "00000000-0000-4000-8000-000000000004", name: "두 번째 시설", longitude: 126.981 };

test.beforeEach(async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "parkpredict-map", value: "kakao", url: baseURL! }]);
  await page.route("https://dapi.kakao.com/**", (route) => route.abort());
});

async function setup(page: Page, tiles = true) {
  await page.addInitScript(installKakaoFixture, { tiles });
  const requests: URL[] = [];
  await page.route(/\/api\/v1\/(parking-lots|places\/search)(\/|\?|$)/, async (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    const part = url.pathname.slice(base.length + 1);
    if (url.pathname === places) {
      if (url.searchParams.get("query") === "한도") {
        await route.fulfill({ status: 429, json: { code: "PLACE_QUOTA" } });
      } else {
        await route.fulfill({ json: { items: url.searchParams.get("query") === "없음" ? [] : [destination], hasNext: false } });
      }
    } else if (part === "map") {
      await route.fulfill({ json: { ...fixturePage(url.searchParams.has("feeType") ? [second] : [alpha, second, outside]), truncated: true } });
    } else if (part === "nearby") {
      const rows = url.searchParams.has("cursor") ? [{ ...outside, distanceM: 450 }] : [{ ...alpha, distanceM: 92 }];
      await route.fulfill({ json: fixturePage(rows, url.searchParams.has("cursor") ? null : "radius-next") });
    } else if (part) {
      const row = [alpha, beta, outside, second].find((item) => item.id === part) ?? { ...alpha, id: part };
      await route.fulfill({ json: fixtureDetail(row) });
    } else {
      await route.fulfill({ json: fixturePage([alpha, beta, second, outside]) });
    }
  });
  return requests;
}

const zoneSearch = (page: Page) => page.getByRole("button", { name: "이 지역에서 검색", exact: true });
const row = (page: Page, text: string) => page.locator(".parking-row").filter({ hasText: text });
const ledger = (page: Page) => page.evaluate(() => window.kakaoLedger);

test("지도 이동과 조회 확정을 분리하고 클러스터·선택·리사이징을 동기화한다", async ({ page }) => {
  const requests = await setup(page);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "카카오 지도" })).toBeVisible();
  await expect(page.getByRole("button", { name: "테스트 클러스터 3개" })).toBeVisible();
  const move = page.getByRole("button", { name: "지도 이동 테스트" });
  for (let i = 0; i < 5; i++) await move.click();
  expect(requests.filter(({ pathname }) => pathname === base + "/map")).toHaveLength(0);
  await zoneSearch(page).click();
  await expect(page).toHaveURL(/mode=bbox/);
  await expect(page.getByText(/최대 300건/)).toBeVisible();
  await expect(zoneSearch(page)).toBeDisabled();
  expect(requests.filter(({ pathname }) => pathname === base + "/map")).toHaveLength(1);
  const bboxURL = new URL(page.url());
  expect(Number(bboxURL.searchParams.get("west"))).toBeGreaterThan(126);
  expect(Number(bboxURL.searchParams.get("south"))).toBeGreaterThan(37);
  await page.getByRole("button", { name: "테스트 클러스터 3개" }).click();
  await page.getByRole("button", { name: "지도: " + second.name }).click();
  await expect(row(page, second.name)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#detail-content").getByRole("heading", { name: second.name })).toBeVisible();
  const before = await ledger(page);
  await row(page, outside.name).click();
  await expect(page.getByRole("button", { name: "지도: " + outside.name }).locator("img")).toHaveAttribute("src", /selected/);
  await expect.poll(async () => (await ledger(page)).pans).toBeGreaterThan(before.pans);
  // 키보드 패널 조절과 전체 지도 전환 후 같은 지도 인스턴스와 중심을 사용한다.
  const camera = await ledger(page);
  const separator = page.getByRole("separator", { name: "검색 패널 너비 조절" });
  await separator.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await ledger(page)).relayouts).toBeGreaterThan(camera.relayouts);
  expect((await ledger(page)).longitude).toBe(camera.longitude);
  await page.getByRole("button", { name: "전체 지도", exact: true }).click();
  await expect(page.locator("#left-panel")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#left-panel")).toBeVisible();
  expect((await ledger(page)).instances).toBe(1);
  await page.locator("summary").click();
  await page.getByLabel("요금 구분").selectOption("FREE");
  await page.getByRole("button", { name: "필터 적용" }).click();
  await expect(page).toHaveURL(/feeType=FREE.*mode=bbox/);
  await expect(row(page, outside.name)).toHaveCount(0);
  await page.goBack();
  await expect(row(page, outside.name)).toBeVisible();
  expect(requests.filter(({ pathname }) => pathname === base + "/map")).toHaveLength(2);
});

test("한글 조합, 장소 키보드 선택, 반경·거리·커서와 최신 범위를 검증한다", async ({ page }) => {
  const requests = await setup(page);
  await page.goto("/");
  const input = page.getByRole("combobox", { name: "목적지 이름 또는 주소" });
  await input.fill("서울역");
  await input.dispatchEvent("compositionstart");
  await input.press("Enter");
  expect(requests.filter(({ pathname }) => pathname === places)).toHaveLength(0);
  await input.dispatchEvent("compositionend");
  await input.press("Enter");
  await expect(page.getByRole("option", { name: /서울역 테스트/ })).toBeVisible();
  await input.press("ArrowDown");
  await expect(input).toHaveAttribute("aria-activedescendant", /options-0$/);
  await input.press("Enter");
  await expect.poll(() => requests.some(({ pathname, searchParams }) =>
    pathname.endsWith("/nearby") && searchParams.get("radiusM") === "500" && searchParams.get("longitude") === "126.97")).toBe(true);
  expect(new URL(page.url()).search).toBe("");
  await expect(page.getByText("92m")).toBeVisible();
  await expect(page.locator("[data-fixture-circle]")).toBeVisible();
  await page.getByRole("button", { name: "더 보기" }).click();
  await expect(page.getByText("450m")).toBeVisible();
  const select = page.getByRole("combobox", { name: "검색 반경" });
  await select.selectOption("1000");
  await expect.poll(() => requests.some(({ pathname, searchParams }) =>
    pathname.endsWith("/nearby") && searchParams.get("radiusM") === "1000")).toBe(true);
  expect(new URL(page.url()).search).toBe("");
  await expect(page.getByText("450m")).toHaveCount(0);
  await page.getByRole("button", { name: "지도 이동 테스트" }).click();
  expect(requests.filter(({ pathname, searchParams }) => pathname.endsWith("/nearby") && searchParams.has("cursor"))).toHaveLength(1);
  expect(requests.filter(({ pathname }) => pathname.endsWith("/nearby"))).toHaveLength(3);
  await expect(select).toHaveValue("1000");
  await expect.poll(async () => (await ledger(page)).radius).toBe(1000);
  expect(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).toMatchObject({ violations: [] });
  await input.fill("한도");
  await input.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "사용 한도" })).toBeVisible();
  expect(requests.filter(({ pathname }) => pathname === places)).toHaveLength(2);
});

test("가상 목록의 끝 항목을 키보드로 접근하고 지도 선택 시 같은 항목으로 스크롤한다", async ({ page }) => {
  await setup(page);
  const rows = Array.from({ length: 100 }, (_, index) => ({ ...alpha,
    id: `10000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, name: `시설 ${index + 1}` }));
  await page.route("**/api/v1/parking-lots/map?*", async (route) => {
    await route.fulfill({ json: fixturePage(rows) });
  });
  await page.goto("/?mode=bbox&west=126.96&south=37.54&east=127.01&north=37.58");
  const visible = page.locator(".parking-rows-virtual .parking-row");
  await expect(visible.first()).toBeVisible();
  expect(await visible.count()).toBeLessThan(30);
  await visible.first().focus();
  await page.keyboard.press("End");
  await expect(row(page, "시설 100")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(row(page, "시설 100")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "지도: 시설 100", exact: true }).locator("img")).toHaveAttribute("src", /selected/);
  await page.getByRole("button", { name: "지도: 시설 92", exact: true }).evaluate((element: HTMLButtonElement) => element.click());
  await expect(row(page, "시설 92")).toBeInViewport();
  await expect(row(page, "시설 92")).toHaveAttribute("aria-pressed", "true");
});

test("모바일 지도 탭 전환 후 인스턴스를 재사용하고 시설 시트와 필터를 표시한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.goto("/");
  const tab = page.getByRole("button", { name: "지도 영역", exact: true });
  await tab.click();
  await expect(page.getByRole("region", { name: "카카오 지도" })).toBeVisible();
  const center = await ledger(page);
  await page.getByRole("button", { name: "주차장 검색 및 필터" }).click();
  await expect(page.getByRole("textbox", { name: "주차장 검색어" })).toBeVisible();
  await page.getByRole("button", { name: "주차장 검색 및 필터" }).click();
  await page.getByRole("button", { name: "목록", exact: true }).click();
  await expect(page.getByRole("region", { name: "카카오 지도" })).toBeHidden();
  await tab.click();
  expect((await ledger(page)).instances).toBe(center.instances);
  expect((await ledger(page)).longitude).toBe(center.longitude);
  await page.getByRole("button", { name: "테스트 클러스터 3개" }).click();
  await page.getByRole("button", { name: "지도: " + alpha.name }).click();
  const sheet = page.getByRole("dialog", { name: "주차장 상세" });
  await expect(sheet.getByRole("heading", { name: alpha.name })).toBeVisible();
  expect((await ledger(page)).instances).toBe(center.instances);
  const handle = await sheet.locator(".sheet-heading").boundingBox();
  if (!handle) throw new Error("sheet header missing");
  await page.mouse.move(handle.x + 120, handle.y + 15);
  await page.mouse.down();
  await page.mouse.move(handle.x + 120, handle.y + 95, { steps: 6 });
  await page.mouse.up();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("region", { name: "카카오 지도" })).toBeVisible();
  await expect(page.getByRole("button", { name: "지도: " + alpha.name }).locator("img")).toHaveAttribute("src", /selected/);
  await page.getByRole("button", { name: "목록", exact: true }).click();
  await expect(row(page, alpha.name)).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("타일 타임아웃에서도 목록을 유지하고 지도 재시도로 복구한다", async ({ page }) => {
  await page.clock.install();
  await setup(page, false);
  await page.goto("/");
  await expect(row(page, alpha.name)).toBeVisible();
  await expect.poll(async () => (await ledger(page)).instances).toBe(1);
  await page.clock.fastForward(12_100);
  await expect(page.getByText(/지도 타일 응답이 지연/)).toBeVisible();
  await expect(row(page, alpha.name)).toBeVisible();
  await page.evaluate(installKakaoFixture, { tiles: true });
  await page.getByRole("button", { name: "지도 다시 연결" }).click();
  await expect(page.getByRole("region", { name: "카카오 지도" })).toBeVisible();
  await expect.poll(async () => (await ledger(page)).instances).toBe(1);
});
