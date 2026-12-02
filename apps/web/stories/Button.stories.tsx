import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { Button } from "@/shared/ui/button";

const meta = {
  title: "Components/Button",
  component: Button,
  tags: ["autodocs"],
  args: { children: "검색 실행", onClick: fn() },
  argTypes: {
    variant: { control: "select", options: ["solid", "outline", "ghost"] },
    size: { control: "select", options: ["regular", "small", "icon"] },
    disabled: { control: "boolean" },
  },
} satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { variant: "solid" },
  play: async ({ canvas, userEvent, args }) => {
    const button = canvas.getByRole("button", { name: "검색 실행" });
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
};

export const Variants: Story = {
  render: () => <div style={{ display: "flex", gap: 8 }}>
    <Button variant="solid">검색</Button><Button variant="outline">필터</Button>
    <Button variant="ghost">초기화</Button><Button disabled>조회 중</Button>
  </div>,
};
