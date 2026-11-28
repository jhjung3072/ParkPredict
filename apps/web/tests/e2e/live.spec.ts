import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "parkpredict-map", value: "kakao", url: baseURL! }]);
  await page.route("https://dapi.kakao.com/**", (route) => route.abort());
});

test("실제 PostgreSQL 카탈로그의 검색, 커서, 요금 및 좌표 미제공 상세", async ({ page }) => {
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  const base = "/api/v1/parking-lots";
  const response = page.waitForResponse((request) => new URL(request.url()).pathname === base && request.ok());
  await page.goto("/");
  await response;
  await expect(page.locator(".parking-row")).toHaveCount(20);
  await page.getByRole("button", { name: "더 보기" }).click();
  await expect(page.locator(".parking-row")).toHaveCount(40);
  await page.goto("/?ownership=PUBLIC&validLocation=false&sort=spaces");
  await expect(page.locator(".parking-row").first()).toBeVisible();
  await expect(page.locator(".parking-row").first()).toContainText("공영");
  await expect(page.locator("#detail-content").getByText("좌표 미제공").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "주차 요금", exact: true })).toBeVisible();
  await expect(page.getByText("전국주차장정보표준데이터", { exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "주차장 검색어" }).fill("세종");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page).toHaveURL(/name=/);
  expect(failures).toEqual([]);
});

test("실제 PostGIS의 지도 경계와 반경 거리순을 Same-Origin으로 조회한다", async ({ page }) => {
  const base = "/api/v1/parking-lots";
  const area = page.waitForResponse((response) => new URL(response.url()).pathname === base + "/map" && response.ok());
  await page.goto("/?mode=bbox&west=126.96&south=37.545&east=127.005&north=37.585");
  const areaData = await (await area).json();
  expect(areaData.items.length).toBeGreaterThan(0);
  expect(areaData.items.length).toBeLessThanOrEqual(300);
  expect(areaData.nextCursor).toBeNull();
  expect(areaData.items.every((row: { longitude: number; latitude: number }) =>
    row.longitude >= 126.96 && row.longitude <= 127.005 && row.latitude >= 37.545 && row.latitude <= 37.585)).toBe(true);
  await expect(page.locator(".parking-row").first()).toBeVisible();
  const nearby = page.waitForResponse((response) => new URL(response.url()).pathname === base + "/nearby" && response.ok());
  await page.goto("/?mode=radius&longitude=126.978&latitude=37.5665&radiusM=500&origin=map");
  const nearbyData = await (await nearby).json();
  const distances: number[] = nearbyData.items.map((row: { distanceM: number }) => row.distanceM);
  expect(distances.length).toBeGreaterThan(0);
  expect(distances.every((distance, index) => distance >= (distances[index - 1] ?? 0) && distance <= 500)).toBe(true);
  await expect(page.locator(".parking-row").first()).toContainText(/m/);
  await expect(page.getByRole("combobox", { name: "검색 반경" })).toHaveValue("500");
});
