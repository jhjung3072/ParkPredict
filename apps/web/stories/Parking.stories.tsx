import { useRef, useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { DetailContent } from "@/widgets/parking-explorer/parking-detail";
import { FeeDetail } from "@/widgets/parking-explorer/fee-detail";
import { FacilityAvailability } from "@/widgets/parking-explorer/parking-availability";
import { ParkingList } from "@/widgets/parking-explorer/parking-list";
import { fixtureDetail } from "../tests/fixtures/parking";
import { quote } from "../tests/fixtures/pricing";
import { availability, longLot, rows, terms } from "./fixtures";

const meta = { title: "Product Components/Parking" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Results({ initial, onSelect }: { initial: string; onSelect: (id: string) => void }) {
  const scroll = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(initial);
  return <div ref={scroll} style={{ maxWidth: 420 }}>
    <ParkingList rows={[longLot, ...rows.slice(1)]} selected={selected} onSelect={id => {
      setSelected(id);
      onSelect(id);
    }} scroll={scroll} availability={new Map(availability.map(item => [item.id, item]))}
      fees={new Map()} ranked={new Map()} showRanks={false} pricingActive={false} comparisonIds={[]} onCompare={() => {}} />
  </div>;
}

const select = fn();
export const SelectedAndLongName: Story = {
  render: () => <Results initial={longLot.id} onSelect={select} />,
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole("button", { name: new RegExp(longLot.name) })).toHaveAttribute("aria-pressed", "true");
    const second = canvas.getByRole("button", { name: new RegExp(rows[1].name) });
    second.focus();
    await userEvent.keyboard("{Enter}");
    await expect(second).toHaveFocus();
    await expect(second).toHaveAttribute("aria-pressed", "true");
    await expect(select).toHaveBeenCalledWith(rows[1].id);
  },
};

export const Availability: Story = {
  render: () => <div style={{ display: "grid", gap: 12, maxWidth: 440 }}>
    {availability.map(item => <FacilityAvailability key={item.id} item={item} />)}
  </div>,
};

export const Fees: Story = {
  render: () => <div style={{ display: "grid", gap: 12, maxWidth: 520 }}>
    {rows.map(lot => <FeeDetail key={lot.id} terms={terms} item={quote(lot.id, terms.durationMinutes)} />)}
  </div>,
};

export const DetailWithMissingData: Story = {
  render: () => <div style={{ maxWidth: 420 }}>
    <DetailContent lot={{ ...fixtureDetail(longLot), operatingHours: undefined, totalSpaces: null }}
      availability={availability[0]} terms={terms} fees={quote(longLot.id, 60)} />
  </div>,
};
