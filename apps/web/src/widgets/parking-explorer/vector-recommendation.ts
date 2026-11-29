import type { GeoJSONSource, Map as VectorMap } from "maplibre-gl";
import type { MapLabels } from "@/entities/parking-lot/recommendation";
import type { ParkingFeatures } from "./vector-geojson";
import type { VectorStyle } from "./map-engine";

const sourceId = "pp-recommendations";
export const recommendationLayer = "pp-recommendation-label";

export function createRecommendationLayer(map: VectorMap, style: VectorStyle, onError: () => void) {
  let prior = "";
  return (points: ParkingFeatures, labels: MapLabels) => {
    const features = points.features.flatMap(point => {
      const label = labels.get(point.id);
      return label ? [{ ...point, properties: { label, priority: Number(label.at(-1)) + (label.startsWith("비교") ? 0 : 3) } }] : [];
    });
    const key = JSON.stringify(features);
    if (key === prior || (!features.length && !map.getSource(sourceId))) return;
    prior = key;
    const data = { type: "FeatureCollection" as const, features };
    const current = map.getSource<GeoJSONSource>(sourceId);
    if (current) {
      void current.setData(data).catch(() => { prior = ""; onError(); });
      return;
    }
    map.addSource(sourceId, { type: "geojson", data });
    map.addLayer({ id: recommendationLayer, type: "symbol", source: sourceId,
      layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": 13,
        "text-variable-anchor": ["bottom", "top", "left", "right"], "text-radial-offset": 1.12, "symbol-sort-key": ["get", "priority"] },
      paint: { "text-color": style === "dark" ? "#abf0ff" : "#075170", "text-halo-color": style === "dark" ? "#0b1d29" : "#f0fcff",
        "text-halo-width": 2.4 },
    });
  };
}
