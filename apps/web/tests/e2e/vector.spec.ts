import { expect, test, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { installKakaoFixture } from "../fixtures/kakao";
import { alpha, beta, extra, fixtureDetail, fixturePage } from "../fixtures/parking";
import { fixtureStyle, mockVectorTiles } from "../fixtures/vector";

test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

const rows = [{ ...alpha, longitude: 126.9779, latitude: 37.5665 }, { ...extra, longitude: 126.9781, latitude: 37.5665 }, beta];
const vector = (page: Page) => page.locator(".vector-host[data-rendered-parking]");
const style = (page: Page) => page.getByRole("combobox", { name: "지도 스타일", exact: true });
const selected = (page: Page) => page.locator(".parking-row[aria-pressed=true]");
const zone = (page: Page) => page.getByRole("button", { name: "이 지역에서 검색" });

async function setup(page: Page) {
  await mockVectorTiles(page);
  await page.route("https://dapi.kakao.com/**", (route) => route.abort());
  await page.addInitScript(installKakaoFixture, {});
  const requests: URL[] = [];
  await page.route(/\/api\/v1\/(parking-lots|places\/search)(\/|\?|$)/, async (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    const tail = url.pathname.split("/").at(-1);
    if (tail === "search") {
      await route.fulfill({ json: { items: [{ id: "fixture", name: "시험 목적지", address: "서울", roadAddress: "세종대로",
        longitude: 126.978, latitude: 37.5665 }], hasNext: false } });
      return;
    }
    if (tail === "nearby") {
      await route.fulfill({ json: fixturePage(rows.map((row) => ({ ...row, distanceM: 30 }))) });
      return;
    }
    if (tail === "map" || tail === "parking-lots") {
      await route.fulfill({ json: fixturePage(rows) });
      return;
    }
    await route.fulfill({ json: fixtureDetail(rows.find((row) => row.id === tail) ?? rows[0]) });
  });
  return requests;
}

test("기본 벡터 지도, 스타일·엔진 전환과 선택 유지, 명시적 영역 검색", async ({ page }) => {
  const requests = await setup(page);
  let kakaoScripts = 0;
  page.on("request", (request) => { if (new URL(request.url()).hostname === "dapi.kakao.com") kakaoScripts++; });
  await page.goto("/");
  await expect(vector(page)).toBeVisible({ timeout: 12_000 });
  await expect.poll(async () => Number(await vector(page).getAttribute("data-rendered-parking"))).toBe(1);
  expect(kakaoScripts).toBe(0);
  expect(await page.locator(".kakao-host").count()).toBe(0);
  await expect(style(page)).toHaveValue("auto");
  const mapCanvas = page.locator(".vector-host canvas");
  const canvas = await mapCanvas.elementHandle();
  const box = await mapCanvas.boundingBox();
  if (!box) throw Error("canvas missing");
  await mapCanvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect.poll(async () => Number(await vector(page).getAttribute("data-rendered-parking"))).toBeGreaterThanOrEqual(2);
  await mapCanvas.click({ position: { x: box.width / 2 + 9, y: box.height / 2 } });
  await expect(page.locator('.vector-host[data-rendered-selection="true"]')).toBeVisible();
  await expect(selected(page)).toContainText(extra.name);
  await page.locator(".parking-row").filter({ hasText: extra.name }).click();
  await expect(selected(page)).toContainText(extra.name);
  await expect(page.locator("#detail-content h3")).toHaveText(extra.name);
  await page.getByRole("button", { name: "라이트 모드로 전환" }).click();
  await expect(page.locator(".interactive-map")).toHaveAttribute("data-vector-style", "light");
  await expect(vector(page)).toBeVisible();
  expect(await mapCanvas.evaluate((node, before) => node === before, canvas)).toBe(true);
  await expect(selected(page)).toContainText(extra.name);
  expect(requests.filter(({ pathname }) => pathname.endsWith("/map"))).toHaveLength(0);
  await zone(page).click();
  await expect(page).toHaveURL(/mode=bbox/);
  await expect.poll(() => requests.filter(({ pathname }) => pathname.endsWith("/map")).length).toBe(1);
  await page.locator(".parking-row").filter({ hasText: extra.name }).click();
  await style(page).selectOption("kakao");
  await expect(page.getByRole("region", { name: "카카오 지도" })).toBeVisible();
  await expect(mapCanvas).toHaveCount(0);
  await expect(selected(page)).toContainText(extra.name);
  await expect(page.getByRole("button", { name: "3D 지도" })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.kakaoLedger.listeners)).toBeGreaterThan(0);
  await style(page).selectOption("dark");
  await expect(page.locator('.vector-host[data-loaded-style="dark"]')).toBeVisible();
  await expect(mapCanvas).toHaveCount(1);
  await expect(page.locator(".kakao-host")).toHaveCount(0);
  expect(await page.evaluate(() => window.kakaoLedger.listeners)).toBe(0);
  expect(requests.filter(({ pathname }) => pathname.endsWith("/map"))).toHaveLength(1);
  await expect(selected(page)).toContainText(extra.name);
});

