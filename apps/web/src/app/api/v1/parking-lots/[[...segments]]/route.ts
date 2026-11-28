import type { NextRequest } from "next/server";

export const runtime = "nodejs";
const base = "/api/v1/parking-lots";
const pathId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function response(status: number, code: string) {
  return Response.json({ type: `urn:parkpredict:web:${code.toLowerCase()}`, title: code, status, code },
    { status, headers: { "Content-Type": "application/problem+json", "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ segments?: string[] }> }) {
  const { segments = [] } = await params;
  const [segment] = segments;
  if (segments.length > 1) return response(404, "UNSUPPORTED_PATH");
  if (segment && !["map", "nearby"].includes(segment) && !pathId.test(segment)) return response(400, "INVALID_REQUEST");

  try {
    const origin = new URL(process.env.PARKPREDICT_API_ORIGIN ?? "http://127.0.0.1:8080");
    if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password
      || origin.pathname !== "/" || origin.search || origin.hash) return response(502, "UPSTREAM_UNAVAILABLE");

    const target = new URL(segment ? `${base}/${segment}` : base, origin);
    target.search = request.nextUrl.search;
    const timeout = AbortSignal.timeout(8_000);
    const upstream = await fetch(target, { cache: "no-store", redirect: "error",
      headers: { Accept: "application/json, application/problem+json" },
      signal: AbortSignal.any([request.signal, timeout]) });
    const headers = new Headers({ "Cache-Control": upstream.headers.get("cache-control") ?? "no-store" });
    for (const name of ["content-type", "retry-after"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    return error instanceof Error && error.name === "TimeoutError"
      ? response(504, "UPSTREAM_TIMEOUT") : response(502, "UPSTREAM_UNAVAILABLE");
  }
}
