import type { ExpressionSpecification, GeoJSONSource, LayerSpecification, Map as VectorMap } from "maplibre-gl";
import { availabilityTone, emptyAvailability, toneDetails,
  type AvailabilityIndex, type AvailabilityTone } from "@/entities/parking-lot/availability";
import type { ParkingLot } from "@/entities/parking-lot/model";
import { emptyFees, type FeeIndex } from "@/entities/parking-lot/pricing";
import type { Spatial } from "@/entities/parking-lot/search";
import { spatialSignature, type VectorStyle } from "./map-engine";
import { destinationFeatures, parkingFeatures, sameParking } from "./vector-geojson";
import { createFeeLayer } from "./vector-fees";
import { createRecommendationLayer } from "./vector-recommendation";
import { emptyMapLabels, type MapLabels } from "@/entities/parking-lot/recommendation";

const parking = "pp-parking";
const selection = "pp-selection";
const destination = "pp-destination";
export const cluster = "pp-parking-cluster";
const single = "pp-parking-point";
export const selectionPoint = "pp-selection-point";
export const parkingHitLayers = [cluster, single, selectionPoint];
export const buildingHeight = "pp-building-height";
const glyphs = ["Noto Sans Bold"];
const nonCluster: ExpressionSpecification = ["!", ["has", "point_count"]];
const state: ExpressionSpecification = ["coalesce", ["feature-state", "availability"], ""];
const fill = (base: string): ExpressionSpecification => ["match", state,
  "available", toneDetails.available.fill, "congested", toneDetails.congested.fill,
  "full", toneDetails.full.fill, "neutral", toneDetails.neutral.fill, base];

function statusSymbols(source: string): LayerSpecification[] {
  return Object.entries(toneDetails).map(([tone, { symbol }]) => ({
    id: `${source}-state-${tone}`, type: "symbol", source,
    ...(source === parking ? { filter: nonCluster } : {}),
    layout: { "text-field": symbol, "text-font": glyphs, "text-size": source === selection ? 15 : 13,
      "text-allow-overlap": true, "text-ignore-placement": true },
    paint: { "text-color": "#fff", "text-opacity": ["case", ["==", state, tone], 1, 0],
      "text-opacity-transition": { duration: 0 } },
  }));
}

export function vectorLayers(map: VectorMap, style: VectorStyle, onDataError: () => void) {
  const updateFees = createFeeLayer(map, style, onDataError);
  const updateRecommendation = createRecommendationLayer(map, style, onDataError);
  let lastData = parkingFeatures([]);
  let lastRows: ParkingLot[] | undefined;
  let lastSelection = "";
  let lastDestination = "";
  let tones = new Map<string, AvailabilityTone>();
  let selectedTone: { id: string; value: AvailabilityTone } | undefined;
  let statusLayersAdded = false;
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
    tones.clear();
    selectedTone = undefined;
    statusLayersAdded = false;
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
      { id: single, source: parking, type: "circle", filter: nonCluster,
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 8, 16, 10],
          "circle-color": fill("#216eae"), "circle-stroke-color": "#d6edff", "circle-stroke-width": 1.5 } },
      { id: "pp-parking-letter", source: parking, type: "symbol", filter: nonCluster,
        layout: { "text-field": "P", "text-font": glyphs, "text-size": 12, "text-allow-overlap": true, "text-ignore-placement": true },
        paint: { "text-color": "#ffffff", "text-opacity": ["case", ["==", state, ""], 1, 0],
          "text-opacity-transition": { duration: 0 } } },
      { id: selectionPoint, source: selection, type: "circle",
        paint: { "circle-radius": 12, "circle-color": fill("#ffd37e"),
          "circle-stroke-color": ["case", ["==", state, ""], "#713d11", "#ffd37e"], "circle-stroke-width": 2.5 } },
      { id: "pp-selection-letter", source: selection, type: "symbol",
        layout: { "text-field": "P", "text-font": glyphs, "text-size": 13, "text-allow-overlap": true, "text-ignore-placement": true },
        paint: { "text-color": "#34230e", "text-opacity": ["case", ["==", state, ""], 1, 0],
          "text-opacity-transition": { duration: 0 } } },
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

  function updateAvailability(availability: AvailabilityIndex, selectedId?: string) {
    if (!availability.size && !tones.size) return;
    const next = new Map<string, AvailabilityTone>();
    for (const feature of lastData.features) {
      const id = feature.properties.lotId;
      const tone = availabilityTone(availability.get(id));
      if (!tone) continue;
      next.set(id, tone);
      if (tones.get(id) !== tone) map.setFeatureState({ source: parking, id }, { availability: tone });
    }
    for (const id of tones.keys()) if (!next.has(id)) map.removeFeatureState({ source: parking, id }, "availability");
    tones = next;
    if (next.size && !statusLayersAdded) {
      for (const layer of statusSymbols(parking)) map.addLayer(layer, selectionPoint);
      for (const layer of statusSymbols(selection)) map.addLayer(layer, "pp-destination-point");
      statusLayersAdded = true;
    }
    const currentTone = selectedId ? next.get(selectedId) : undefined;
    if (selectedTone && (selectedTone.id !== selectedId || !currentTone)) {
      map.removeFeatureState({ source: selection, id: selectedTone.id }, "availability");
      selectedTone = undefined;
    }
    if (selectedId && currentTone && selectedTone?.value !== currentTone) {
      map.setFeatureState({ source: selection, id: selectedId }, { availability: currentTone });
      selectedTone = { id: selectedId, value: currentTone };
    }
  }

  return {
    attach,
    update(rows: ParkingLot[], id: string | null, spatial?: Spatial, availability: AvailabilityIndex = emptyAvailability,
      fees: FeeIndex = emptyFees, feeDisplay = false, labels: MapLabels = emptyMapLabels) {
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
      updateAvailability(availability, row?.id);
      updateFees(lastData, fees, row?.id ?? null, feeDisplay);
      updateRecommendation(lastData, labels);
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
