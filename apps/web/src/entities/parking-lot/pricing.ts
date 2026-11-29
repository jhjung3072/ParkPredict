import createClient from "openapi-fetch";
import { z } from "zod";
import type { paths } from "@/shared/api/generated/parking";

export const feeLimit = 300;
export const maxStay = 1440;
const status = z.enum(["ESTIMATED", "FREE", "UNSUPPORTED", "INSUFFICIENT_DATA", "INVALID_POLICY", "NOT_FOUND"]);
const operating = z.enum(["WITHIN_HOURS", "PARTIAL", "OUTSIDE_HOURS", "UNKNOWN"]);
const reasons = z.enum(["SOURCE_FREE", "STARTED_UNIT_ESTIMATE", "MISSING_FEE_TYPE", "MIXED_POLICY", "MISSING_BASE",
  "INVALID_BASE", "MISSING_EXTRA", "INVALID_EXTRA", "CONFLICTING_FREE_POLICY", "FACILITY_NOT_FOUND"]);
const instant = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();
const money = count.max(Number.MAX_SAFE_INTEGER).nullable();
const segment = z.object({ fromMinute: count, throughMinute: count, amountWon: money, status, reason: reasons });
const breakdown = z.object({ baseMinutes: count, baseWon: count, excessMinutes: count, extraMinutes: count.nullish(),
  extraUnitWon: count.nullish(), extraUnits: count, extraSubtotalWon: count });
export const feeEstimateSchema = z.object({
  id: z.uuid(), status, reason: reasons, amountWon: money, sourceDataDate: z.iso.date().nullish(),
  breakdown: breakdown.nullish(),
  passes: z.object({ dayPermitHours: count.nullish(), dayPermitWon: count.nullish(), monthlyPermitWon: count.nullish() }).nullish(),
  assumptions: z.array(z.string()),
  operating: z.object({ status: operating, reason: z.string(), windows: z.array(z.object({ open: instant, close: instant })) }),
});
const batchShape = z.object({ currency: z.literal("KRW"), arrivalAt: instant, departureAt: instant,
  durationMinutes: z.number().int().min(1).max(maxStay), items: z.array(feeEstimateSchema).max(feeLimit) });
const seriesShape = z.object({ id: z.uuid(), arrivalAt: instant, maxDurationMinutes: count, currency: z.literal("KRW"),
  segments: z.array(segment).min(1).max(maxStay) });

