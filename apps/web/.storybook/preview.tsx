import type { Preview } from "@storybook/nextjs-vite";
import { mswLoader } from "msw-storybook-addon/csf3";
import { http, HttpResponse } from "msw";
import { setupWorker } from "msw/browser";
import { useGlobals } from "storybook/preview-api";
import { useLayoutEffect, type ReactNode } from "react";
import { Providers } from "../src/app/providers";
import { ThemeContext, type Theme } from "../src/features/theme-switch/theme";
import { fixtureHandlers } from "../stories/fixtures";
import "../src/app/globals.css";
import "../src/app/workspace.css";
import "../src/app/availability.css";
import "../src/app/pricing.css";
import "../src/app/recommendation.css";
import "../src/app/analytics/analytics.css";

const worker = setupWorker(
  ...fixtureHandlers,
  http.all("*", ({ request }) => {
    const url = new URL(request.url);
    if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return HttpResponse.error();
  }),
);
const loadFixtures = mswLoader(async () => {
  await worker.start({ onUnhandledRequest: "bypass", quiet: true });
  return worker;
});

function StoryProviders({ theme, toggle, full, children }: {
  theme: Theme; toggle: () => void; full: boolean; children: ReactNode;
}) {
  useLayoutEffect(() => {
    document.documentElement.lang = "ko";
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return <Providers initialTheme={theme} initialMapPreference="auto">
    <ThemeContext.Provider value={{ theme, toggle }}>
      <div data-story-content style={full ? undefined : { padding: 16, maxWidth: 840 }}>{children}</div>
    </ThemeContext.Provider>
  </Providers>;
}

const preview: Preview = {
  initialGlobals: { theme: "dark" },
  globalTypes: {
    theme: { description: "ParkPredict 테마", toolbar: { icon: "mirror", items: [
      { value: "dark", title: "다크" }, { value: "light", title: "라이트" },
    ] } },
  },
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true },
    a11y: {
      test: "error", context: "body",
      options: { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } },
    },
    viewport: { options: { narrow: { name: "360px 모바일", styles: { width: "360px", height: "800px" } } } },
    options: { storySort: { order: ["Foundations", "Components", "Product Components", "Patterns"] } },
  },
  loaders: [context => {
    const fixtures = context.parameters.msw;
    return typeof fixtures === "function"
      ? loadFixtures({ ...context, parameters: { ...context.parameters, msw: fixtures() } })
      : loadFixtures(context);
  }],
  decorators: [(Story, context) => {
    const [globals, updateGlobals] = useGlobals();
    const theme = globals.theme === "light" ? "light" : "dark";
    return <StoryProviders key={context.id} theme={theme}
      toggle={() => updateGlobals({ theme: theme === "dark" ? "light" : "dark" })}
      full={context.parameters.fullPage === true}><Story /></StoryProviders>;
  }],
};

export default preview;
