import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/live.spec.ts",
  workers: 1,
  use: { baseURL: process.env.PARKPREDICT_WEB_URL ?? "http://127.0.0.1:3000",
    viewport: { width: 1440, height: 900 }, browserName: "chromium", trace: "retain-on-failure" },
});