export type FeeTerms = { arrivalLocal: string; durationMinutes: number };
export type FeeEstimate = z.infer<typeof feeEstimateSchema>;
export type FeeSegment = z.infer<typeof segment>;
export type FeeIndex = ReadonlyMap<string, FeeEstimate>;
export type MapDisplay = "base" | "availability" | "fee" | "recommendation";
export const emptyFees: FeeIndex = new Map();
const korea = "Asia/Seoul";
const labelTime = new Intl.DateTimeFormat("ko-KR", {
  timeZone: korea, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: korea, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const number = new Intl.NumberFormat("ko-KR");

export const operatingLabels = { WITHIN_HOURS: "운영 시간 내", PARTIAL: "운영 시간과 일부 겹침",
  OUTSIDE_HOURS: "운영 시간 밖", UNKNOWN: "운영 확인 필요" } as const;
export const feeReasons: Record<z.infer<typeof reasons>, string> = {
  SOURCE_FREE: "원천에 무료로 분류된 시설입니다.",
  STARTED_UNIT_ESTIMATE: "시작한 추가 단위를 올림한 일반 시간제 예상입니다.",
  MISSING_FEE_TYPE: "요금 구분이 확인되지 않습니다.",
  MIXED_POLICY: "무료·유료 전환 조건을 확인해야 합니다.",
  MISSING_BASE: "기본 시간 또는 기본 요금이 누락됐습니다.",
  INVALID_BASE: "기본 시간과 금액의 유효성을 확인해야 합니다.",
  MISSING_EXTRA: "기본 시간 이후의 추가 요금 단위가 확인되지 않습니다.",
  INVALID_EXTRA: "추가 시간과 금액의 유효성을 확인해야 합니다.",
  CONFLICTING_FREE_POLICY: "무료 분류와 금액 정보가 함께 있어 운영기관 확인이 필요합니다.",
  FACILITY_NOT_FOUND: "현재 카탈로그에서 시설을 찾을 수 없습니다.",
};

export function won(amount: number) { return `${number.format(amount)}원`; }

export function feeLabel(item?: FeeEstimate) {
  if (!item) return "미계산";
  if (item.amountWon === null) return "계산 불가";
  return item.status === "FREE" ? "무료" : won(item.amountWon);
}

export function parseFeeTerms(date: string, time: string, minutes: string): FeeTerms | undefined {
  if (!/^20\d\d-\d\d-\d\d$/.test(date) || !z.iso.date().safeParse(date).success
    || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) || !/^\d{1,4}$/.test(minutes)) return;
  const durationMinutes = Number(minutes);
  if (durationMinutes < 1 || durationMinutes > maxStay) return;
  return { arrivalLocal: `${date}T${time}`, durationMinutes };
}

export function readFeeTerms(params: Pick<URLSearchParams, "getAll">) {
  const times = params.getAll("feeArrival"), lengths = params.getAll("feeMinutes");
  if (times.length !== 1 || lengths.length !== 1 || !/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(times[0])) return;
  return parseFeeTerms(times[0].slice(0, 10), times[0].slice(11), lengths[0]);
}
export const arrivalStamp = (terms: FeeTerms) => `${terms.arrivalLocal}:00+09:00`;
export const feeTermsKey = (terms?: FeeTerms) => terms ? `${terms.arrivalLocal}/${terms.durationMinutes}` : "";
export const departureStamp = (terms: FeeTerms) => new Date(Date.parse(arrivalStamp(terms)) + terms.durationMinutes * 60_000).toISOString();
export const formatKorea = (value: string) => labelTime.format(new Date(value));
export const feeSummary = (terms: FeeTerms) => `${formatKorea(arrivalStamp(terms))} → ${formatKorea(departureStamp(terms))} · ${terms.durationMinutes}분`;

export function currentKoreanInput() {
  const parts = Object.fromEntries(clock.formatToParts(Date.now()).map(({ type, value }) => [type, value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function client() { return createClient<paths>({ baseUrl: location.origin }); }

export async function estimateFees(terms: FeeTerms, ids: string[], signal: AbortSignal) {
  const result = await client().POST("/api/v1/parking-lots/fee-estimates/query", {
    body: { ids, arrivalAt: arrivalStamp(terms), durationMinutes: terms.durationMinutes }, signal, cache: "no-store",
  });
  if (!result.response.ok) throw new Error("Fee estimate request failed");
  const value = batchShape.parse(result.data);
  const readIds = new Set(value.items.map(({ id }) => id));
  if (readIds.size !== ids.length || value.items.length !== ids.length || ids.some((id) => !readIds.has(id))
    || value.durationMinutes !== terms.durationMinutes || Date.parse(value.arrivalAt) !== Date.parse(arrivalStamp(terms))) {
    throw new Error("Fee estimate reply did not match the request");
  }
  return value.items;
}

export async function feeSeries(id: string, terms: FeeTerms, maxDurationMinutes: number) {
  const result = await client().POST("/api/v1/parking-lots/{id}/fee-estimates/series", {
    params: { path: { id } }, body: { arrivalAt: arrivalStamp(terms), maxDurationMinutes }, cache: "no-store",
  });
  if (!result.response.ok) throw new Error("Fee series request failed");
  const value = seriesShape.parse(result.data);
  if (value.id !== id || value.maxDurationMinutes !== maxDurationMinutes || Date.parse(value.arrivalAt) !== Date.parse(arrivalStamp(terms))
    || !value.segments.every((part, i) => part.fromMinute === (value.segments[i - 1]?.throughMinute ?? 0) + 1
      && part.throughMinute >= part.fromMinute) || value.segments.at(-1)?.throughMinute !== maxDurationMinutes) {
    throw new Error("Fee series reply did not match the request");
  }
  return value.segments;
}
