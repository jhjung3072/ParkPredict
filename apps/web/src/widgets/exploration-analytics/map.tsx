"use client";

import { browserError } from "@/shared/telemetry/browser";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Map as VectorMap, NavigationControl, type GeoJSONSource } from "maplibre-gl";
import type { Cell, Viewport } from "@/entities/exploration-analytics/api";
import { useTheme } from "@/features/theme-switch/theme";
import "maplibre-gl/dist/maplibre-gl.css";
import "@/shared/lib/maplibre-worker";

const sourceId = "analytics-activity";
const layerId = "analytics-activity-markers";
const selectionId = "analytics-activity-selection";
const styleUrl = (theme: string) => "/map-styles/parkpredict-" + theme + ".json";
type MarkerCollection = Extract<Parameters<GeoJSONSource["setData"]>[0], { type: "FeatureCollection" }>;

function dataFor(cells: Cell[]): MarkerCollection {
  return { type: "FeatureCollection", features: cells.map(cell => ({
    type: "Feature", id: cell.key, geometry: { type: "Point", coordinates: [cell.longitude, cell.latitude] },
    properties: { key: cell.key, count: cell.count },
  })) };
}

function update(map: VectorMap, data: MarkerCollection, selected: string) {
  const source = map.getSource<GeoJSONSource>(sourceId);
  if (source) {
    source.setData(data);
  } else {
    map.addSource(sourceId, { type: "geojson", data });
    map.addLayer({ id: layerId, type: "circle", source: sourceId, paint: {
      "circle-color": ["interpolate", ["linear"], ["get", "count"], 1, "#418bc1", 30, "#31bfb8", 100, "#e9aa50"],
      "circle-radius": ["interpolate", ["linear"], ["get", "count"], 1, 6, 30, 12, 100, 23, 350, 32],
      "circle-opacity": 0.84, "circle-stroke-width": 1, "circle-stroke-color": "#f0faff", "circle-stroke-opacity": 0.58,
    } });
    map.addLayer({ id: selectionId, type: "circle", source: sourceId, paint: {
      "circle-color": "transparent", "circle-radius": ["interpolate", ["linear"], ["get", "count"], 1, 8, 30, 14, 100, 25, 350, 34],
      "circle-stroke-width": 2.5, "circle-stroke-color": "#ffffff",
    } });
  }
  map.setFilter(selectionId, ["==", ["get", "key"], selected]);
}

function viewport(map: VectorMap): Viewport {
  const bounds = map.getBounds();
  const zoom = Math.floor(map.getZoom());
  const scale = zoom >= 13 ? 100_000 : 10_000;
  return {
    west: Math.floor(bounds.getWest() * scale) / scale, east: Math.ceil(bounds.getEast() * scale) / scale,
    south: Math.floor(bounds.getSouth() * scale) / scale, north: Math.ceil(bounds.getNorth() * scale) / scale, zoom,
  };
}

export function AnalyticsMap({ cells, selected, focus, onViewport, onSelect, onDrawn }: {
  cells: Cell[]; selected: string; focus?: { longitude: number; latitude: number };
  onViewport: (view: Viewport) => void; onSelect: (key: string) => void; onDrawn: (count: number) => void;
}) {
  const { theme } = useTheme();
  const [initialTheme] = useState(theme);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const instance = useRef<VectorMap | null>(null);
  const activeStyle = useRef(initialTheme);
  const collection = useMemo(() => dataFor(cells), [cells]);
  const latest = useRef({ collection, selected });
  const selectHandler = useRef(onSelect);
  const [drawnCount, setDrawnCount] = useState(0);
  const trackDraw = useCallback((map: VectorMap) => {
    const drawn = map.getLayer(layerId)
      ? new Set(map.queryRenderedFeatures({ layers: [layerId] }).map(feature => feature.properties.key)).size : 0;
    setDrawnCount(drawn);
    onDrawn(drawn);
  }, [onDrawn]);

  useEffect(() => { selectHandler.current = onSelect; }, [onSelect]);

  useEffect(() => {
    if (!root.current) return;
    let map: VectorMap;
    try {
      map = new VectorMap({
        container: root.current, style: styleUrl(initialTheme), center: [127.8, 36.15], zoom: 5.65,
        minZoom: 4, maxZoom: 18, maxBounds: [[113, 26], [143, 48]], renderWorldCopies: false,
        dragRotate: false, touchPitch: false, attributionControl: { compact: true },
        locale: { "NavigationControl.ZoomIn": "지도 확대", "NavigationControl.ZoomOut": "지도 축소" },
        localIdeographFontFamily: '"Malgun Gothic", "Noto Sans CJK KR", sans-serif',
      });
    } catch (error) {
      if (error instanceof Error && error.name !== "GPUInitializationError") browserError(error, "map-init");
      const failedTimer = window.setTimeout(() => setFailed(true), 0);
      return () => window.clearTimeout(failedTimer);
    }
    instance.current = map;
    activeStyle.current = initialTheme;
    let timer = 0;
    const report = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => onViewport(viewport(map)), 230);
    };
    const paint = () => {
      const { collection, selected } = latest.current;
      update(map, collection, selected);
      map.once("idle", () => trackDraw(map));
    };
    map.addControl(new NavigationControl({ showCompass: false }), "top-left");
    map.on("style.load", paint);
    map.on("moveend", report);
    map.on("webglcontextlost", () => setFailed(true));
    map.on("click", layerId, event => {
      const key = event.features?.[0]?.properties.key;
      if (typeof key === "string") selectHandler.current(key);
    });
    map.on("mouseenter", layerId, () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", layerId, () => { map.getCanvas().style.cursor = ""; });
    const canvas = map.getCanvas();
    canvas.setAttribute("aria-label", "탐색 활동 지도. 화살표로 이동하고 더하기 또는 빼기로 확대합니다.");
    report();
    return () => {
      window.clearTimeout(timer);
      instance.current = null;
      map.remove();
    };
  }, [attempt, initialTheme, onViewport, trackDraw]);

  useEffect(() => {
    const map = instance.current;
    if (!map || activeStyle.current === theme) return;
    activeStyle.current = theme;
    map.setStyle(styleUrl(theme), { diff: false });
  }, [theme, attempt]);

  useEffect(() => {
    const changed = latest.current.collection !== collection;
    latest.current = { collection, selected };
    const map = instance.current;
    if (map?.getSource<GeoJSONSource>(sourceId)) {
      if (changed) {
        map.getSource<GeoJSONSource>(sourceId)?.setData(collection);
        map.once("idle", () => trackDraw(map));
      }
      map.setFilter(selectionId, ["==", ["get", "key"], selected]);
    }
  }, [collection, selected, trackDraw]);

  useEffect(() => {
    if (focus) instance.current?.easeTo({ center: [focus.longitude, focus.latitude], zoom: 13, duration: 500 });
  }, [focus]);

  return <div className="analytics-map-host" data-drawn={drawnCount}>
    <div ref={root} className="analytics-canvas" />
    {failed ? <div className="analytics-map-notice"><p>지도 그래픽을 시작할 수 없습니다.</p>
      <button type="button" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>지도 다시 시작</button></div> : null}
  </div>;
}