test("빠른 스타일 전환, 공간 데이터 복원, CSS 리사이즈와 3D 도구", async ({ page }) => {
  const requests = await setup(page);
  const delayed = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  await page.route("**/map-styles/parkpredict-light.json", async (route) => {
    started.resolve();
    await delayed.promise;
    await route.fulfill({ json: fixtureStyle(true) }).catch(() => {});
  });
  await page.goto("/");
  await expect(vector(page)).toBeVisible();
  const canvas = await page.locator(".vector-host canvas").elementHandle();
  await style(page).selectOption("light");
  await started.promise;
  await style(page).selectOption("dark");
  await expect(vector(page)).toBeVisible();
  delayed.resolve();
  await expect(page.locator(".interactive-map")).toHaveAttribute("data-vector-style", "dark");
  await expect(page.locator(".vector-host canvas")).toHaveCount(1);
  expect(await page.locator(".vector-host canvas").evaluate((node, before) => node === before, canvas)).toBe(true);
  const before = await page.locator(".vector-host").evaluate((host) => host.clientWidth);
  await page.getByRole("separator", { name: "검색 패널 너비 조절" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => page.locator(".vector-host").evaluate((host) => host.clientWidth)).toBeLessThan(before);
  const tilt = page.getByRole("button", { name: "3D 지도" });
  await tilt.focus();
  await page.keyboard.press("Enter");
  await expect(tilt).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".vector-host")).toHaveAttribute("data-pitch", "48");
  await page.getByRole("button", { name: "북쪽으로 정렬" }).click();
  await tilt.click();
  await expect(tilt).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".vector-host")).toHaveAttribute("data-pitch", "0");
  expect(requests.filter(({ pathname }) => pathname.endsWith("/map"))).toHaveLength(0);
  expect(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze())
    .toMatchObject({ violations: [] });
  await page.reload();
  await expect(style(page)).toHaveValue("dark");
  await expect(vector(page)).toBeVisible();
});

test("장소 반경을 현재 탐색에서 사용하고 공유 URL 및 새로고침으로 복원하지 않는다", async ({ page }) => {
  const requests = await setup(page);
  await page.goto("/?mode=radius&longitude=126.975&latitude=37.565&radiusM=500");
  await expect(page).toHaveURL((url) => url.search === "");
  const field = page.getByRole("combobox", { name: "목적지 이름 또는 주소" });
  await field.fill("서울시청");
  await field.press("Enter");
  await expect(page.getByText("장소 검색: 카카오맵 오픈 API")).toBeVisible();
  await field.press("ArrowDown");
  await field.press("Enter");
  await expect(page.getByRole("combobox", { name: "검색 반경" })).toHaveValue("500");
  await expect(page.getByText("30m").first()).toBeVisible();
  const result = requests.find(({ pathname }) => pathname.endsWith("/nearby"));
  expect(result?.searchParams.get("longitude")).toBe("126.978");
  expect(new URL(page.url()).search).toBe("");
  await style(page).selectOption("light");
  await expect(vector(page)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "검색 반경" })).toHaveValue("500");
  await page.reload();
  await expect(page.getByRole("combobox", { name: "검색 반경" })).toHaveCount(0);
  expect(requests.filter(({ pathname }) => pathname.endsWith("/nearby"))).toHaveLength(1);
});

test("WebGL을 사용할 수 없으면 목록과 명시적인 지도 대체 동작을 제공한다", async ({ page }) => {
  await setup(page);
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value: function (this: HTMLCanvasElement, type: string, ...options: unknown[]) {
        return /^webgl|experimental-webgl$/.test(type) ? null : Reflect.apply(getContext, this, [type, ...options]);
      },
    });
  });
  await page.goto("/");
  await expect(page.getByText(/WebGL을 사용할 수 없습니다/)).toBeVisible();
  await expect(page.locator(".parking-row").first()).toBeVisible();
  await page.getByRole("button", { name: "카카오 일반지도", exact: true }).click();
  await expect(page.getByRole("region", { name: "카카오 지도" })).toBeVisible();
  await expect(page.locator(".vector-host canvas")).toHaveCount(0);
});
