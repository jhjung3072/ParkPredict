import { fileURLToPath } from "node:url";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

export default defineConfig({
  publicDir: ".storybook/generated",
  optimizeDeps: { include: ["msw-storybook-addon/csf3", "msw/browser"] },
  plugins: [storybookTest({ configDir: fileURLToPath(new URL("./.storybook/", import.meta.url)) })],
  test: {
    name: "storybook",
    browser: {
      enabled: true, headless: true, viewport: { width: 1440, height: 900 }, instances: [{ browser: "chromium" }],
      provider: playwright({
        launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
        contextOptions: { locale: "ko-KR", timezoneId: "Asia/Seoul", reducedMotion: "reduce" },
      }),
    },
  },
});
