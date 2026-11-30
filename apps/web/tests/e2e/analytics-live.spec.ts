import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { components } from "@/shared/api/generated/parking";
import { installKakaoFixture } from "../fixtures/kakao";
import { mockVectorTiles } from "../fixtures/vector";

type Event = components["schemas"]["InteractionEventInput"];
const project = "parkpredict-step13";
const analytics = "/api/v1/analytics/events";
const radius = "/?mode=radius&origin=map&longitude=126.978&latitude=37.5665&radiusM=500";
const terms = "&feeArrival=2026-12-01T11%3A00&feeMinutes=60";

test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });
test.skip(process.env.PARKPREDICT_STEP13_PROJECT !== project, "격리된 STEP 13 Compose 스택에서만 실행합니다.");
test.setTimeout(90_000);

function docker(...args: string[]) {
  return execFileSync("docker", args, { encoding: "utf8", timeout: 20_000 });
}

function stored(events: Event[]) {
  const ids = events.map(({ eventId }) => {
    expect(eventId).toMatch(/^[a-f0-9-]{36}$/);
    return `'${eventId}'`;
  }).join(",");
  return docker("exec", `${project}-postgres-1`, "psql", "-XAt", "-U", "parkpredict", "-d", "parkpredict", "-c",
    `SELECT event_type FROM parkpredict.interaction_event WHERE event_id IN (${ids}) ORDER BY 1`).trim().split(/\r?\n/);
}

async function record(page: Page, eventType: Event["eventType"], act: () => Promise<void>, status = 202) {
  const response = page.waitForResponse(response => new URL(response.url()).pathname === analytics && response.status() === status
    && (response.request().postDataJSON() as Event).eventType === eventType);
  await act();
  return (await response).request().postDataJSON() as Event;
}

async function setup(page: Page) {
  await mockVectorTiles(page);
  await page.route("https://dapi.kakao.com/**", route => route.abort());
  await page.addInitScript(installKakaoFixture, {});
}

async function shot(page: Page, name: string) {
  const dir = process.env.PARKPREDICT_STEP13_SCREENSHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, name) });
}

test("실제 브라우저의 일곱 행동이 Kafka를 거쳐 DB에 저장된다", async ({ page }) => {
  await setup(page);
  const emitted: Event[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname === analytics) emitted.push(request.postDataJSON() as Event);
  });
  await page.goto("/?address=%EB%B6%80%EC%82%B0");
  await expect(page.locator(".parking-row").first()).toBeVisible();
  expect(emitted).toHaveLength(0);
  const search = await record(page, "PARKING_SEARCHED", () => page.getByRole("button", { name: "검색", exact: true }).click());
  expect(search.payload).toMatchObject({ mode: "BASIC", filters: ["ADDRESS"] });
  expect(JSON.stringify(search)).not.toContain("부산");
  const selection = await record(page, "PARKING_SELECTED", () => page.locator(".parking-row").first().click());
  const availability = await record(page, "AVAILABILITY_REQUESTED", () => page.getByRole("button", { name: "주차 현황 조회" }).click());
  await expect(page.locator(".parking-row").first()).toContainText("연동 미확인");

  await page.goto(radius);
  await expect(page.locator(".parking-row").first()).toBeVisible();
  const radial = await record(page, "PARKING_SEARCHED", () => page.getByRole("combobox", { name: "검색 반경" }).selectOption("1000").then(() => undefined));
  expect(radial.payload).toMatchObject({ mode: "RADIUS", radiusBand: "UP_TO_1_KM" });
  expect(JSON.stringify(radial)).not.toContain("126.978");
  const style = page.getByRole("combobox", { name: "지도 스타일", exact: true });
  await style.selectOption("kakao");
  const acknowledgedBeforeMovement = emitted.length;
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "지도 이동 테스트" }).click();
  expect(emitted).toHaveLength(acknowledgedBeforeMovement);
  await style.selectOption("dark");

  await page.getByRole("button", { name: "주차 예정 조건" }).click();
  await page.getByLabel("도착 예정일").fill("2026-12-01");
  await page.getByLabel("도착 예정 시각").fill("11:00");
  await page.getByRole("button", { name: "1시간", exact: true }).click();
  const fee = await record(page, "FEE_ESTIMATED", () => page.getByRole("button", { name: "예상 요금 계산" }).click());

  const open = page.getByRole("button", { name: "추천 조건", exact: true });
  const run = page.getByRole("button", { name: "추천 실행", exact: true });
  await open.click();
  await page.getByRole("combobox", { name: "추천 프리셋" }).selectOption("CUSTOM");
  const slider = page.getByRole("slider", { name: "접근성 가중치" });
  const beforeSlider = emitted.length;
  for (let i = 0; i < 30; i++) await slider.press("ArrowRight");
  expect(emitted).toHaveLength(beforeSlider);
  const preset = record(page, "RECOMMENDATION_PRESET_CONFIRMED", async () => {});
  const recommendation = await record(page, "RECOMMENDATION_EXECUTED", () => run.click());
  const preference = await preset;
  await expect(page.locator(".recommend-status")).toContainText("곳 평가");
  await shot(page, "dark-desktop.png");

  const compare = page.getByRole("button", { name: / 비교$/, exact: false });
  await compare.nth(0).click();
  await compare.nth(1).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const comparison = await record(page, "COMPARISON_EXECUTED", () => page.getByRole("button", { name: "시설 비교 2/3" }).click());
  await expect(page.getByRole("dialog", { name: "주차장 비교" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await shot(page, "dark-mobile-comparison.png");

  const events = [search, selection, availability, radial, fee, preference, recommendation, comparison];
  expect(emitted).toHaveLength(events.length);
  expect(new Set(emitted.map(event => event.eventId)).size).toBe(events.length);
  await expect.poll(() => stored(events)).toEqual(events.map(event => event.eventType).sort());
});

test("Kafka 중단 중 추천을 표시하고 복구 후 신규 행동을 저장한다", async ({ page, request }) => {
  await setup(page);
  await page.goto(radius + terms);
  await expect(page.locator(".parking-row").first()).toBeVisible();
  const run = async () => {
    await page.getByRole("button", { name: "추천 조건", exact: true }).click();
    await page.getByRole("button", { name: "추천 실행", exact: true }).click();
  };
  docker("stop", `${project}-kafka-1`);
  try {
    const service = process.env.PARKPREDICT_STEP13_API ?? "http://127.0.0.1:18081";
    await expect.poll(async () => (await request.get(service + "/actuator/health/analytics")).status()).toBe(503);
    const started = page.waitForResponse(response => response.url().endsWith("/recommendations/query") && response.status() === 200);
    const failed = await record(page, "RECOMMENDATION_EXECUTED", run, 503);
    await started;
    await expect(page.locator(".recommend-status")).toContainText("곳 평가");
    await expect(page.getByText("추천 요청에 실패했습니다.", { exact: false })).toHaveCount(0);
    expect(failed.eventType).toBe("RECOMMENDATION_EXECUTED");
  } finally {
    docker("start", `${project}-kafka-1`);
  }

  const service = process.env.PARKPREDICT_STEP13_API ?? "http://127.0.0.1:18081";
  await expect.poll(async () => (await request.get(service + "/actuator/health/analytics")).status(), { timeout: 25_000 }).toBe(200);
  const recovered = await record(page, "RECOMMENDATION_EXECUTED", run);
  await expect.poll(() => stored([recovered])).toEqual(["RECOMMENDATION_EXECUTED"]);
});
