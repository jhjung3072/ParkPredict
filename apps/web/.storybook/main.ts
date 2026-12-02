import type { StorybookConfig } from "@storybook/nextjs-vite";
import tailwind from "@tailwindcss/vite";

const config: StorybookConfig = {
  framework: "@storybook/nextjs-vite",
  stories: ["../stories/**/*.mdx", "../stories/**/*.stories.tsx"],
  addons: ["@storybook/addon-docs", "@storybook/addon-a11y", "@storybook/addon-vitest"],
  staticDirs: [{ from: "./generated", to: "/" }],
  core: { disableTelemetry: true },
  env: env => ({
    ...env, NEXT_PUBLIC_SENTRY_ENABLED: "false", NEXT_PUBLIC_SENTRY_DSN: "",
    NEXT_PUBLIC_KAKAO_JS_KEY: "",
  }),
  viteFinal: config => ({ ...config, plugins: [...(config.plugins ?? []), tailwind()] }),
};

export default config;
