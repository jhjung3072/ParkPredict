import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, screen } from "storybook/test";
import { delay, http, HttpResponse } from "msw";
import { Workspace } from "@/widgets/parking-explorer/workspace";
import { fixturePage } from "../tests/fixtures/parking";
import { rows } from "./fixtures";

const meta = {
  title: "Patterns/Explorer",
  component: Workspace,
  parameters: { fullPage: true, nextjs: { navigation: { pathname: "/" } } },
} satisfies Meta<typeof Workspace>;
export default meta;
type Story = StoryObj<typeof meta>;
const list = "/api/v1/parking-lots";
const selectedName = rows[0].name;
const emptyText = "조건에 맞는 주차장이 없습니다";
const failure = () => HttpResponse.json({ detail: "합성 목록 응답 오류" }, { status: 400 });

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: new RegExp(selectedName) })).toBeVisible();
    await expect(await canvas.findByRole("group", { name: "지도 범례" }, { timeout: 5000 })).toBeVisible();
  },
};

export const Detail: Story = {
  play: async ({ canvas, userEvent }) => {
    const mobileList = canvas.queryByRole("button", { name: /^목록$/ });
    if (mobileList) await userEvent.click(mobileList);
    await userEvent.click(await canvas.findByRole("button", { name: new RegExp(selectedName) }));
    const heading = await screen.findByRole("heading", { name: selectedName });
    await expect(heading).toBeVisible();
  },
};

export const MobileDetail: Story = {
  globals: { viewport: { value: "narrow", isRotated: false } },
  play: Detail.play,
};

export const MapLoading: Story = {
  parameters: { msw: [http.get("/map-styles/:style", () => delay("infinite"))] },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("지도 타일을 불러오는 중입니다.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "지도 확대" })).toBeDisabled();
  },
};

export const MapError: Story = {
  parameters: { msw: [http.get("/map-styles/:style", () => new HttpResponse(null, { status: 503 }))] },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("지도 스타일을 불러오지 못했습니다.")).toBeVisible();
    await expect(await canvas.findByRole("button", { name: new RegExp(selectedName) })).toBeVisible();
  },
};

export const Loading: Story = {
  parameters: { msw: [http.get(list, async () => { await delay("infinite"); return HttpResponse.json(fixturePage(rows)); })] },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("조회 중", { exact: true })).toBeVisible();
    await expect(canvas.getByLabelText("주차장 목록")).toHaveAttribute("aria-busy", "true");
  },
};

export const LoadingToReady: Story = {
  parameters: { msw: [http.get(list, async () => { await delay(350); return HttpResponse.json(fixturePage(rows)); })] },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("조회 중", { exact: true })).toBeVisible();
    await expect(await canvas.findByRole("button", { name: new RegExp(selectedName) })).toBeVisible();
    await expect(canvas.getByLabelText("주차장 목록")).toHaveAttribute("aria-busy", "false");
  },
};

export const Empty: Story = {
  parameters: { msw: [http.get(list, () => HttpResponse.json(fixturePage([])))] },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(emptyText)).toBeVisible();
    await expect(canvas.getByText("검색 초기화", { exact: true })).toBeVisible();
  },
};

export const Error: Story = {
  parameters: { msw: [http.get(list, failure)] },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("목록 조회 실패")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "다시 시도" })).toBeVisible();
  },
};

export const Retry: Story = {
  parameters: { msw: () => [http.get(list, failure, { once: true })] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "다시 시도" }));
    await expect(await canvas.findByRole("button", { name: new RegExp(selectedName) })).toBeVisible();
    await expect(canvas.queryByText("목록 조회 실패")).not.toBeInTheDocument();
  },
};
