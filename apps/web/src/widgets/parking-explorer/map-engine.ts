import type { RefObject } from "react";
import type { ParkingLot } from "@/entities/parking-lot/model";
import type { AvailabilityIndex } from "@/entities/parking-lot/availability";
import type { MapLabels } from "@/entities/parking-lot/recommendation";
import type { FeeIndex, MapDisplay } from "@/entities/parking-lot/pricing";
import type { Bounds, Point, Spatial } from "@/entities/parking-lot/search";

export type { VectorStyle } from "@/shared/lib/map-preference";
export type MapStatus = "loading" | "ready" | "partial" | "missing" | "script-error" | "initialize-error"
  | "style-error" | "tile-error" | "webgl-error" | "context-error";
export type CameraTarget = { point: Point };
export type Viewport = { bounds: Bounds; center: Point };
export type MapControls = { zoom: (step: number) => void; showDestination: () => void; north?: () => void };
export type EngineProps = {
  controls: RefObject<MapControls | null>;
  initialView?: Viewport;
  initialSpatial: string;
  rows: ParkingLot[];
  availability: AvailabilityIndex;
  labels: MapLabels;
  fees: FeeIndex;
  display: MapDisplay;
  selected: string | null;
  spatial?: Spatial;
  camera: CameraTarget | null;
  onStatus: (value: MapStatus) => void;
  onSelect: (id: string) => void;
  onViewport: (value: Viewport) => void;
};

export const start = { longitude: 126.978, latitude: 37.5665 };
export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const round = (value: number) => Number(value.toFixed(6));
export function roundBounds(bounds: Bounds): Bounds {
  return { west: round(bounds.west), south: round(bounds.south), east: round(bounds.east), north: round(bounds.north) };
}

export function sameBounds(a: Bounds, b: Bounds) {
  return a.west === b.west && a.south === b.south && a.east === b.east && a.north === b.north;
}

export function spatialSignature(spatial?: Spatial) {
  if (!spatial) return "";
  return spatial.mode === "bbox" ? ["bbox", spatial.west, spatial.south, spatial.east, spatial.north].join(":")
    : ["radius", spatial.longitude, spatial.latitude, spatial.radiusM].join(":");
}
