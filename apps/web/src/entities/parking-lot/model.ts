import type { components, paths } from "@/shared/api/generated/parking";

export const parkingPath = "/api/v1/parking-lots";
export const detailPath = "/api/v1/parking-lots/{id}";
export type SearchQuery = NonNullable<paths[typeof parkingPath]["get"]["parameters"]["query"]>;
export type ParkingLot = components["schemas"]["Item"] & { id: string; name: string };
export type ParkingDetail = components["schemas"]["Detail"] & { id: string; name: string };
export type ParkingPage = { items: ParkingLot[]; nextCursor: string | null; truncated: boolean };

export const ownershipLabels = { PUBLIC: "공영", PRIVATE: "민영" };
export const typeLabels = { ON_STREET: "노상", OFF_STREET: "노외", ATTACHED: "부설" };
export const feeLabels = { FREE: "무료", PAID: "유료", MIXED: "혼합" };
export const locationLabels = { VALID: "좌표 확인", MISSING: "좌표 미제공", INVALID: "좌표 무효", UNVERIFIED_CRS: "좌표계 미확인" };

export function label(labels: Record<string, string>, value?: string | null) {
  return value ? labels[value] ?? "미제공" : "미제공";
}

const number = new Intl.NumberFormat("ko-KR");
export function amount(value: unknown, unit: string) {
  return typeof value === "number" && Number.isFinite(value) ? `${number.format(value)}${unit}` : "미제공";
}

export function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value : "미제공";
}
