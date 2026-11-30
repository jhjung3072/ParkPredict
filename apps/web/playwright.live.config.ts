import { defineConfig } from "@playwright/test";

const isolated = process.env.PARKPREDICT_STEP13_PROJECT === "parkpredict-step13";
const baseURL = process.env.PARKPREDICT_WEB_URL ?? (isolated ? "http://127.0.0.1:3301" : "http://127.0.0.1:3000");

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*live.spec.ts",
  workers: 1,
  use: { baseURL,
    viewport: { width: 1440, height: 900 }, browserName: "chromium", trace: "retain-on-failure" },
  webServer: isolated && !process.env.PARKPREDICT_WEB_URL ? {
    command: "pnpm start --hostname 127.0.0.1 --port 3301", url: baseURL, timeout: 45_000,
    env: { PARKPREDICT_API_ORIGIN: process.env.PARKPREDICT_STEP13_API ?? "http://127.0.0.1:18081" },
  } : undefined,
});
