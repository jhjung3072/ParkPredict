import { expect, test } from "@playwright/test";

const fixedTime = new Date("2026-12-01T02:00:00Z");
const mobile = { width: 360, height: 800 };
const component = "[data-story-content]";
const variants = "components-button--variants";
const compare = "product-components-recommendation--open-comparison";
const explorer = "patterns-explorer--";
const analytics = "patterns-analytics--";
const cases = [
  { name: "buttons-dark", story: variants },
  { name: "buttons-light", story: variants, theme: "light" },
  { name: "badge-light", story: "components-badge--states", theme: "light" },
  { name: "availability", story: "product-components-parking--availability" },
  { name: "fees", story: "product-components-parking--fees" },
  { name: "selected-list", story: "product-components-parking--selected-and-long-name", ready: ".parking-row.is-selected" },
  { name: "recommendation-presets", story: "product-components-recommendation--presets", ready: "#recommend-settings:not([hidden])" },
  { name: "recommendation-result", story: "product-components-recommendation--result" },
  { name: "comparison-desktop", story: compare, ready: ".compare-dialog", full: true },
  { name: "comparison-360-light", story: compare, ready: ".compare-dialog", mobile: true, theme: "light", full: true },
  { name: "desktop-detail-map", story: explorer + "detail", ready: "#detail-content .facility-heading", map: true, full: true },
  // Chromium은 모바일 상세 제목의 글리프 경계에서 최대 250픽셀의 래스터 편차를 보였다.
  { name: "mobile-detail", story: explorer + "mobile-detail", ready: '[role="dialog"] .facility-heading',
    mobile: true, full: true, maxDiffPixels: 256 },
  { name: "loading", story: explorer + "loading", ready: '[aria-busy="true"] .list-skeleton', map: true, full: true },
  { name: "empty-light", story: explorer + "empty", text: "조건에 맞는 주차장이 없습니다", theme: "light", map: true, full: true },
  { name: "error", story: explorer + "error", text: "목록 조회 실패", map: true, full: true },
  { name: "analytics-dark", story: analytics + "dashboard", analytics: true, full: true },
  { name: "analytics-light", story: analytics + "light-dashboard", analytics: true, theme: "light", full: true },
];

for (const view of cases) {
  test(view.name, async ({ page }) => {
    if (view.mobile) await page.setViewportSize(mobile);
    await page.clock.setFixedTime(fixedTime);
    const theme = view.theme ?? "dark";
    await page.goto(`/iframe.html?id=${view.story}&viewMode=story&globals=theme:${theme}`);
    const root = page.locator(component);
    await expect(root).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    if (view.ready) await expect(page.locator(view.ready)).toBeVisible();
    if (view.text) await expect(page.getByText(view.text, { exact: true })).toBeVisible();
    if (view.map) {
      await expect(page.locator('.interactive-map[data-map-ready="true"]')).toBeVisible();
      await expect(page.getByRole("group", { name: "지도 범례" })).toBeVisible();
      await expect(page.getByRole("button", { name: "지도 확대", exact: true })).toBeEnabled();
      await expect(page.getByRole("button", { name: "지도 축소", exact: true })).toBeEnabled();
    }
    if (view.analytics) {
      await expect(page.getByRole("heading", { name: "시간별 활동" })).toBeVisible();
      await expect(page.locator('.analytics-map-host[data-drawn="1"]')).toBeVisible();
      await expect(page.getByText("합성 데모 데이터", { exact: false })).toBeVisible();
      await expect(page.locator(".analytics-summary dt")).toHaveCount(4);
      await expect(page.locator(".analytics-summary dt + dd")).toHaveCount(4);
    }
    if (view.mobile) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(mobile.width);
      await expect(page.getByRole("dialog").getByRole("button", { name: /닫기$/ })).toBeFocused();
    }
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.mouse.move(1, 1);
    const options = {
      animations: "disabled", caret: "hide", scale: "css",
      ...(view.maxDiffPixels === undefined ? {} : { maxDiffPixels: view.maxDiffPixels }),
    };
    if (view.full) {
      await expect(page).toHaveScreenshot(view.name + ".png", { ...options, fullPage: Boolean(view.analytics) });
    } else {
      await expect(root).toHaveScreenshot(view.name + ".png", options);
    }
    if (view.mobile && view.story === compare) {
      const dialog = page.getByRole("dialog", { name: "주차장 비교" });
      await expect(dialog.getByText("표를 좌우로 스크롤해 시설을 비교할 수 있습니다.")).toBeVisible();
      const close = await dialog.getByRole("button", { name: "비교 닫기" }).boundingBox();
      expect(close.height).toBeGreaterThanOrEqual(44);
      const table = dialog.getByRole("region", { name: "시설별 비교 표" });
      await table.focus();
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => table.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
    }
    if (view.story === explorer + "mobile-detail") {
      const dialog = page.getByRole("dialog", { name: "주차장 상세" });
      const heading = await dialog.getByRole("heading", { level: 3 }).textContent();
      const close = await dialog.getByRole("button", { name: "상세 닫기" }).boundingBox();
      expect(close.height).toBeGreaterThanOrEqual(44);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(page.getByRole("button", { name: new RegExp(heading) })).toBeFocused();
    }
  });
}
