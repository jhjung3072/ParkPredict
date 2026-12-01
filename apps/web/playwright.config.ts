import { defineConfig } from "@playwright/test";

const activeServer = process.env.PARKPREDICT_E2E_URL;
const baseURL = activeServer ?? "http://127.0.0.1:3320";
const mode = process.env.PARKPREDICT_E2E_PRODUCTION === "1" ? "start" : "dev";

export default defineConfig({
  testDir: "./tests/e2e",
  testIgnore: "**/*live.spec.ts",
  workers: 2,
  use: { baseURL, viewport: { width: 1440, height: 900 }, browserName: "chromium", trace: "retain-on-failure" },
  webServer: activeServer ? undefined : { command: `pnpm ${mode} --hostname 127.0.0.1 --port 3320`, url: baseURL, timeout: 90_000,
    reuseExistingServer: !process.env.CI },
});
