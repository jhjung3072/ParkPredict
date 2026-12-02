import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Badge } from "@/shared/ui/badge";

const meta = {
  title: "Components/Badge", component: Badge, tags: ["autodocs"],
  args: { children: "공영", tone: "blue" },
  argTypes: { tone: { control: "select", options: ["default", "blue", "green", "amber"] } },
} satisfies Meta<typeof Badge>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const States: Story = {
  render: () => <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
    <Badge>미확인</Badge><Badge tone="blue">공영</Badge>
    <Badge tone="green">무료</Badge><Badge tone="amber">확인 필요</Badge>
  </div>,
};
