import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "catalog.spec.mjs",
  snapshotPathTemplate: "{testDir}/baselines/{arg}{ext}",
  updateSnapshots: "none",
  forbidOnly: true,
  fullyParallel: true,
  workers: 2,
  reporter: "list",
  expect: { timeout: 10_000, toHaveScreenshot: { threshold: 0.1, maxDiffPixels: 3 } },
  use: {
    browserName: "chromium", baseURL: "http://127.0.0.1:6006",
    viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1,
    locale: "ko-KR", timezoneId: "Asia/Seoul", reducedMotion: "reduce",
    launchOptions: { args: [
      "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
      "--disable-lcd-text", "--disable-font-subpixel-positioning",
    ] },
  },
  webServer: { command: "node serve.mjs", url: "http://127.0.0.1:6006", timeout: 30_000 },
});
