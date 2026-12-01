import { expect, test } from "@playwright/test";
import { mockVectorTiles } from "../fixtures/vector";

test.skip(process.env.PARKPREDICT_INTEGRATION_LIVE !== "1", "전용 통합 Compose 스택에서 실행합니다.");
test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

const root = "/api/v1/parking-lots";
const selected = "00000000-0016-4000-8000-000000000001";

test("생산 Chromium의 웹 프록시, PostGIS, 요금, 추천과 비교를 연결한다", async ({ page, request }) => {
  await mockVectorTiles(page);
  const filtered = await request.get(root + "?feeType=FREE&ownership=PUBLIC&limit=10");
  expect(filtered.ok()).toBe(true);
  expect((await filtered.json()).items).toHaveLength(2);

  const spatial = await request.get(root + "/map?west=126.975&south=37.564&east=126.984&north=37.57");
  expect(spatial.ok()).toBe(true);
  expect((await spatial.json()).items).toHaveLength(2);

  await page.goto("/?mode=radius&origin=map&longitude=126.978&latitude=37.5665&radiusM=1000");
  await expect(page.locator(".parking-row")).toHaveCount(2);
  await expect(page.locator(".vector-host")).toHaveAttribute("data-rendered-parking", /^[1-9]\d*$/);
  await page.locator(".parking-row").first().click();
  await expect(page.locator("#detail-content").getByRole("heading").first()).toBeVisible();

  await page.getByRole("button", { name: "주차 예정 조건", exact: true }).click();
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
  await page.getByLabel("도착 예정일").fill(today);
  await page.getByLabel("도착 예정 시각").fill("11:30");
  await page.getByRole("button", { name: "예상 요금 계산", exact: true }).click();
  await expect(page.locator("#detail-content .fee-detail")).toBeVisible();
  await page.getByRole("button", { name: "추천 조건" }).click();
  await page.getByRole("button", { name: "추천 실행", exact: true }).click();
  await expect(page.locator(".recommend-details").first()).toBeVisible();
  const choices = page.locator(".row-compare button");
  await choices.nth(0).click();
  await choices.nth(1).click();
  await page.getByRole("button", { name: "시설 비교 2/3" }).click();
  await expect(page.getByRole("dialog", { name: "주차장 비교" })).toBeVisible();
});

test("브라우저에서 보낸 Kafka 이벤트를 분석 API에서 읽고 오류 요청 ID를 확인한다", async ({ page, request }) => {
  await mockVectorTiles(page);
  await page.goto("/");
  const body = { eventId: "00000000-0016-4000-8000-000000000003", eventType: "PARKING_SELECTED",
    schemaVersion: 1, occurredAt: new Date().toISOString(), payload: { parkingLotId: selected, source: "LIST" } };
  const statuses = await page.evaluate(async event => {
    const publish = () => fetch("/api/v1/analytics/events", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event),
    });
    return [(await publish()).status, (await publish()).status];
  }, body);
  expect(statuses).toEqual([202, 202]);

  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date(body.occurredAt));
  const filters = new URLSearchParams({ origin: "BROWSER", from: today, to: today });
  await expect.poll(async () => {
    const response = await request.get("/api/v1/analytics/dashboard?" + filters);
    if (!response.ok()) return 0;
    return (await response.json()).report.summary.total;
  }, { timeout: 10_000 }).toBeGreaterThan(0);
  await page.goto("/analytics?" + filters);
  await expect(page.getByRole("heading", { name: "탐색 분석" })).toBeVisible();
  await expect(page.locator(".analytics-map-host")).toHaveAttribute("data-drawn", /^[1-9]\d*$/);

  const missing = await request.get(root + "/00000000-0016-4000-8000-000000000000");
  expect(missing.status()).toBe(404);
  const id = missing.headers()["x-request-id"];
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  expect((await missing.json()).requestId).toBe(id);
});
