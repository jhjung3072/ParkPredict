import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen } from "storybook/test";
import {
  Comparison, RecommendationControls, RecommendationDetails, RecommendationOverview, type RankedItem,
} from "@/widgets/parking-explorer/recommendation-panel";
import { rankedItems, recommendation, terms } from "./fixtures";

const meta = { title: "Product Components/Recommendation" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const ranked: RankedItem[] = rankedItems.map((item, index) => ({ item, group: recommendation.groups[0], groupStart: index === 0 }));

const run = fn();
export const Presets: Story = {
  render: () => <div style={{ maxWidth: 420 }}><RecommendationControls enabled hasRadius hasTerms pending={false} onRun={run} /></div>,
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole("button", { name: "추천 조건" });
    await userEvent.click(trigger);
    await userEvent.selectOptions(canvas.getByRole("combobox", { name: "추천 프리셋" }), "DISTANCE");
    await userEvent.click(canvas.getByRole("button", { name: "추천 실행" }));
    await expect(run).toHaveBeenCalledWith({ mode: "DISTANCE", weights: { distance: 100, fee: 0, availability: 0 } });
    await expect(trigger).toHaveFocus();
    await userEvent.click(trigger);
  },
};

export const Result: Story = {
  render: () => <div style={{ maxWidth: 420 }}>
    <RecommendationOverview result={recommendation} />
    <RecommendationDetails value={ranked[0]} checked={false} full={false} onToggle={fn()} />
  </div>,
};

function Compare() {
  const [values, setValues] = useState(ranked);
  return <Comparison values={values} terms={terms} onOpen={() => {}}
    onRemove={id => setValues(current => current.filter(({ item }) => item.id !== id))}
    onClear={() => setValues([])} />;
}

const triggerName = "시설 비교 3/3";
export const OpenComparison: Story = {
  render: () => <Compare />,
  globals: { viewport: { value: "narrow", isRotated: false } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: triggerName }));
    const dialog = await screen.findByRole("dialog", { name: "주차장 비교" });
    await expect(dialog).toBeVisible();
    await expect(dialog.querySelectorAll("th[scope=col]")).toHaveLength(4);
  },
};

export const ComparisonKeyboard: Story = {
  render: OpenComparison.render,
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab();
    const trigger = canvas.getByRole("button", { name: triggerName });
    await expect(trigger).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "주차장 비교" });
    await expect(dialog).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect(trigger).toHaveFocus();
  },
};
