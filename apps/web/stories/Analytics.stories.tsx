import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { http, HttpResponse } from "msw";
import { AnalyticsWorkspace } from "@/widgets/exploration-analytics/workspace";
import { report, time } from "./fixtures";

const meta = {
  title: "Patterns/Analytics",
  component: AnalyticsWorkspace,
  args: { today: "2026-12-01" },
  parameters: { fullPage: true, nextjs: { navigation: { pathname: "/analytics",
    query: { from: "2026-11-29", to: "2026-12-01", origin: "DEMO" },
  } } },
} satisfies Meta<typeof AnalyticsWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Dashboard: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "시간별 활동" })).toBeVisible();
    await expect(canvas.getByText("한국 표준시 기준")).toBeVisible();
    await expect(canvas.getByLabelText("데이터 출처")).toHaveValue("DEMO");
  },
};

export const LightDashboard: Story = {
  globals: { theme: "light" },
  play: Dashboard.play,
};

export const Empty: Story = {
  parameters: { msw: [http.get("/api/v1/analytics/dashboard", () => HttpResponse.json({
    queriedAt: time, report: {
      ...report, summary: { ...report.summary, total: 0, referencedEvents: 0, locatedEvents: 0, latestProcessedAt: null },
      types: [], daily: [], facilities: [], regions: [],
      hours: report.hours.map(row => ({ ...row, count: 0 })),
      weekdays: report.weekdays.map(row => ({ ...row, count: 0 })),
    },
  }))] },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "선택한 조건에 탐색 활동이 없습니다" })).toBeVisible();
  },
};
