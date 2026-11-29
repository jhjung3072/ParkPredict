import { alpha, beta, extra } from "./parking";
import type { FeeEstimate } from "@/entities/parking-lot/pricing";

export const pricingRows = [
  { ...alpha, longitude: 126.978, latitude: 37.5665 },
  { ...beta, name: "나루 무료주차장", longitude: 126.968, latitude: 37.564, locationStatus: "VALID" },
  { ...extra, name: "수목 혼합주차장", longitude: 126.986, latitude: 37.569 },
];

export function quote(id: string, durationMinutes: number): FeeEstimate {
  const sourceDataDate = "2026-10-11";
  const assumptions = ["STARTED_UNIT_ROUNDING"];
  const operating = { status: "WITHIN_HOURS", reason: "COVERED", windows: [] } as const;
  if (id === beta.id) return { id, status: "FREE", reason: "SOURCE_FREE", amountWon: 0, sourceDataDate,
    assumptions: [], operating: { ...operating, windows: [] } };
  if (id === extra.id) return { id, status: "UNSUPPORTED", reason: "MIXED_POLICY", amountWon: null, sourceDataDate,
    assumptions: [], operating: { status: "UNKNOWN", reason: "MISSING_INTERVAL", windows: [] } };
  const excessMinutes = Math.max(0, durationMinutes - 30);
  const extraUnits = Math.ceil(excessMinutes / 10);
  return { id, status: "ESTIMATED", reason: "STARTED_UNIT_ESTIMATE", amountWon: 1000 + 300 * extraUnits, sourceDataDate,
    assumptions, operating: { status: "PARTIAL", reason: "OVERLAP", windows: [] },
    breakdown: { baseMinutes: 30, baseWon: 1000, excessMinutes, extraMinutes: 10, extraUnitWon: 300, extraUnits,
      extraSubtotalWon: extraUnits * 300 }, passes: { dayPermitWon: 16000, dayPermitHours: 12 } };
}

export function feeBatch({ ids, durationMinutes, arrivalAt }: { ids: string[]; durationMinutes: number; arrivalAt: string }) {
  return { currency: "KRW", arrivalAt, durationMinutes, departureAt: new Date(Date.parse(arrivalAt) + durationMinutes * 60_000).toISOString(),
    items: ids.map((id) => quote(id, durationMinutes)) };
}

export function feeGraph(id: string, arrivalAt: string, maxDurationMinutes: number) {
  const { status, reason, amountWon } = quote(id, 30);
  return { id, arrivalAt, maxDurationMinutes, currency: "KRW",
    segments: [
      { fromMinute: 1, throughMinute: 30, status, reason, amountWon },
      { fromMinute: 31, throughMinute: maxDurationMinutes, status: "INSUFFICIENT_DATA", reason: "MISSING_EXTRA", amountWon: null },
    ] };
}
