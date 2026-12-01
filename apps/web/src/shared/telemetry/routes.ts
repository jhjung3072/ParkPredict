const paths = [
  "/api/v1/parking-lots", "/api/v1/parking-lots/map", "/api/v1/parking-lots/nearby",
  "/api/v1/parking-lots/[id]", "/api/v1/parking-lots/[id]/fee-estimates/series",
  "/api/v1/parking-lots/availability/query", "/api/v1/parking-lots/fee-estimates/query",
  "/api/v1/parking-lots/recommendations/query", "/api/v1/places/search",
  "/api/v1/analytics/dashboard", "/api/v1/analytics/map",
];

export function apiRoute(raw: string): string | undefined {
  const path = raw.split(/[?#]/, 1)[0]
    .replace(/^\/api\/v1\/parking-lots\/[a-f0-9-]{36}(?=\/|$)/i, "/api/v1/parking-lots/[id]");
  return paths.find(route => route === path);
}

export function pathOf(raw: string): string {
  try { return new URL(raw, "http://parkpredict.invalid").pathname; }
  catch { return ""; }
}

export function traceTargets(origin: string): RegExp[] {
  const escape = (value: string) => value.replace(/[|\\{}()[\]^$+*?.]/g, "\\$&");
  const suffix = paths.map(path => escape(path).replace("\\[id\\]", "[a-fA-F0-9-]{36}")).join("|");
  return [new RegExp(`^(?:${escape(origin)})?(?:${suffix})(?:\\?|$)`)];
}

export function operationName(raw: string | undefined): string {
  const [method, value] = raw?.match(/^(GET|POST|HEAD) (.+)$/)?.slice(1) ?? ["", raw ?? ""];
  const path = pathOf(value);
  const route = apiRoute(path) ?? (path === "/" || path === "/analytics" ? path : undefined);
  return route ? [method, route].filter(Boolean).join(" ") : "parkpredict";
}

const samplingFields: Record<string, RegExp> = {
  trace_id: /^[a-f0-9]{32}$/, public_key: /^[a-f0-9]{32}$/, sampled: /^(?:true|false)$/,
  sample_rate: /^(?:0(?:\.\d{1,17})?|1(?:\.0{1,17})?)$/,
  sample_rand: /^(?:0(?:\.\d{1,17})?|1(?:\.0{1,17})?)$/,
};

export function safeSamplingField(key: string, value: unknown): value is string {
  return typeof value === "string" && Object.hasOwn(samplingFields, key) && samplingFields[key].test(value);
}
