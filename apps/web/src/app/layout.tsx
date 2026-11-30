import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Providers } from "./providers";
import type { Theme } from "@/features/theme-switch/theme";
import { mapPreferenceCookie, readMapPreference } from "@/shared/lib/map-preference";
import "./globals.css";
import "./workspace.css";
import "./availability.css";
import "./pricing.css";
import "./recommendation.css";
import "./analytics/analytics.css";

export const metadata: Metadata = {
  title: "ParkPredict · 주차장 탐색",
  description: "실시간 주차 정보 및 맞춤형 주차장 추천 플랫폼 ParkPredict의 전국 주차장 탐색",
  icons: { icon: "/parkpredict.svg" },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const store = await cookies();
  const theme: Theme = store.get("parkpredict-theme")?.value === "light" ? "light" : "dark";
  return <html lang="ko" data-theme={theme}><body>
    <Providers initialTheme={theme} initialMapPreference={readMapPreference(store.get(mapPreferenceCookie)?.value)}>{children}</Providers>
  </body></html>;
}
