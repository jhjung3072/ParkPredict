import type { NextRequest } from "next/server";
import { apiRoute } from "@/shared/telemetry/routes";

export function response(status: number, code: string) {
  return Response.json({ type: `urn:parkpredict:web:${code.toLowerCase()}`, title: code, status, code },
    { status, headers: { "Content-Type": "application/problem+json", "Cache-Control": "no-store" } });
}

export async function relay(request: NextRequest, path: string, body?: string, timeoutMs = body === undefined ? 8_000 : 16_000) {
  try {
    const origin = new URL(process.env.PARKPREDICT_API_ORIGIN ?? "http://127.0.0.1:8080");
    if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password
      || origin.pathname !== "/" || origin.search || origin.hash) return response(502, "UPSTREAM_UNAVAILABLE");

    const target = new URL(path, origin);
    if (body === undefined) target.search = request.nextUrl.search;
    const timeout = AbortSignal.timeout(timeoutMs);
    const route = target.origin === origin.origin ? apiRoute(target.pathname) : undefined;
    const trace = process.env.NEXT_PUBLIC_SENTRY_ENABLED === "true" && route
      ? await import("@/shared/telemetry/server").then(module => module.traceHeaders(request.method, route)).catch(() => undefined)
      : undefined;
    const upstream = await fetch(target, { cache: "no-store", redirect: "error",
      method: body === undefined ? "GET" : "POST", body,
      headers: { Accept: "application/json, application/problem+json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...trace },
      signal: AbortSignal.any([request.signal, timeout]) });
    const headers = new Headers({ "Cache-Control": upstream.headers.get("cache-control") ?? "no-store" });
    for (const name of ["content-type", "retry-after", "x-request-id"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    if (process.env.NEXT_PUBLIC_SENTRY_ENABLED === "true" && apiRoute(path)) {
      void import("@/shared/telemetry/server").then(module => module.relayFailure(error)).catch(() => undefined);
    }
    return error instanceof Error && error.name === "TimeoutError"
      ? response(504, "UPSTREAM_TIMEOUT") : response(502, "UPSTREAM_UNAVAILABLE");
  }
}

export async function relayJson(request: NextRequest, path: string, maxBytes: number, timeoutMs?: number) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return response(415, "INVALID_REQUEST");
  }
  if (Number(request.headers.get("content-length")) > maxBytes) return response(413, "INVALID_REQUEST");
  const reader = request.body?.getReader();
  if (!reader) return response(400, "INVALID_REQUEST");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => undefined);
        return response(413, "INVALID_REQUEST");
      }
      body += decoder.decode(part.value, { stream: true });
    }
    body += decoder.decode();
  } catch {
    return response(400, "INVALID_REQUEST");
  }
  return relay(request, path, body, timeoutMs);
}
