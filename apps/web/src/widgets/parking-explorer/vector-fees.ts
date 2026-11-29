import type { GeoJSONSource, GeoJSONSourceDiff, Map as VectorMap } from "maplibre-gl";
import { feeLabel, type FeeIndex } from "@/entities/parking-lot/pricing";
import type { VectorStyle } from "./map-engine";
import type { ParkingFeatures } from "./vector-geojson";

const sourceId = "pp-fees";
export const feeLayers = ["pp-fee-label", "pp-fee-selected-label"] as const;
type PricePoint = { geometry: ParkingFeatures["features"][number]["geometry"]; label: string; selected: boolean };

export function createFeeLayer(map: VectorMap, style: VectorStyle, onError: () => void) {
  let prior = new Map<string, PricePoint>();
  let visible = false;

  function source() {
    const existing = map.getSource<GeoJSONSource>(sourceId);
    if (existing) return existing;
    map.addSource(sourceId, { type: "geojson", promoteId: "lotId", data: { type: "FeatureCollection", features: [] } });
    for (const [index, id] of feeLayers.entries()) {
      const isSelected = index === 1;
      map.addLayer({ id, type: "symbol", source: sourceId, minzoom: isSelected ? 6 : 16,
        filter: ["==", ["get", "selected"], isSelected],
        layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": isSelected ? 14 : 12,
          "text-anchor": "left", "text-offset": [1.15, 0], "text-padding": 3, "text-allow-overlap": isSelected,
          "text-ignore-placement": isSelected, "text-max-width": 16 },
        paint: { "text-color": style === "dark" ? "#dfd5ff" : "#442a78", "text-halo-color": style === "dark" ? "#191932" : "#f5efff",
          "text-halo-width": 2.2, "text-halo-blur": 0.4 },
      });
    }
    return map.getSource<GeoJSONSource>(sourceId);
  }

  return (points: ParkingFeatures, fees: FeeIndex, selected: string | null, display: boolean) => {
    if (!display) {
      if (visible) for (const id of feeLayers) map.setLayoutProperty(id, "visibility", "none");
      visible = false;
      return;
    }
    if (!fees.size && !prior.size) return;
    const active = source();
    if (!active) return;
    if (!visible) {
      for (const id of feeLayers) map.setLayoutProperty(id, "visibility", "visible");
      visible = true;
    }

    const next = new Map<string, PricePoint>();
    const add: NonNullable<GeoJSONSourceDiff["add"]> = [];
    const update: NonNullable<GeoJSONSourceDiff["update"]> = [];
    for (const { id, geometry } of points.features) {
      const fee = fees.get(id);
      if (!fee) continue;
      const point = { geometry, label: feeLabel(fee), selected: id === selected };
      next.set(id, point);
      const old = prior.get(id);
      if (!old) {
        add.push({ type: "Feature", id, geometry, properties: { lotId: id, label: point.label, selected: point.selected } });
        continue;
      }
      const moved = geometry.coordinates.some((coordinate, i) => coordinate !== old.geometry.coordinates[i]);
      const changed = old.label !== point.label || old.selected !== point.selected;
      if (moved || changed) {
        update.push({ id, ...(moved ? { newGeometry: geometry } : {}), ...(changed ? { addOrUpdateProperties: [
          { key: "label", value: point.label }, { key: "selected", value: point.selected },
        ] } : {}) });
      }
    }
    const remove = [...prior.keys()].filter((id) => !next.has(id));
    if (add.length || update.length || remove.length) {
      void active.updateData({ add, update, remove }).catch(() => {
        prior.clear();
        onError();
      });
    }
    prior = next;
  };
}
