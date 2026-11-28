import { queryOptions } from "@tanstack/react-query";
import createClient from "openapi-fetch";
import { z } from "zod";
import type { paths } from "@/shared/api/generated/parking";

const placeShape = z.object({ id: z.string().min(1), name: z.string().min(1), address: z.string(),
  roadAddress: z.string(), longitude: z.number().min(-180).max(180), latitude: z.number().min(-90).max(90) });
const pageShape = z.object({ items: z.array(placeShape), hasNext: z.boolean() });
export type Place = z.infer<typeof placeShape>;

const messages: Record<string, string> = {
  PLACE_UNCONFIGURED: "목적지 검색 설정을 확인해 주세요.",
  PLACE_AUTH: "목적지 검색 인증을 확인해 주세요.",
  PLACE_QUOTA: "목적지 검색 사용 한도에 도달했습니다.",
  PLACE_TEMPORARY: "목적지 검색이 지연되고 있습니다. 잠시 후 다시 시도하세요.",
  PLACE_RESPONSE: "목적지 응답을 읽지 못했습니다.",
  INVALID_REQUEST: "검색어와 페이지를 확인해 주세요.",
  UPSTREAM_TIMEOUT: "목적지 응답 시간이 초과됐습니다.",
};
const unavailable = "목적지 검색에 연결할 수 없습니다. 잠시 후 다시 시도하세요.";

export function placesOptions(query: string, page: number, enabled: boolean, requestId: string) {
  return queryOptions({
    queryKey: ["places", enabled ? requestId : "closed"] as const,
    enabled: enabled && Boolean(query),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      const result = await createClient<paths>({ baseUrl: window.location.origin })
        .GET("/api/v1/places/search", { params: { query: { query, page, limit: 8 } }, signal })
        .catch((error: unknown) => {
          if (signal.aborted) throw error;
          throw new Error(unavailable);
        });
      if (!result.response.ok) {
        const error = z.object({ code: z.string() }).safeParse(result.error);
        throw new Error(error.success && Object.hasOwn(messages, error.data.code) ? messages[error.data.code] : unavailable);
      }
      const data = pageShape.safeParse(result.data);
      if (!data.success) throw new Error(messages.PLACE_RESPONSE);
      return data.data;
    },
  });
}
