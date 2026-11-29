import createClient from "openapi-fetch";
import { z } from "zod";
import type { paths } from "@/shared/api/generated/parking";
import { availabilityEntrySchema } from "./availability";
import { arrivalStamp, feeEstimateSchema, type FeeTerms } from "./pricing";

export const modes = ["BALANCED", "DISTANCE", "FEE", "AVAILABILITY", "CUSTOM"] as const;
export type RecommendationMode = (typeof modes)[number];
export const modeLabels = { BALANCED: "균형형", DISTANCE: "거리 우선", FEE: "요금 우선", AVAILABILITY: "주차 여유 우선", CUSTOM: "사용자 지정" };
const weightsShape = z.object({ distance: z.number().int(), fee: z.number().int(), availability: z.number().int() });
export type Weights = z.infer<typeof weightsShape>;
export const defaultWeights = { distance: 30, fee: 30, availability: 40 };
export const criterionLabels = { DISTANCE: "접근성", FEE: "경제성", AVAILABILITY: "검증된 현재 여유" };
export const bandLabels = { RANKED: "추천 순위", PARTIAL: "평가 정보 부족", REVIEW: "운영 확인 필요", EXCLUDED: "추천 제외" };
export const reasonLabels = {
  WITHIN_HOURS: "예정 시간 전체 운영", PARTIAL_HOURS: "운영 시간과 일부만 겹침", HOURS_UNKNOWN: "운영 시간 확인 필요",
  OUTSIDE_HOURS: "예정 시간이 운영 범위 밖", OUTSIDE_RADIUS: "설정 반경 밖", LOCATION_UNKNOWN: "시설 위치 미확인",
  FACILITY_NOT_FOUND: "카탈로그 시설 없음", FEE_UNKNOWN: "예상 요금 계산 불가",
  FRESH_AVAILABILITY_UNKNOWN: "검증된 최신 주차 현황 없음", SOURCE_REPORTED: "공단 보고값 참고", CURRENTLY_FULL: "확인 시점 만차",
  NEAR_DESTINATION: "설정 반경 안쪽 3분의 1", LOW_ESTIMATED_FEE: "예상 요금 5천 원 이하",
};
const criterion = z.enum(["DISTANCE", "FEE", "AVAILABILITY"]);
const item = z.object({
  id: z.uuid(), facility: z.object({ name: z.string(), totalSpaces: z.number().int().nullish(), distanceM: z.number().nonnegative().nullish() }).nullable(),
  fee: feeEstimateSchema, availability: availabilityEntrySchema.nullish(), rank: z.number().int().positive().nullable(), score: z.number().min(0).max(100.000001).nullable(),
  breakdown: z.array(z.object({ criterion, score: z.number(), appliedWeight: z.number(), points: z.number() })),
  reasons: z.array(z.enum(Object.keys(reasonLabels) as [keyof typeof reasonLabels, ...(keyof typeof reasonLabels)[]])),
});
const result = z.object({ arrivalAt: z.iso.datetime({ offset: true }), durationMinutes: z.number().int(),
  radiusMeters: z.number().int(), evaluatedAt: z.iso.datetime(), evaluatedCount: z.number().int(),
  rankedCount: z.number().int(), reviewCount: z.number().int(), excludedCount: z.number().int(),
  partialScope: z.boolean(), usesFreshAvailability: z.boolean(), availabilityIssue: z.string().nullish(), weights: weightsShape,
  groups: z.array(z.object({ band: z.enum(["RANKED", "PARTIAL", "REVIEW", "EXCLUDED"]), criteria: z.array(criterion), items: z.array(item) })),
});
export type Recommendation = z.infer<typeof result>;
export type RecommendationItem = z.infer<typeof item>;
export type RecommendationInput = { ids: string[]; destination: { longitude: number; latitude: number }; radiusMeters: number;
  terms: FeeTerms; partialScope: boolean };
export type Preference = { mode: RecommendationMode; weights: Weights };
export type MapLabels = ReadonlyMap<string, string>;
export const emptyMapLabels: MapLabels = new Map();

export async function queryRecommendations(input: RecommendationInput, preference: Preference, signal: AbortSignal) {
  const { terms, ...scope } = input;
  const response = await createClient<paths>({ baseUrl: location.origin }).POST("/api/v1/parking-lots/recommendations/query", {
    body: { ...scope, arrivalAt: arrivalStamp(terms), durationMinutes: terms.durationMinutes, ...preference }, signal, cache: "no-store",
  });
  if (!response.response.ok) throw new Error("Recommendation request failed");
  const data = result.parse(response.data);
  const returned = data.groups.flatMap(group => group.items.map(row => row.id));
  if (returned.length !== input.ids.length || new Set(returned).size !== returned.length
    || input.ids.some(id => !returned.includes(id)) || data.durationMinutes !== terms.durationMinutes
    || data.radiusMeters !== input.radiusMeters || Date.parse(data.arrivalAt) !== Date.parse(arrivalStamp(terms))) {
    throw new Error("Recommendation response does not match request");
  }
  return data;
}
