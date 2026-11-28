import type { ParkingLot } from "@/entities/parking-lot/model";
import { lotPoint, type Point, type Spatial } from "@/entities/parking-lot/search";

type Coordinates = [number, number];
type ParkingProperties = { lotId: string; lotType: string; totalSpaces: number | null };
export type ParkingFeature = { type: "Feature"; id: string; geometry: { type: "Point"; coordinates: Coordinates };
  properties: ParkingProperties };
export type ParkingFeatures = { type: "FeatureCollection"; features: ParkingFeature[] };

export function lngLat(point: Point): Coordinates { return [point.longitude, point.latitude]; }

export function parkingFeatures(rows: ParkingLot[]): ParkingFeatures {
  return { type: "FeatureCollection", features: rows.flatMap((row): ParkingFeature[] => {
    const point = lotPoint(row);
    return point ? [{ type: "Feature", id: row.id, geometry: { type: "Point", coordinates: lngLat(point) },
      properties: { lotId: row.id, lotType: row.lotType ?? "", totalSpaces: row.totalSpaces ?? null } }] : [];
  }) };
}

export function sameParking(a: ParkingFeatures, b: ParkingFeatures) {
  if (a.features.length !== b.features.length) return false;
  const byId = new Map(a.features.map((feature) => [feature.id, feature]));
  return b.features.every((feature) => {
    const before = byId.get(feature.id);
    return before?.geometry.coordinates[0] === feature.geometry.coordinates[0]
      && before.geometry.coordinates[1] === feature.geometry.coordinates[1]
      && before.properties.lotType === feature.properties.lotType
      && before.properties.totalSpaces === feature.properties.totalSpaces;
  });
}

const radians = Math.PI / 180;
const earthRadiusM = 6_371_008.8;
export function radiusRing(point: Point, meters: number, sides = 96): Coordinates[] {
  const latitude = point.latitude * radians;
  const distance = meters / earthRadiusM;
  const ring: Coordinates[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = -2 * Math.PI * i / sides;
    const lat = Math.asin(Math.sin(latitude) * Math.cos(distance) + Math.cos(latitude) * Math.sin(distance) * Math.cos(angle));
    const offset = Math.atan2(Math.sin(angle) * Math.sin(distance) * Math.cos(latitude), Math.cos(distance) - Math.sin(latitude) * Math.sin(lat));
    ring.push([point.longitude + offset / radians, lat / radians]);
  }
  ring.push(ring[0]);
  return ring;
}

export function destinationFeatures(spatial?: Spatial) {
  if (spatial?.mode !== "radius") return { type: "FeatureCollection" as const, features: [] };
  return { type: "FeatureCollection" as const, features: [
    { type: "Feature" as const, geometry: { type: "Polygon" as const, coordinates: [radiusRing(spatial, spatial.radiusM)] },
      properties: { kind: "radius" } },
    { type: "Feature" as const, geometry: { type: "Point" as const, coordinates: lngLat(spatial) }, properties: { kind: "destination" } },
  ] };
}
