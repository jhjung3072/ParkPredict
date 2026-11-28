import type { GeoJSONSource, LayerSpecification, Map as VectorMap } from "maplibre-gl";
import type { ParkingLot } from "@/entities/parking-lot/model";
import type { Spatial } from "@/entities/parking-lot/search";
import { spatialSignature, type VectorStyle } from "./map-engine";
import { destinationFeatures, parkingFeatures, sameParking } from "./vector-geojson";

const parking = "pp-parking";
const selection = "pp-selection";
const destination = "pp-destination";
export const cluster = "pp-parking-cluster";
const single = "pp-parking-point";
export const selectionPoint = "pp-selection-point";
export const parkingHitLayers = [cluster, single, selectionPoint];
export const buildingHeight = "pp-building-height";
const glyphs = ["Noto Sans Bold"];

export function vectorLayers(map: VectorMap, style: VectorStyle, onDataError: () => void) {
  let lastData = parkingFeatures([]);
  let lastRows: ParkingLot[] | undefined;
  let lastSelection = "";
  let lastDestination = "";
  let revision = 0;
  const halo = style === "dark" ? "#142437" : "#edf5f8";
  const text = style === "dark" ? "#ecf5ff" : "#20394c";
  function setData(source: GeoJSONSource, data: Parameters<GeoJSONSource["setData"]>[0]) {
    void source.setData(data).catch(onDataError);
  }

  function attach() {
    lastRows = undefined;
    lastData = parkingFeatures([]);
    lastSelection = lastDestination = "";
    revision++;
    if (!map.getSource(parking)) map.addSource(parking, { type: "geojson", data: lastData, promoteId: "lotId", cluster: true,
      clusterRadius: 48, clusterMaxZoom: 15, clusterMinPoints: 2 });
    if (!map.getSource(selection)) map.addSource(selection, { type: "geojson", data: lastData, promoteId: "lotId" });
    if (!map.getSource(destination)) map.addSource(destination, { type: "geojson", data: destinationFeatures() });

    const layers: LayerSpecification[] = [
      { id: "pp-radius-fill", source: destination, type: "fill", filter: ["==", ["get", "kind"], "radius"],
        paint: { "fill-color": "#9473d8", "fill-opacity": .15 } },
      { id: "pp-radius-line", source: destination, type: "line", filter: ["==", ["get", "kind"], "radius"],
        paint: { "line-color": style === "dark" ? "#c2a7f7" : "#7047ab", "line-width": 2, "line-dasharray": [3, 2] } },
      { id: cluster, source: parking, type: "circle", filter: ["has", "point_count"],
        paint: { "circle-color": "#245b89", "circle-radius": ["step", ["get", "point_count"], 14, 10, 17, 50, 21, 120, 24],
          "circle-stroke-color": "#a9d0ec", "circle-stroke-width": 1.5 } },
      { id: "pp-cluster-count", source: parking, type: "symbol", filter: ["has", "point_count"],
        layout: { "text-field": ["to-string", ["get", "point_count_abbreviated"]], "text-font": glyphs, "text-size": 12,
          "text-allow-overlap": true }, paint: { "text-color": "#ffffff" } },
      { id: single, source: parking, type: "circle", filter: ["!", ["has", "point_count"]],
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 8, 16, 10],
          "circle-color": "#216eae", "circle-stroke-color": "#d6edff", "circle-stroke-width": 1.5 } },
      { id: "pp-parking-letter", source: parking, type: "symbol", filter: ["!", ["has", "point_count"]],
        layout: { "text-field": "P", "text-font": glyphs, "text-size": 12, "text-allow-overlap": true },
        paint: { "text-color": "#ffffff" } },
      { id: selectionPoint, source: selection, type: "circle",
        paint: { "circle-radius": 12, "circle-color": "#ffd37e", "circle-stroke-color": "#713d11", "circle-stroke-width": 2 } },
      { id: "pp-selection-letter", source: selection, type: "symbol",
        layout: { "text-field": "P", "text-font": glyphs, "text-size": 13, "text-allow-overlap": true },
        paint: { "text-color": "#34230e" } },
      { id: "pp-selection-label", source: selection, type: "symbol",
        layout: { "text-field": ["get", "name"], "text-font": glyphs, "text-size": 12, "text-anchor": "bottom",
          "text-offset": [0, -1.65], "text-max-width": 13, "text-allow-overlap": true },
        paint: { "text-color": text, "text-halo-color": halo, "text-halo-width": 2 } },
      { id: "pp-destination-point", source: destination, type: "symbol", filter: ["==", ["get", "kind"], "destination"],
        layout: { "text-field": "◆", "text-font": glyphs, "text-size": 25, "text-allow-overlap": true },
        paint: { "text-color": style === "dark" ? "#c5a1ff" : "#6737a3", "text-halo-color": halo, "text-halo-width": 2 } },
    ];
    for (const layer of layers) if (!map.getLayer(layer.id)) map.addLayer(layer);
  }

  return {
    attach,
    update(rows: ParkingLot[], id: string | null, spatial?: Spatial) {
      if (rows !== lastRows) {
        lastRows = rows;
        const data = parkingFeatures(rows);
        const source = map.getSource<GeoJSONSource>(parking);
        if (source && !sameParking(lastData, data)) {
          revision++;
          lastData = data;
          setData(source, data);
        }
      }
      const feature = lastData.features.find((item) => item.id === id);
      const row = feature && rows.find((item) => item.id === feature.id);
      const key = row && feature ? JSON.stringify([row.id, row.name, feature.geometry.coordinates]) : "";
      const selectedSource = map.getSource<GeoJSONSource>(selection);
      if (selectedSource && key !== lastSelection) {
        lastSelection = key;
        setData(selectedSource, { type: "FeatureCollection", features: feature && row
          ? [{ ...feature, properties: { lotId: row.id, name: row.name } }] : [] });
      }
      const nextDestination = spatial?.mode === "radius" ? spatialSignature(spatial) : "";
      const destinationSource = map.getSource<GeoJSONSource>(destination);
      if (destinationSource && nextDestination !== lastDestination) {
        lastDestination = nextDestination;
        setData(destinationSource, destinationFeatures(spatial));
      }
    },
    source: () => map.getSource<GeoJSONSource>(parking),
    revision: () => revision,
  };
}
