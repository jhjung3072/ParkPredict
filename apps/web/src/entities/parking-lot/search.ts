import { z } from "zod";
import type { ParkingLot, SearchQuery } from "./model";

export const searchSchema = z.object({
  name: z.string().trim().max(100).optional(),
  address: z.string().trim().max(100).optional(),
  ownership: z.enum(["PUBLIC", "PRIVATE"]).optional(),
  lotType: z.enum(["ON_STREET", "OFF_STREET", "ATTACHED"]).optional(),
  feeType: z.enum(["FREE", "PAID", "MIXED"]).optional(),
  minSpaces: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(0).max(2_147_483_647)).optional(),
  validLocation: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
  accessibleParking: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
  sort: z.enum(["id", "name", "spaces"]).optional(),
});
export type Point = { longitude: number; latitude: number };
export type Bounds = { west: number; south: number; east: number; north: number };
export type Spatial = ({ mode: "bbox" } & Bounds) | ({ mode: "radius"; radiusM: number } & Point);
export type Criteria = z.output<typeof searchSchema> & { spatial?: Spatial };
export const filterKeys = ["ownership", "lotType", "feeType", "minSpaces", "validLocation", "accessibleParking"] as const;
type SearchParams = Pick<URLSearchParams, "getAll">;

export function validPoint({ longitude, latitude }: Point) {
  return Math.abs(longitude) <= 180 && Math.abs(latitude) <= 90;
}

export function lotPoint(lot: ParkingLot): Point | null {
  const { latitude, longitude } = lot;
  if (lot.locationStatus !== "VALID" || typeof latitude !== "number" || typeof longitude !== "number") return null;
  const point = { latitude, longitude };
  return validPoint(point) ? point : null;
}

export function validBounds({ west, south, east, north }: Bounds) {
  return validPoint({ longitude: west, latitude: south }) && validPoint({ longitude: east, latitude: north })
    && east > west && north > south && east - west <= 2 && north - south <= 2;
}

function single(params: SearchParams, key: string) {
  const values = params.getAll(key);
  return values.length === 1 ? values[0] : undefined;
}

function position(params: SearchParams, key: string) {
  const value = single(params, key);
  return value && /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value) ? Number(value) : NaN;
}

function parseSpatial(params: SearchParams): Spatial | undefined {
  const mode = single(params, "mode");
  if (mode === "bbox") {
    const bounds = { west: position(params, "west"), south: position(params, "south"),
      east: position(params, "east"), north: position(params, "north") };
    if (validBounds(bounds)) return { mode, ...bounds };
  }
  if (mode === "radius") {
    const point = { longitude: position(params, "longitude"), latitude: position(params, "latitude") };
    const radiusM = position(params, "radiusM");
    if (validPoint(point) && Number.isInteger(radiusM) && radiusM >= 1 && radiusM <= 10_000) return { mode, ...point, radiusM };
  }
}

export function parseCriteria(params: SearchParams): Criteria {
  const criteria: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(searchSchema.shape)) {
    const values = params.getAll(key);
    if (values.length !== 1) continue;
    const parsed = schema.safeParse(values[0]);
    if (parsed.success && parsed.data !== "" && !(key === "sort" && parsed.data === "id")) criteria[key] = parsed.data;
  }
  const spatial = parseSpatial(params);
  if (spatial?.mode === "radius") delete criteria.sort;
  return { ...criteria, ...(spatial ? { spatial } : {}) };
}

export function criteriaSearch(criteria: Criteria) {
  const params = new URLSearchParams();
  for (const key of searchSchema.keyof().options) {
    if (key === "sort" && criteria.spatial?.mode === "radius") continue;
    const value = criteria[key];
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const spatial = criteria.spatial;
  if (spatial?.mode === "bbox") {
    params.set("mode", spatial.mode);
    for (const key of ["west", "south", "east", "north"] as const) params.set(key, String(spatial[key]));
  } else if (spatial?.mode === "radius") {
    params.set("mode", spatial.mode);
    for (const key of ["longitude", "latitude", "radiusM"] as const) params.set(key, String(spatial[key]));
  }
  return params.toString();
}

export function queryParams(criteria: Criteria, cursor?: string): SearchQuery {
  const { spatial, ...filters } = criteria;
  if (spatial?.mode === "bbox") return { ...filters, ...spatial, limit: 300 };
  if (spatial?.mode === "radius") return { ...filters, ...spatial, sort: "distance", limit: 20, ...(cursor ? { cursor } : {}) };
  return { ...filters, limit: 20, ...(cursor ? { cursor } : {}) };
}
