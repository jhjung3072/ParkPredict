import type { AvailabilityEntry, AvailabilityIssue } from "@/entities/parking-lot/availability";
import { alpha, beta, extra } from "./parking";

export const availabilityRows = [
  { ...alpha, longitude: 126.978, latitude: 37.5665 },
  { ...extra, name: "가람 제2 공영주차장", longitude: 126.968, latitude: 37.564 },
  { ...beta, longitude: 126.986, latitude: 37.569, locationStatus: "VALID" },
  { ...extra, id: "00000000-0000-4000-8000-000000000004", name: "수목 공영주차장", longitude: 126.978, latitude: 37.575 },
  { ...extra, id: "00000000-0000-4000-8000-000000000005", name: "한빛 공영주차장", longitude: 126.963, latitude: 37.573 },
];

export function availabilityResult(ids: string[], { now = Date.now(), freshMs = 9 * 60_000,
  issue = null, options = ["AVAILABLE", "FULL", "UNSUPPORTED", "STALE", "CONGESTED"] }: {
    now?: number; freshMs?: number; issue?: AvailabilityIssue | null; options?: AvailabilityEntry["status"][];
  } = {}) {
  const stamp = (offset: number) => new Date(now + offset).toISOString();
  const items = ids.map((id): AvailabilityEntry => {
    const index = availabilityRows.findIndex((row) => row.id === id);
    const status = issue ? (index === 2 ? "UNSUPPORTED" : "ERROR") : options[index] ?? "UNSUPPORTED";
    const base = { id, status, totalSpaces: null, occupiedSpaces: null, availableSpaces: null, occupancyRate: null,
      fetchedAt: null, observedAt: null, freshUntil: null, usableUntil: null };
    if (status === "UNSUPPORTED" || status === "ERROR" || status === "UNKNOWN") return {
      ...base, freshness: "UNKNOWN", source: status === "UNSUPPORTED" ? null : "OA-21709",
    };
    const occupied = status === "FULL" ? 42 : status === "CONGESTED" ? 40 : 21;
    const stale = status === "STALE";
    return {
      ...base, freshness: stale ? "STALE" : "FRESH", source: "OA-21709", totalSpaces: 42, occupiedSpaces: occupied,
      availableSpaces: stale ? null : 42 - occupied, occupancyRate: occupied / 42, fetchedAt: stamp(0),
      observedAt: stamp(stale ? -11 * 60_000 : -60_000), freshUntil: stamp(stale ? -60_000 : freshMs),
      usableUntil: stamp(stale ? 4 * 60_000 : freshMs + 5 * 60_000),
    };
  });
  return { items, issue, queriedAt: stamp(0), cache: issue ? "NONE" : "HIT" };
}
