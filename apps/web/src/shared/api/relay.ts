import type { NextRequest } from "next/server";

export function response(status: number, code: string) {
  return Response.json({ type: `urn:parkpredict:web:${code.toLowerCase()}`, title: code, status, code },
    { status, headers: { "Content-Type": "application/problem+json", "Cache-Control": "no-store" } });
}

export async function relay(request: NextRequest, path: string, body?: string) {
  try {
    const origin = new URL(process.env.PARKPREDICT_API_ORIGIN ?? "http://127.0.0.1:8080");
    if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password
      || origin.pathname !== "/" || origin.search || origin.hash) return response(502, "UPSTREAM_UNAVAILABLE");

    const target = new URL(path, origin);
    if (body === undefined) target.search = request.nextUrl.search;
    const timeout = AbortSignal.timeout(body === undefined ? 8_000 : 16_000);
    const upstream = await fetch(target, { cache: "no-store", redirect: "error",
      method: body === undefined ? "GET" : "POST", body,
      headers: { Accept: "application/json, application/problem+json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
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
