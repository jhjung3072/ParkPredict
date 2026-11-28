import createClient from "openapi-fetch";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import type { paths } from "@/shared/api/generated/parking";
import { detailPath, parkingPath, type ParkingDetail, type ParkingPage } from "./model";
import { criteriaSearch, queryParams, type Criteria } from "./search";

export class ParkingRequestError extends Error {
  constructor(readonly kind: "http" | "network" | "response", readonly status?: number) {
    super(kind);
  }
}

const optionalText = z.string().nullable().optional();
const optionalNumber = z.number().nullable().optional();
const optionalBoolean = z.boolean().nullable().optional();
const itemShape = z.object({
  id: z.uuid(), name: z.string(), totalSpaces: optionalNumber, roadAddress: optionalText,
  lotAddress: optionalText, ownership: optionalText, lotType: optionalText, feeType: optionalText,
  locationStatus: optionalText, longitude: optionalNumber, latitude: optionalNumber,
  accessibleParking: optionalBoolean,
  distanceM: optionalNumber,
});
const pageShape = z.object({
  items: z.array(itemShape),
  nextCursor: z.string().nullable().optional(),
  truncated: z.boolean().optional(),
});
const detailShape = itemShape.extend({
  feeTerms: z.record(z.string(), z.unknown()).nullable().optional(),
  operatingHours: z.record(z.string(), z.unknown()).nullable().optional(),
  referenceDate: optionalText, sourceCode: optionalText, managerName: optionalText, providerName: optionalText,
});

function client() {
  return createClient<paths>({ baseUrl: window.location.origin });
}

async function request<T>(operation: () => Promise<T>, signal: AbortSignal): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (signal.aborted || (error instanceof Error && error.name === "AbortError")) throw error;
    if (error instanceof ParkingRequestError) throw error;
    throw new ParkingRequestError(error instanceof SyntaxError ? "response" : "network");
  }
}

export const parkingKeys = {
  list: (criteria: Criteria, temporary?: string) => temporary
    ? ["parking", "list", "temporary", temporary, criteriaSearch({ ...criteria, spatial: undefined, sort: undefined })] as const
    : ["parking", "list", criteriaSearch(criteria)] as const,
  detail: (id: string | null) => ["parking", "detail", id] as const,
};

export function listOptions(criteria: Criteria, temporary?: string) {
  return infiniteQueryOptions({
    queryKey: parkingKeys.list(criteria, temporary),
    ...(temporary ? { gcTime: 0 } : {}),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ signal, pageParam }): Promise<ParkingPage> => request(async () => {
      const path = criteria.spatial?.mode === "bbox" ? "/api/v1/parking-lots/map"
        : criteria.spatial?.mode === "radius" ? "/api/v1/parking-lots/nearby" : parkingPath;
      const result = await client().GET(path, { params: { query: queryParams(criteria, pageParam) }, signal });
      if (!result.response.ok) throw new ParkingRequestError("http", result.response.status);
      const shape = pageShape.safeParse(result.data);
      if (!shape.success || !result.data?.items) throw new ParkingRequestError("response");
      const items = result.data.items.map((item, index) => ({ ...item,
        id: shape.data.items[index].id, name: shape.data.items[index].name }));
      return { items, nextCursor: criteria.spatial?.mode === "bbox" ? null : shape.data.nextCursor ?? null,
        truncated: shape.data.truncated ?? false };
    }, signal),
    getNextPageParam: (last, _pages, _param, previous) =>
      last.nextCursor && !previous.includes(last.nextCursor) ? last.nextCursor : undefined,
  });
}

export function detailOptions(id: string | null) {
  return queryOptions({
    queryKey: parkingKeys.detail(id),
    enabled: id !== null,
    queryFn: ({ signal }): Promise<ParkingDetail> => request(async () => {
      if (id === null) throw new ParkingRequestError("response");
      const result = await client().GET(detailPath, { params: { path: { id } }, signal });
      if (!result.response.ok) throw new ParkingRequestError("http", result.response.status);
      const shape = detailShape.safeParse(result.data);
      if (!shape.success || shape.data.id !== id) throw new ParkingRequestError("response");
      return { ...result.data, id: shape.data.id, name: shape.data.name };
    }, signal),
  });
}

export function errorMessage(error: unknown) {
  if (error instanceof ParkingRequestError) {
    if (error.status === 404) return "선택한 주차장 정보를 찾을 수 없습니다.";
    if (error.status === 409) return "주차장 데이터가 갱신됐습니다. 첫 페이지부터 다시 조회해 주세요.";
    if (error.kind === "response") return "응답을 읽을 수 없습니다. 잠시 후 다시 시도해 주세요.";
    if (error.kind === "network") return "네트워크 연결을 확인한 후 다시 시도해 주세요.";
    if (error.status === 504) return "조회 시간이 초과됐습니다. 다시 시도해 주세요.";
  }
  return "주차장 정보를 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.";
}

export function retryParking(count: number, error: Error) {
  return count < 1 && error instanceof ParkingRequestError
    && (error.kind === "network" || (error.status ?? 0) >= 500);
}
