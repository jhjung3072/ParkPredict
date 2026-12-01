import { defineConfig } from "@playwright/test";

const isolated = process.env.PARKPREDICT_STEP13_PROJECT === "parkpredict-step13";
const analytics = process.env.PARKPREDICT_STEP14_LIVE === "1";
const performance = process.env.PARKPREDICT_STEP15_LIVE === "1";
const integration = process.env.PARKPREDICT_INTEGRATION_LIVE === "1";
const port = integration ? 3316 : isolated ? 3301 : analytics ? 3302 : performance ? 3303 : 3000;
const baseURL = process.env.PARKPREDICT_WEB_URL || "http://127.0.0.1:" + port;

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*live.spec.ts",
  workers: 1,
  use: { baseURL,
    viewport: { width: 1440, height: 900 }, browserName: "chromium", trace: "retain-on-failure" },
  webServer: (integration || isolated || analytics || performance) && !process.env.PARKPREDICT_WEB_URL ? {
    command: "pnpm start --hostname 127.0.0.1 --port " + port, url: baseURL, timeout: 45_000,
    env: { PARKPREDICT_API_ORIGIN: integration ? "http://127.0.0.1:28080" : isolated ? (process.env.PARKPREDICT_STEP13_API ?? "http://127.0.0.1:18081")
      : ((performance ? process.env.PARKPREDICT_STEP15_API : process.env.PARKPREDICT_STEP14_API) ?? "http://127.0.0.1:8080") },
  } : undefined,
});
