import { expect, test } from "@playwright/test";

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
