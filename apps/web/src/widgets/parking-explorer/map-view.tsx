"use client";

import { browserError } from "@/shared/telemetry/browser";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { validBounds } from "@/entities/parking-lot/search";
import { latLng, loadKakao, MapLoadError, readBounds, type Circle, type KakaoMap, type KakaoMaps, type Marker } from "./kakao-sdk";
import { reducedMotion, roundBounds, sameBounds, spatialSignature, start, type EngineProps } from "./map-engine";
import { clusterLevel, createMarkerLayer, markerImage } from "./marker-layer";

type Runtime = {
  sdk: KakaoMaps;
  map: KakaoMap;
  markers: ReturnType<typeof createMarkerLayer>;
  destination?: { marker: Marker; circle: Circle };
  spatial: string;
};
const jsKey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;

export function KakaoEngine({ controls, initialView, initialSpatial, rows, availability, fees, labels, selected, spatial, camera,
  onSelect, onViewport, onStatus }: EngineProps) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Runtime | null>(null);
  const [generation, setGeneration] = useState(0);
  const publishViewport = useEffectEvent((map: KakaoMap) => {
    const center = map.getCenter();
    onViewport({ bounds: roundBounds(readBounds(map)), center: { longitude: center.getLng(), latitude: center.getLat() } });
  });
  const select = useEffectEvent((id: string) => onSelect(id));
  const report = useEffectEvent(onStatus);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const node: HTMLDivElement = element;
    let running = true;
    let begun = false;
    let frame = 0;
    let tilesTimer = 0;
    let cleanup = () => {};
    let runtime: Runtime | null = null;
    let width = 0;
    let height = 0;

    async function initialize() {
      try {
        const sdk = await loadKakao(jsKey);
        if (!running) return;
        if (node.clientWidth === 0 || node.clientHeight === 0) { begun = false; return; }
        width = node.clientWidth;
        height = node.clientHeight;
        const map = new sdk.Map(node, { center: latLng(sdk, initialView?.center ?? start), level: 7 });
        cleanup = () => node.replaceChildren();
        const idle = () => { if (running) publishViewport(map); };
        const tiles = () => {
          if (!running) return;
          window.clearTimeout(tilesTimer);
          sdk.event.removeListener(map, "tilesloaded", tiles);
          report("ready");
        };
        const markers = createMarkerLayer(sdk, map, (id) => { if (running) select(id); });
        runtime = { sdk, map, markers, spatial: initialView ? initialSpatial : "" };
        sdk.event.addListener(map, "idle", idle);
        sdk.event.addListener(map, "tilesloaded", tiles);
        controls.current = {
          zoom: (step) => map.setLevel(Math.min(14, Math.max(1, map.getLevel() + step))),
          showDestination: () => { if (runtime?.destination) map.setBounds(runtime.destination.circle.getBounds(), 34); },
        };
        cleanup = () => {
          sdk.event.removeListener(map, "tilesloaded", tiles);
          sdk.event.removeListener(map, "idle", idle);
          markers.dispose();
          runtime?.destination?.circle.setMap(null);
          runtime?.destination?.marker.setMap(null);
          node.replaceChildren();
        };
        tilesTimer = window.setTimeout(() => { if (running) report("tile-error"); }, 12_000);
        if (initialView && validBounds(initialView.bounds)) {
          const { west, south, east, north } = initialView.bounds;
          map.setBounds(new sdk.LatLngBounds(new sdk.LatLng(south, west), new sdk.LatLng(north, east)), 0);
        }
        engine.current = runtime;
        setGeneration((value) => value + 1);
        idle();
      } catch (error) {
        if (running && error instanceof Error && !(error instanceof MapLoadError)) browserError(error, "map-init");
        if (running) {
          window.clearTimeout(tilesTimer);
          cleanup();
          cleanup = () => {};
          runtime = null;
          engine.current = null;
          report(error instanceof MapLoadError ? error.kind === "missing" ? "missing" : "script-error" : "initialize-error");
        }
      }
    }

    function resize() {
      const currentWidth = node.clientWidth;
      const currentHeight = node.clientHeight;
      if (currentWidth === 0 || currentHeight === 0) {
        width = height = 0;
        return;
      }
      if (!begun) { begun = true; void initialize(); return; }
      if (!runtime || (width === currentWidth && height === currentHeight)) return;
      width = currentWidth;
      height = currentHeight;
      const { map } = runtime;
      const center = map.getCenter();
      map.relayout();
      map.setCenter(center);
      publishViewport(map);
    }

    const observer = new ResizeObserver(() => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; resize(); });
    });
    observer.observe(node);
    return () => {
      running = false;
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(tilesTimer);
      cleanup();
      controls.current = null;
      if (engine.current === runtime) engine.current = null;
    };
  }, [controls, initialSpatial, initialView]);

  useEffect(() => { engine.current?.markers.update(rows, selected, availability, fees, labels); }, [generation, rows, selected, availability, fees, labels]);

  useEffect(() => {
    const runtime = engine.current;
    if (!runtime) return;
    const { map, sdk, destination } = runtime;
    const signature = spatialSignature(spatial);
    const cameraChanged = runtime.spatial !== signature;
    runtime.spatial = signature;
    if (spatial?.mode !== "radius") {
      destination?.marker.setMap(null);
      destination?.circle.setMap(null);
      runtime.destination = undefined;
      if (spatial?.mode === "bbox" && cameraChanged && !sameBounds(roundBounds(readBounds(map)), spatial)) {
        const { south, west, north, east } = spatial;
        map.setBounds(new sdk.LatLngBounds(new sdk.LatLng(south, west), new sdk.LatLng(north, east)), 0);
      }
      return;
    }
    if (destination && !cameraChanged) return;
    const { longitude, latitude, radiusM: radius } = spatial;
    const center = new sdk.LatLng(latitude, longitude);
    if (destination) {
      destination.marker.setPosition(center);
      destination.circle.setPosition(center);
      destination.circle.setRadius(radius);
    } else {
      const marker = new sdk.Marker({ title: "목적지", position: center, image: markerImage(sdk, "destination"), zIndex: 11 });
      const circle = new sdk.Circle({ center, radius, strokeWeight: 2, strokeColor: "#6b36a3", strokeOpacity: .85,
        fillColor: "#8e5bc7", fillOpacity: .13 });
      marker.setMap(map);
      circle.setMap(map);
      runtime.destination = { marker, circle };
    }
    if (cameraChanged && runtime.destination) map.setBounds(runtime.destination.circle.getBounds(), 34);
  }, [generation, spatial]);

  useEffect(() => {
    if (!engine.current || !camera) return;
    const { map, sdk } = engine.current;
    const point = latLng(sdk, camera.point);
    const inView = map.getBounds().contain(point);
    if (map.getLevel() >= clusterLevel) map.setLevel(clusterLevel - 1, inView ? { anchor: point } : undefined);
    if (!inView || !map.getBounds().contain(point)) {
      if (reducedMotion()) map.setCenter(point);
      else map.panTo(point);
    }
  }, [generation, camera]);

  return <div ref={host} className="map-host kakao-host" role="region" aria-label="카카오 지도" data-map-engine="kakao" />;
}
