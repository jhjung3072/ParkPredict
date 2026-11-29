import createClient from "openapi-fetch";
import { z } from "zod";
import type { components, paths } from "@/shared/api/generated/parking";

const date = z.iso.datetime().nullish();
const count = z.number().int().nonnegative().nullish();
const status = z.enum(["AVAILABLE", "CONGESTED", "FULL", "STALE", "UNKNOWN", "UNSUPPORTED", "UNLINKED", "REPORTED", "ERROR"]);
const issue = z.enum(["SOURCE_UNCONFIGURED", "SOURCE_AUTH", "SOURCE_LIMIT", "SOURCE_TIMEOUT", "SOURCE_HTTP", "SOURCE_RESPONSE",
  "INCOMPLETE_SNAPSHOT", "REDIS_UNAVAILABLE", "CACHE_INVALID", "REFRESH_BUSY"]);
export const availabilityEntrySchema = z.object({
  id: z.uuid(), status, totalSpaces: count, occupiedSpaces: count, availableSpaces: count, reportedAvailableSpaces: count,
  occupancyRate: z.number().min(0).max(1).nullish(), observedAt: date, fetchedAt: date, freshUntil: date, usableUntil: date,
  freshness: z.enum(["FRESH", "STALE", "UNKNOWN"]), source: z.string().nullish(),
});
const shape = z.object({ items: z.array(availabilityEntrySchema).max(300), issue: issue.nullish(), queriedAt: z.iso.datetime(),
  cache: z.enum(["NONE", "HIT", "REFRESHED", "STALE"]) });
export const availabilityLimit = 300;

export type AvailabilityEntry = z.infer<typeof availabilityEntrySchema>;
export type AvailabilityIssue = NonNullable<components["schemas"]["AvailabilityResponse"]["issue"]>;
export type AvailabilityIndex = ReadonlyMap<string, AvailabilityEntry>;
export type AvailabilityTone = "available" | "congested" | "full" | "neutral";
export const emptyAvailability: AvailabilityIndex = new Map();

export const availabilityLabels = {
  AVAILABLE: "여유", CONGESTED: "혼잡", FULL: "만차", STALE: "오래된 정보", UNKNOWN: "현황 미확인",
  UNSUPPORTED: "현황 미지원", UNLINKED: "연동 미확인", REPORTED: "관측 시각 미확인", ERROR: "현황 조회 실패",
} as const;

export const toneDetails = {
  available: { symbol: "+", fill: "#17604a", label: "여유" },
  congested: { symbol: "!", fill: "#994815", label: "혼잡" },
  full: { symbol: "×", fill: "#9b3046", label: "만차" },
  neutral: { symbol: "-", fill: "#526176", label: "오래됨·정보 없음" },
} as const;

export function availabilityTone(value?: AvailabilityEntry): AvailabilityTone | undefined {
  if (!value) return undefined;
  switch (value.status) {
    case "AVAILABLE": return "available";
    case "CONGESTED": return "congested";
    case "FULL": return "full";
    default: return "neutral";
  }
}

export function displayAvailability(value: AvailabilityEntry, time: number, failed = false): AvailabilityEntry {
  if (!value.usableUntil) return value;
  if (Date.parse(value.usableUntil) <= time) {
    return { ...value, status: "UNKNOWN", freshness: "UNKNOWN", availableSpaces: null, reportedAvailableSpaces: null,
      occupiedSpaces: null, occupancyRate: null };
  }
  if (value.freshness === "FRESH" && (failed || !value.freshUntil || Date.parse(value.freshUntil) <= time)) {
    return { ...value, status: "STALE", freshness: "STALE", availableSpaces: null };
  }
  return value;
}

export async function availabilityQuery(ids: string[], signal: AbortSignal) {
  const client = createClient<paths>({ baseUrl: location.origin });
  const result = await client.POST("/api/v1/parking-lots/availability/query", {
    body: { ids }, signal, cache: "no-store",
  });
  if (!result.response.ok) throw new Error("Availability request failed");
  const data = shape.parse(result.data);
  const inResponse = new Set(data.items.map(({ id }) => id));
  if (inResponse.size !== ids.length || data.items.length !== ids.length || ids.some((id) => !inResponse.has(id))) {
    throw new Error("Availability response did not match requested facilities");
  }
  return data;
}
