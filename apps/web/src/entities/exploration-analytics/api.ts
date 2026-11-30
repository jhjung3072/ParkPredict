import createClient from "openapi-fetch";
import { z } from "zod";
import type { paths } from "@/shared/api/generated/parking";

export const origins = { DEMO: "합성 데모", BROWSER: "브라우저 수집", LEGACY: "기존 미분류" } as const;
export const regions = {
  SEOUL: "서울", BUSAN: "부산", DAEGU: "대구", INCHEON: "인천", GWANGJU: "광주", DAEJEON: "대전", ULSAN: "울산",
  SEJONG: "세종", GYEONGGI: "경기", GANGWON: "강원", CHUNGBUK: "충북", CHUNGNAM: "충남",
  JEONBUK: "전북", JEONNAM: "전남", GYEONGBUK: "경북", GYEONGNAM: "경남", JEJU: "제주",
} as const;
export const types = {
  PARKING_SEARCHED: "주차장 검색", PARKING_SELECTED: "시설 선택", AVAILABILITY_REQUESTED: "현황 조회",
  FEE_ESTIMATED: "요금 계산", RECOMMENDATION_PRESET_CONFIRMED: "프리셋 확정",
  RECOMMENDATION_EXECUTED: "추천 실행", COMPARISON_EXECUTED: "시설 비교",
} as const;

const typeSchema = z.enum(typesKey(types));
const regionSchema = z.enum(typesKey(regions));
const originSchema = z.enum(typesKey(origins));
function typesKey<T extends string>(value: Record<T, string>) { return Object.keys(value) as T[]; }

export const filterSchema = z.object({ from: z.iso.date(), to: z.iso.date(), origin: originSchema,
  region: regionSchema.optional(), type: typeSchema.optional() });
export type Filter = z.infer<typeof filterSchema>;
export type Viewport = { west: number; south: number; east: number; north: number; zoom: number };
const count = z.number().int().nonnegative();
const timestamp = z.iso.datetime({ offset: true });
const countRow = z.object({ key: z.string(), count });
const coordinates = { longitude: z.number(), latitude: z.number() };
const counts = { count, selections: count, comparisons: count };
const facility = z.object({ id: z.uuid(), name: z.string(), region: regionSchema.nullable(),
  longitude: z.number().nullable(), latitude: z.number().nullable(), ...counts });
const cell = z.object({ key: z.string(), id: z.uuid().nullable(), name: z.string().nullable(), region: regionSchema.nullable(),
  ...coordinates, ...counts, facilities: count });
const dashboard = z.object({ queriedAt: timestamp, report: z.object({
  summary: z.object({ total: count, referencedEvents: count, locatedEvents: count, missingFacilityReferences: count,
    missingCoordinateReferences: count, unknownRegionReferences: count, latestProcessedAt: timestamp.nullable() }),
  types: z.array(countRow).max(7), daily: z.array(countRow).max(90), hours: z.array(countRow).length(24), weekdays: z.array(countRow).length(7),
  patterns: z.array(countRow.extend({ metric: z.string() })),
  criteria: z.array(countRow).max(3),
  weights: z.object({ count, distance: z.number().nullable(), fee: z.number().nullable(), availability: z.number().nullable() }),
  facilities: z.array(facility).max(20), regions: z.array(countRow.extend({ key: regionSchema, distinctEvents: count })).max(17),
}) });
const spatial = z.object({ queriedAt: timestamp, resolution: z.enum(["GRID", "FACILITY"]), gridDegrees: z.number().nullable(),
  truncated: z.boolean(), cells: z.array(cell).max(400) });
export type Report = z.infer<typeof dashboard>["report"];
export type Cell = z.infer<typeof cell>;
export type Facility = z.infer<typeof facility>;

export function defaultFilter(today: string): Filter {
  const start = new Date(today + "T00:00:00Z");
  start.setUTCDate(start.getUTCDate() - 13);
  return { from: start.toISOString().slice(0, 10), to: today, origin: "DEMO" };
}

export function validFilter(input: unknown) {
  const parsed = filterSchema.safeParse(input);
  if (!parsed.success) return null;
  const { from, to } = parsed.data;
  const span = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  return span >= 0 && span < 90 && from >= "2000-01-01" && to <= "2100-12-31" ? parsed.data : null;
}

function client() { return createClient<paths>({ baseUrl: window.location.origin }); }

export async function getDashboard(filter: Filter, signal: AbortSignal) {
  const result = await client().GET("/api/v1/analytics/dashboard", { params: { query: filter }, signal, cache: "no-store" });
  if (!result.response.ok) throw new Error("Dashboard query failed");
  return dashboard.parse(result.data);
}

export async function getSpatial(filter: Filter, viewport: Viewport, signal: AbortSignal) {
  const result = await client().GET("/api/v1/analytics/map", { params: { query: { ...filter, ...viewport } }, signal, cache: "no-store" });
  if (!result.response.ok) throw new Error("Spatial query failed");
  return spatial.parse(result.data);
}
