import type { Metadata } from "next";
import { Suspense } from "react";
import { AnalyticsWorkspace } from "@/widgets/exploration-analytics/workspace";

export const metadata: Metadata = {
  title: "ParkPredict · 탐색 분석",
  description: "주차장 탐색 활동의 시계열과 시설별 공간 분포",
};

export default function AnalyticsPage() {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
  return <Suspense fallback={<main className="analytics-main"><h1>탐색 분석</h1><p role="status">분석 화면 불러오는 중</p></main>}>
    <AnalyticsWorkspace today={today} />
  </Suspense>;
}
