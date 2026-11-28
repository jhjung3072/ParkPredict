import { z } from "zod";
import type { SearchQuery } from "@/entities/parking-lot/model";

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
export type Criteria = z.output<typeof searchSchema>;
export const filterKeys = ["ownership", "lotType", "feeType", "minSpaces", "validLocation", "accessibleParking"] as const;
type SearchParams = Pick<URLSearchParams, "getAll">;

export function parseCriteria(params: SearchParams): Criteria {
  const criteria: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(searchSchema.shape)) {
    const values = params.getAll(key);
    if (values.length !== 1) continue;
    const parsed = schema.safeParse(values[0]);
    if (parsed.success && parsed.data !== "" && !(key === "sort" && parsed.data === "id")) criteria[key] = parsed.data;
  }
  return searchSchema.keyof().options.reduce<Criteria>((result, key) => {
    if (Object.hasOwn(criteria, key)) Object.assign(result, { [key]: criteria[key] });
    return result;
  }, {});
}

export function criteriaSearch(criteria: Criteria) {
  const params = new URLSearchParams();
  for (const key of searchSchema.keyof().options) {
    const value = criteria[key];
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return params.toString();
}

export function queryParams(criteria: Criteria, cursor?: string): SearchQuery {
  return { ...criteria, limit: 20, ...(cursor ? { cursor } : {}) };
}
