import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen } from "storybook/test";
import { SearchForm } from "@/features/parking-search/search-form";
import { Button } from "@/shared/ui/button";
import { Tip } from "@/shared/ui/tooltip";

const meta = { title: "Components/Search and tooltip" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const apply = fn();
export const SearchAndFilter: Story = {
  render: () => <div style={{ maxWidth: 340 }}><SearchForm criteria={{}} onApply={apply} /></div>,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText("필터", { exact: true }));
    await userEvent.selectOptions(canvas.getByLabelText("요금 구분"), "FREE");
    await userEvent.type(canvas.getByLabelText("주차장 검색어"), "나루");
    await userEvent.click(canvas.getByRole("button", { name: "필터 적용" }));
    await expect(apply).toHaveBeenCalledWith({ name: "나루", feeType: "FREE" });
  },
};

export const Tooltip: Story = {
  render: () => <Tip label="선택한 시설의 기준일"><Button>기준일</Button></Tip>,
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "기준일" })).toHaveFocus();
    await expect(await screen.findByRole("tooltip")).toHaveTextContent("선택한 시설의 기준일");
  },
};
