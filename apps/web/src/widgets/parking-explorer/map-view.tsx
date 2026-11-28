"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { ParkingLot } from "@/entities/parking-lot/model";
import type { Bounds, Point, Spatial } from "@/entities/parking-lot/search";
import { latLng, loadKakao, MapLoadError, readBounds, type Circle, type KakaoMap, type KakaoMaps, type Marker } from "./kakao-sdk";
import { clusterLevel, createMarkerLayer, markerImage } from "./marker-layer";

export type MapStatus = "loading" | "ready" | "missing" | "script-error" | "initialize-error" | "tile-error";
export type CameraTarget = { point: Point };
type Runtime = {
  sdk: KakaoMaps;
  map: KakaoMap;
  markers: ReturnType<typeof createMarkerLayer>;
  destination?: { marker: Marker; circle: Circle };
};

const start = { longitude: 126.978, latitude: 37.5665 };
const jsKey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
const six = (value: number) => Number(value.toFixed(6));

export function sameBounds(a: Bounds, b: Bounds) {
  return a.west === b.west && a.south === b.south && a.east === b.east && a.north === b.north;
}

function currentBounds(map: KakaoMap) {
  const { west, south, east, north } = readBounds(map);
  return { west: six(west), south: six(south), east: six(east), north: six(north) };
}

export function useMapView({ rows, selected, spatial, camera, retry, onSelect, onViewport }: {
  rows: ParkingLot[]; selected: string | null; spatial?: Spatial; camera: CameraTarget | null; retry: number;
  onSelect: (id: string) => void; onViewport: (value: Bounds) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<MapStatus>("loading");
  const engine = useRef<Runtime | null>(null);
  const [generation, setGeneration] = useState(0);
  const publishViewport = useEffectEvent((map: KakaoMap) => onViewport(currentBounds(map)));
  const select = useEffectEvent((id: string) => onSelect(id));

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
        const map = new sdk.Map(node, { center: latLng(sdk, start), level: 7 });
        cleanup = () => node.replaceChildren();
        const idle = () => { if (running) publishViewport(map); };
        const tiles = () => {
          if (!running) return;
          window.clearTimeout(tilesTimer);
          sdk.event.removeListener(map, "tilesloaded", tiles);
          setStatus("ready");
        };
        const markers = createMarkerLayer(sdk, map, (id) => { if (running) select(id); });
        runtime = { sdk, map, markers };
        sdk.event.addListener(map, "idle", idle);
        sdk.event.addListener(map, "tilesloaded", tiles);
        cleanup = () => {
          sdk.event.removeListener(map, "tilesloaded", tiles);
          sdk.event.removeListener(map, "idle", idle);
          markers.dispose();
          runtime?.destination?.circle.setMap(null);
          runtime?.destination?.marker.setMap(null);
          node.replaceChildren();
        };
        tilesTimer = window.setTimeout(() => { if (running) setStatus("tile-error"); }, 12_000);
        engine.current = runtime;
        setGeneration((value) => value + 1);
        idle();
      } catch (error) {
        if (running) {
          window.clearTimeout(tilesTimer);
          cleanup();
          cleanup = () => {};
          runtime = null;
          engine.current = null;
          setStatus(error instanceof MapLoadError ? error.kind === "missing" ? "missing" : "script-error" : "initialize-error");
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
      if (engine.current === runtime) engine.current = null;
    };
  }, [retry]);

  useEffect(() => { engine.current?.markers.update(rows, selected); }, [generation, rows, selected]);

  const west = spatial?.mode === "bbox" ? spatial.west : undefined;
  const south = spatial?.mode === "bbox" ? spatial.south : undefined;
  const east = spatial?.mode === "bbox" ? spatial.east : undefined;
  const north = spatial?.mode === "bbox" ? spatial.north : undefined;
  useEffect(() => {
    const runtime = engine.current;
    if (!runtime || west === undefined || south === undefined || east === undefined || north === undefined) return;
    const { map, sdk } = runtime;
    if (sameBounds(currentBounds(map), { west, south, east, north })) return;
    map.setBounds(new sdk.LatLngBounds(new sdk.LatLng(south, west), new sdk.LatLng(north, east)), 0);
  }, [generation, west, south, east, north]);

  const longitude = spatial?.mode === "radius" ? spatial.longitude : undefined;
  const latitude = spatial?.mode === "radius" ? spatial.latitude : undefined;
  const radius = spatial?.mode === "radius" ? spatial.radiusM : undefined;
  useEffect(() => {
    const runtime = engine.current;
    if (!runtime) return;
    const { map, sdk, destination } = runtime;
    if (latitude === undefined || longitude === undefined || radius === undefined) {
      destination?.marker.setMap(null);
      destination?.circle.setMap(null);
      runtime.destination = undefined;
      return;
    }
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
    if (runtime.destination) map.setBounds(runtime.destination.circle.getBounds(), 34);
  }, [generation, latitude, longitude, radius]);

  useEffect(() => {
    if (!engine.current || !camera) return;
    const { map, sdk } = engine.current;
    const point = latLng(sdk, camera.point);
    const inView = map.getBounds().contain(point);
    if (map.getLevel() >= clusterLevel) map.setLevel(clusterLevel - 1, inView ? { anchor: point } : undefined);
    if (!inView || !map.getBounds().contain(point)) {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) map.setCenter(point);
      else map.panTo(point);
    }
  }, [generation, camera]);

  return { host, status,
    retry: () => setStatus("loading"),
    zoom: (step: number) => {
      const map = engine.current?.map;
      if (map) map.setLevel(Math.min(14, Math.max(1, map.getLevel() + step)));
    },
    showDestination: () => {
      const runtime = engine.current;
      if (runtime?.destination) runtime.map.setBounds(runtime.destination.circle.getBounds(), 34);
    },
  };
}
