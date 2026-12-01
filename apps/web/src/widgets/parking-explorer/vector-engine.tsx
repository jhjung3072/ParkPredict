"use client";

import { browserError } from "@/shared/telemetry/browser";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { GPUInitializationError, Map as VectorMap, type FitBoundsOptions, type MapMouseEvent,
  type MapSourceDataEvent, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "@/shared/lib/maplibre-worker";
import { validBounds, type Bounds, type Spatial } from "@/entities/parking-lot/search";
import { reducedMotion, roundBounds, sameBounds, spatialSignature, start, type EngineProps, type VectorStyle } from "./map-engine";
import { lngLat, radiusRing } from "./vector-geojson";
import { buildingHeight, cluster, parkingHitLayers, selectionPoint, vectorLayers } from "./vector-layers";
import { feeLayers } from "./vector-fees";
import { recommendationLayer } from "./vector-recommendation";

type Runtime = {
  map: VectorMap;
  attach: boolean;
  overlay?: ReturnType<typeof vectorLayers>;
  style: VectorStyle;
  tileReady: boolean;
  assetError: boolean;
  contextLost: boolean;
  spatial: string;
  tilted: boolean;
};

function boundsOf(map: VectorMap): Bounds {
  const extent = map.getBounds();
  return roundBounds({ west: extent.getWest(), south: extent.getSouth(), east: extent.getEast(), north: extent.getNorth() });
}

function fit(map: VectorMap, bounds: Bounds, padding = 0) {
  if (!validBounds(bounds)) return;
  const options: FitBoundsOptions = { padding, duration: 0, bearing: map.getBearing(), pitch: map.getPitch(), maxZoom: 18 };
  map.fitBounds([[bounds.west, bounds.south], [bounds.east, bounds.north]], options);
}

function fitDestination(map: VectorMap, spatial?: Spatial) {
  if (spatial?.mode !== "radius") return;
  const ring = radiusRing(spatial, spatial.radiusM);
  const longitudes = ring.map(([x]) => x);
  const latitudes = ring.map(([, y]) => y);
  fit(map, { west: Math.min(...longitudes), south: Math.min(...latitudes),
    east: Math.max(...longitudes), north: Math.max(...latitudes) }, 32);
}

function isStyle(data: unknown): data is StyleSpecification {
  return typeof data === "object" && data !== null && "version" in data && data.version === 8
    && "sources" in data && typeof data.sources === "object" && data.sources !== null && "openmaptiles" in data.sources
    && "layers" in data && Array.isArray(data.layers);
}

export function VectorEngine({ controls, initialView, initialSpatial, rows, availability, fees, labels, display, selected, spatial, camera,
  onStatus, onSelect, onViewport, style, tilted }: EngineProps & { style: VectorStyle; tilted: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const runtime = useRef<Runtime | null>(null);
  const [generation, setGeneration] = useState(0);
  const report = useEffectEvent(onStatus);
  const choose = useEffectEvent(onSelect);
  const viewport = useEffectEvent(onViewport);
  const currentInputs = useEffectEvent(() => ({ style, rows, availability, fees, labels, display, selected, spatial, tilted }));

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const node: HTMLDivElement = element;
    let frame = 0;
    let started = false;
    let width = 0;
    let height = 0;
    let alive = true;
    let dispose: (() => void) | undefined;

    function create() {
      let map: VectorMap;
      try {
        const values = currentInputs();
        map = new VectorMap({ container: node, center: lngLat(initialView?.center ?? start), zoom: 13.8,
          minZoom: 6, maxZoom: 19, trackResize: false, dragRotate: false, touchPitch: false, pitchWithRotate: false,
          maplibreLogo: true, logoPosition: "top-left", attributionControl: false, renderWorldCopies: false,
          localIdeographFontFamily: '"Malgun Gothic", "Noto Sans CJK KR", sans-serif' });
        map.getCanvas().setAttribute("aria-label", "벡터 지도 캔버스");
        map.touchZoomRotate.disableRotation();
        runtime.current = { map, style: values.style, attach: false, tileReady: false, assetError: false, contextLost: false,
          spatial: initialView ? initialSpatial : "", tilted: false };
      } catch (error) {
        if (error instanceof Error && !(error instanceof GPUInitializationError)) browserError(error, "map-init");
        report(error instanceof GPUInitializationError ? "webgl-error" : "initialize-error");
        return;
      }
      const current = runtime.current;
      if (!current) return;
      const publish = () => {
        if (!alive) return;
        const center = map.getCenter();
        node.dataset.pitch = String(map.getPitch());
        node.dataset.bearing = String(map.getBearing());
        node.dataset.zoom = String(map.getZoom());
        viewport({ center: { longitude: center.lng, latitude: center.lat }, bounds: boundsOf(map) });
      };
      const failAsset = () => {
        if (!alive || current.contextLost) return;
        current.assetError = true;
        if (current.tileReady) report("partial");
      };
      const loaded = () => {
        if (!alive || !current.attach || current.contextLost) return;
        const overlay = vectorLayers(map, current.style, () => { if (current.overlay === overlay) failAsset(); });
        current.overlay = overlay;
        overlay.attach();
        const values = currentInputs();
        overlay.update(values.rows, values.selected, values.spatial, values.availability, values.fees, values.display === "fee", values.labels);
        if (map.getLayer(buildingHeight)) map.setLayoutProperty(buildingHeight, "visibility", values.tilted ? "visible" : "none");
      };
      const tile = (event: MapSourceDataEvent) => {
        if (!alive || !current.attach || event.sourceId !== "openmaptiles" || !event.coord) return;
        const data: unknown = event.tile;
        if (data && typeof data === "object" && "state" in data && data.state === "loaded") current.tileReady = true;
      };
      const idle = () => {
        if (!alive || !current.attach || current.contextLost || !current.tileReady || !current.overlay) return;
        const features = map.queryRenderedFeatures({ layers: parkingHitLayers });
        node.dataset.renderedParking = String(features.length);
        node.dataset.parkingSourceRevision = String(current.overlay.revision());
        node.dataset.renderedClusters = String(features.filter((feature) => feature.layer.id === cluster).length);
        node.dataset.renderedSelection = String(features.some((feature) => feature.layer.id === selectionPoint));
        const states = currentInputs().availability.size ? features.filter((feature) => typeof feature.id === "string")
          .map((feature) => map.getFeatureState({ source: feature.source, id: feature.id }).availability)
          .filter((value): value is string => typeof value === "string") : [];
        node.dataset.renderedAvailability = [...new Set(states)].sort().join(",");
        node.dataset.renderedFees = String(currentInputs().display === "fee" && map.getLayer(feeLayers[0])
          ? map.queryRenderedFeatures({ layers: [...feeLayers] }).length : 0);
        node.dataset.renderedRecommendations = String(map.getLayer(recommendationLayer)
          ? map.queryRenderedFeatures({ layers: [recommendationLayer] }).length : 0);
        node.dataset.loadedStyle = current.style;
        const canvas = map.getCanvas();
        node.dataset.renderedSize = `${canvas.clientWidth}x${canvas.clientHeight}`;
        node.dataset.settledPitch = String(map.getPitch());
        report(current.assetError ? "partial" : "ready");
      };
      const contextLost = () => {
        current.contextLost = true;
        current.tileReady = false;
        delete node.dataset.renderedParking;
        delete node.dataset.loadedStyle;
        report("context-error");
      };
      const contextRestored = () => {
        current.contextLost = false;
        current.assetError = false;
      };
      const clickLayers = () => [...parkingHitLayers,
        ...(currentInputs().display === "fee" && map.getLayer(feeLayers[0]) ? feeLayers : []),
        ...(map.getLayer(recommendationLayer) ? [recommendationLayer] : [])];
      const click = async (event: MapMouseEvent) => {
        const overlay = current.overlay;
        if (!alive || !overlay || current.contextLost) return;
        const features = map.queryRenderedFeatures(event.point, { layers: clickLayers() });
        const feature = features[0];
        if (!feature) return;
        if (feature.layer.id !== cluster) {
          if (typeof feature.id === "string") choose(feature.id);
          return;
        }
        const source = overlay.source();
        const revision = overlay.revision();
        const id: unknown = feature.properties.cluster_id;
        if (!source || typeof id !== "number" || feature.geometry.type !== "Point") return;
        const [longitude, latitude] = feature.geometry.coordinates;
        try {
          const zoom = await source.getClusterExpansionZoom(id);
          if (alive && overlay === current.overlay && revision === overlay.revision() && source === overlay.source()) {
            map.easeTo({ center: [longitude, latitude], zoom, duration: reducedMotion() ? 0 : 280 });
          }
        } catch {
          // 화면 이동 중 사라진 클러스터는 이후 클릭에서 최신 소스로 다시 조회한다.
        }
      };
      const cursor = (event: MapMouseEvent) => {
        if (!current.overlay || current.contextLost || map.isMoving()) return;
        map.getCanvas().style.cursor = map.queryRenderedFeatures(event.point, { layers: clickLayers() }).length ? "pointer" : "";
      };
      map.on("style.load", loaded);
      map.on("sourcedata", tile);
      map.on("idle", idle);
      map.on("moveend", publish);
      map.on("error", failAsset);
      map.on("webglcontextlost", contextLost);
      map.on("webglcontextrestored", contextRestored);
      map.on("click", click);
      map.on("mousemove", cursor);
      controls.current = {
        zoom: (step) => map.easeTo({ zoom: map.getZoom() - step, duration: reducedMotion() ? 0 : 180 }),
        north: () => map.easeTo({ bearing: 0, duration: reducedMotion() ? 0 : 220 }),
        showDestination: () => fitDestination(map, currentInputs().spatial),
      };
      dispose = () => {
        map.off("style.load", loaded);
        map.off("sourcedata", tile);
        map.off("idle", idle);
        map.off("moveend", publish);
        map.off("error", failAsset);
        map.off("webglcontextlost", contextLost);
        map.off("webglcontextrestored", contextRestored);
        map.off("click", click);
        map.off("mousemove", cursor);
        map.remove();
        delete node.dataset.renderedParking;
        controls.current = null;
      };
      if (initialView) fit(map, initialView.bounds);
      publish();
      setGeneration((value) => value + 1);
    }

    const observer = new ResizeObserver(() => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const w = node.clientWidth;
        const h = node.clientHeight;
        if (!w || !h) { width = height = 0; return; }
        if (w === width && h === height) return;
        width = w;
        height = h;
        if (!started) { started = true; create(); }
        else runtime.current?.map.resize();
      });
    });
    observer.observe(node);
    return () => {
      alive = false;
      observer.disconnect();
      cancelAnimationFrame(frame);
      dispose?.();
      runtime.current = null;
    };
  }, [controls, initialSpatial, initialView]);

  useEffect(() => {
    const current = runtime.current;
    if (!current) return;
    const abort = new AbortController();
    let loadedJson = false;
    const timer = window.setTimeout(() => {
      if (current.tileReady || current.contextLost) return;
      report(loadedJson ? "tile-error" : "style-error");
      if (!loadedJson) abort.abort();
    }, 15_000);
    current.overlay = undefined;
    current.attach = false;
    current.style = style;
    current.tileReady = false;
    current.assetError = false;
    if (host.current) delete host.current.dataset.renderedParking;
    if (host.current) delete host.current.dataset.loadedStyle;
    async function changeStyle() {
      try {
        const response = await fetch(`/map-styles/parkpredict-${style}.json`, { signal: abort.signal });
        const json: unknown = response.ok ? await response.json() : undefined;
        if (abort.signal.aborted) return;
        if (!isStyle(json) || !current) { report("style-error"); return; }
        loadedJson = true;
        current.attach = true;
        current.map.setStyle(json, { diff: false });
      } catch {
        if (!abort.signal.aborted) report("style-error");
      }
    }
    report("loading");
    void changeStyle();
    return () => { abort.abort(); window.clearTimeout(timer); };
  }, [generation, style]);

  useEffect(() => { runtime.current?.overlay?.update(rows, selected, spatial, availability, fees, display === "fee", labels); },
    [generation, rows, selected, spatial, availability, fees, display, labels]);

  useEffect(() => {
    const current = runtime.current;
    const signature = spatialSignature(spatial);
    if (!current || current.spatial === signature) return;
    current.spatial = signature;
    if (spatial?.mode === "radius") fitDestination(current.map, spatial);
    if (spatial?.mode === "bbox" && !sameBounds(boundsOf(current.map), spatial)) fit(current.map, spatial);
  }, [generation, spatial]);

  useEffect(() => {
    const map = runtime.current?.map;
    if (!map || !camera) return;
    if (!map.getBounds().contains(lngLat(camera.point))) map.easeTo({ center: lngLat(camera.point), duration: reducedMotion() ? 0 : 240 });
  }, [generation, camera]);

  useEffect(() => {
    const current = runtime.current;
    if (!current || current.tilted === tilted) return;
    const map = current.map;
    current.tilted = tilted;
    if (map.getLayer(buildingHeight)) map.setLayoutProperty(buildingHeight, "visibility", tilted ? "visible" : "none");
    if (tilted) {
      map.dragRotate.enable();
      map.touchZoomRotate.enableRotation();
    } else {
      map.dragRotate.disable();
      map.touchZoomRotate.disableRotation();
    }
    map.easeTo({ pitch: tilted ? 48 : 0, bearing: tilted ? -24 : 0, duration: reducedMotion() ? 0 : 320 });
  }, [generation, tilted]);

  return <div ref={host} className="map-host vector-host" role="region" aria-label="ParkPredict 벡터 지도" data-map-engine="vector" />;
}
