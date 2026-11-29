import type { Map as VectorMap } from "maplibre-gl";
import { expect, it, vi } from "vitest";
import { displayAvailability, type AvailabilityIndex } from "@/entities/parking-lot/availability";
import { vectorLayers } from "@/widgets/parking-explorer/vector-layers";
import { availabilityResult, availabilityRows } from "../fixtures/availability";

const now = Date.parse("2026-11-29T03:00:00Z");
const ids = availabilityRows.map(({ id }) => id);

it("0가용면을 만차로 보존하고 데이터 연령에 따라 조회 없이 상태를 변경한다", () => {
  const full = availabilityResult(ids, { now }).items[1];
  expect(displayAvailability(full, now)).toMatchObject({ status: "FULL", availableSpaces: 0 });
  expect(displayAvailability(full, now + 10 * 60_000)).toMatchObject({ status: "STALE", availableSpaces: null, occupiedSpaces: 42 });
  expect(displayAvailability(full, now + 14 * 60_000)).toMatchObject({ status: "UNKNOWN", availableSpaces: null, occupiedSpaces: null });
  expect(displayAvailability(full, now, true)).toMatchObject({ status: "STALE", availableSpaces: null });
});

it("현황만 바뀌면 MapLibre UUID Feature State를 갱신하고 공간 소스를 유지한다", () => {
  const sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
  const map = {
    getSource: (id: string) => sources.get(id),
    addSource: (id: string) => sources.set(id, { setData: vi.fn().mockResolvedValue(undefined) }),
    getLayer: () => undefined,
    addLayer: vi.fn(),
    setFeatureState: vi.fn(),
    removeFeatureState: vi.fn(),
  };
  const layer = vectorLayers(map as unknown as VectorMap, "dark", vi.fn());
  layer.attach();
  layer.update(availabilityRows, ids[0]);
  const initial = sources.get("pp-parking")!.setData;
  expect(initial).toHaveBeenCalledTimes(1);
  const result = availabilityResult(ids, { now });
  const index: AvailabilityIndex = new Map(result.items.map((item) => [item.id, item]));
  layer.update(availabilityRows, ids[0], undefined, index);
  expect(map.setFeatureState).toHaveBeenCalledTimes(6);
  layer.update(availabilityRows, ids[0], undefined, new Map(index));
  expect(map.setFeatureState).toHaveBeenCalledTimes(6);
  const changed = new Map(index);
  changed.set(ids[1], { ...result.items[1], status: "CONGESTED" });
  layer.update(availabilityRows, ids[0], undefined, changed);
  expect(map.setFeatureState).toHaveBeenCalledTimes(7);
  expect(initial).toHaveBeenCalledTimes(1);
  expect(sources.get("pp-selection")!.setData).toHaveBeenCalledTimes(1);
});
