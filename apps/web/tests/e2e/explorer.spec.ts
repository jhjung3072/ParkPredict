import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import { alpha, beta, extra, fixtureDetail, fixturePage } from "../fixtures/parking";
import { mockVectorTiles } from "../fixtures/vector";

const parkingPath = "/api/v1/parking-lots";
test.beforeEach(async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "parkpredict-map", value: "kakao", url: baseURL! }]);
  await page.route("https://dapi.kakao.com/**", (route) => route.abort());
});

async function mock(page: Page, override?: (route: Route, url: URL) => Promise<boolean>) {
  await page.route((url) => url.pathname === parkingPath || url.pathname.startsWith(parkingPath + "/"), async (route) => {
    const url = new URL(route.request().url());
    if (await override?.(route, url)) return;
    if (url.pathname !== parkingPath) {
      await route.fulfill({ json: fixtureDetail(url.pathname.endsWith(beta.id) ? beta : alpha) });
      return;
    }
    const cursor = url.searchParams.get("cursor");
    const name = url.searchParams.get("name");
    const result = cursor ? fixturePage([extra])
      : name === "빈검색" ? fixturePage([])
      : name === "나루" || url.searchParams.get("feeType") === "FREE" ? fixturePage([beta])
      : fixturePage([alpha, beta], "next-page");
    await route.fulfill({ json: result });
  });
}

const result = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(name) });
const search = (page: Page) => page.getByRole("textbox", { name: "주차장 검색어" });
async function searchFor(page: Page, term: string) {
  await search(page).fill(term);
  await page.getByRole("button", { name: "검색", exact: true }).click();
}

test("360px 지도에서 조건과 설정을 펼치고 키보드로 돌아온다", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.context().addCookies([{ name: "parkpredict-map", value: "auto", url: baseURL! }]);
  await mockVectorTiles(page);
  await mock(page);
  await page.goto("/");
  await expect(page.locator('.interactive-map[data-map-ready="true"]')).toBeVisible();
  const canvas = await page.locator(".vector-host").boundingBox();
  expect(Math.min(800, canvas!.y + canvas!.height) - canvas!.y).toBeGreaterThanOrEqual(480);
  const conditions = page.getByRole("button", { name: "주차 조건", exact: true });
  const settings = page.getByRole("button", { name: "지도 설정", exact: true });
  const fee = page.getByRole("button", { name: "주차 예정 조건", exact: true });
  const style = page.getByRole("combobox", { name: "지도 스타일", exact: true });
  for (const control of [conditions, settings, page.getByRole("button", { name: "지도 확대", exact: true })]) {
    const area = await control.boundingBox();
    expect(area!.height).toBeGreaterThanOrEqual(44);
    expect(area!.width).toBeGreaterThanOrEqual(44);
  }
  await expect(fee).toBeHidden();
  await conditions.focus();
  await page.keyboard.press("Enter");
  await expect(fee).toBeVisible();
  await fee.focus();
  await page.keyboard.press("Escape");
  await expect(conditions).toBeFocused();
  await expect(fee).toBeHidden();
  await expect(style).toBeHidden();
  await settings.focus();
  await page.keyboard.press("Space");
  await style.focus();
  await page.keyboard.press("Escape");
  await expect(settings).toBeFocused();
  await expect(style).toBeHidden();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);
});

test("검색 링크, 뒤로·앞으로, 필터, 초기화와 커서 페이지", async ({ page }) => {
  await mock(page);
  await page.goto("/");
  await expect(result(page, alpha.name)).toBeVisible();
  await page.getByRole("button", { name: "더 보기" }).click();
  await expect(result(page, extra.name)).toBeVisible();
  await page.locator("summary").click();
  await page.getByLabel("요금 구분").selectOption("FREE");
  await page.getByRole("button", { name: "필터 적용" }).click();
  await expect(page).toHaveURL(/feeType=FREE/);
  await expect(result(page, alpha.name)).toHaveCount(0);
  await searchFor(page, "나루");
  await expect(result(page, beta.name)).toBeVisible();
  await page.reload();
  await expect(search(page)).toHaveValue("나루");
  await page.goBack();
  await expect(page).toHaveURL(/feeType=FREE$/);
  await expect(search(page)).toHaveValue("");
  await page.goForward();
  await expect(search(page)).toHaveValue("나루");
  await page.getByRole("button", { name: "검색 초기화" }).click();
  await expect(result(page, alpha.name)).toBeVisible();
  await page.goto("/?name=%EB%82%98%EB%A3%A8&sort=distance&minSpaces=-1");
  await expect(search(page)).toHaveValue("나루");
  await expect(page.getByLabel("정렬")).toHaveValue("id");
});

test("다크·라이트 복원, 키보드 단축키, 패널 축소와 리사이징", async ({ page }) => {
  await mock(page);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(10, 16, 26)");
  await expect(result(page, alpha.name)).toBeVisible();
  const left = page.locator("#left-panel");
  const divider = page.getByRole("separator", { name: "검색 패널 너비 조절" });
  const width = await left.evaluate((element) => element.getBoundingClientRect().width);
  await divider.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => left.evaluate((element) => element.clientWidth)).toBeGreaterThan(width);
  const edge = await divider.boundingBox();
  if (!edge) throw new Error("divider missing");
  await page.mouse.move(edge.x + 4, edge.y + 30);
  await page.mouse.down();
  await page.mouse.move(edge.x + 28, edge.y + 30, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => left.evaluate((element) => element.clientWidth)).toBeGreaterThan(width + 15);
  await page.getByRole("button", { name: "검색 패널 접기" }).click();
  await expect(search(page)).toBeHidden();
  await page.keyboard.press("/");
  await expect(search(page)).toBeFocused();
  await page.getByRole("button", { name: "상세 패널 접기" }).click();
  await expect(page.getByRole("button", { name: "상세 패널 펼치기" })).toBeVisible();
  await page.getByRole("button", { name: "상세 패널 펼치기" }).click();
  const right = page.locator("#right-panel");
  const rightWidth = await right.evaluate((element) => element.clientWidth);
  await page.getByRole("separator", { name: "상세 패널 너비 조절" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => right.evaluate((element) => element.clientWidth)).toBeGreaterThan(rightWidth);
  await page.getByRole("button", { name: "라이트 모드로 전환" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("모바일 상세 시트, 포커스 복원, 지도 전환과 가로 넘침", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await mock(page);
  await page.goto("/");
  await page.getByRole("button", { name: "목록", exact: true }).click();
  await expect(search(page)).toBeVisible();
  const facility = result(page, beta.name);
  await facility.click();
  const sheet = page.getByRole("dialog", { name: "주차장 상세" });
  await expect(sheet.getByRole("heading", { name: beta.name })).toBeVisible();
  await expect(sheet.getByText("30분 · 0원")).toBeVisible();
  await page.setViewportSize({ width: 360, height: 510 });
  const openSheet = await sheet.boundingBox();
  expect(openSheet && openSheet.y + openSheet.height).toBeLessThanOrEqual(511);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(facility).toBeFocused();
  await page.getByRole("button", { name: "지도 영역" }).click();
  await expect(page.getByRole("heading", { name: /Kakao 지도/ })).toBeVisible();
  await page.getByRole("button", { name: "목록", exact: true }).click();
  await expect(search(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.setViewportSize({ width: 720, height: 450 });
  await expect(search(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "지도 작업 영역" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(720);
});

test("오류 복구, 검색 결과 없음과 만료 커서를 분리한다", async ({ page }) => {
  let blocked = true;
  await mock(page, async (route, url) => {
    if (url.pathname !== parkingPath) return false;
    if (blocked) { await route.fulfill({ status: 400, json: { code: "INVALID_REQUEST" } }); return true; }
    if (url.searchParams.has("cursor")) { await route.fulfill({ status: 409, json: { code: "STALE_CURSOR" } }); return true; }
    return false;
  });
  await page.goto("/");
  await expect(page.getByText("목록 조회 실패")).toBeVisible();
  blocked = false;
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(result(page, alpha.name)).toBeVisible();
  await page.getByRole("button", { name: "더 보기" }).click();
  await expect(page.getByRole("button", { name: "첫 페이지 다시 조회" })).toBeVisible();
  await page.getByRole("button", { name: "첫 페이지 다시 조회" }).click();
  await expect(result(page, alpha.name)).toBeVisible();
  await expect(page.getByRole("button", { name: "더 보기" })).toBeVisible();
  await searchFor(page, "빈검색");
  await expect(page.getByText("조건에 맞는 주차장이 없습니다")).toBeVisible();
});

test("요청 역전에서 검색과 상세의 최신 선택을 표시한다", async ({ page }) => {
  const first = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const oldDetail = Promise.withResolvers<void>();
  const releaseDetail = Promise.withResolvers<void>();
  const canceled: string[] = [];
  page.on("requestfailed", (request) => {
    if (request.failure()?.errorText.includes("ABORTED")) canceled.push(request.url());
  });
  await mock(page, async (route, url) => {
    if (url.pathname === parkingPath && url.searchParams.get("name") === "이전") {
      first.resolve();
      await release.promise;
      await route.fulfill({ json: fixturePage([alpha]) }).catch(() => undefined);
      return true;
    }
    if (url.pathname.endsWith(alpha.id)) {
      oldDetail.resolve();
      await releaseDetail.promise;
      await route.fulfill({ json: fixtureDetail(alpha) }).catch(() => undefined);
      return true;
    }
    return false;
  });
  await page.goto("/");
  await expect(result(page, alpha.name)).toBeVisible();
  await oldDetail.promise;
  await result(page, beta.name).click();
  await expect(page.locator("#detail-content").getByRole("heading", { name: beta.name })).toBeVisible();
  releaseDetail.resolve();
  await searchFor(page, "이전");
  await first.promise;
  await searchFor(page, "나루");
  await expect(result(page, beta.name)).toBeVisible();
  release.resolve();
  await expect.poll(() => canceled.length).toBeGreaterThanOrEqual(1);
  await expect(result(page, alpha.name)).toHaveCount(0);
  await expect(page.locator("#detail-content").getByRole("heading", { name: beta.name })).toBeVisible();
});

test("대표 다크·라이트 및 모바일 상세의 WCAG AA 자동 검사", async ({ page }) => {
  await mock(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydration|did not match/i.test(message.text())) errors.push(message.text());
  });
  await page.goto("/");
  await expect(page.locator(".facility h3")).toBeVisible();
  const verify = async () => {
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
    expect(violations.map((entry) => ({ id: entry.id, nodes: entry.nodes.map((node) => node.target) }))).toEqual([]);
  };
  await verify();
  await page.getByRole("button", { name: "라이트 모드로 전환" }).click();
  await verify();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "목록", exact: true }).click();
  await result(page, beta.name).click();
  await expect(page.getByRole("dialog", { name: "주차장 상세" })).toBeVisible();
  await verify();
  expect(errors).toEqual([]);
});
