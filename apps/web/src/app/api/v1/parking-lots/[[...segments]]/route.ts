import type { NextRequest } from "next/server";
import { relay, response } from "@/shared/api/relay";

export const runtime = "nodejs";
const base = "/api/v1/parking-lots";
const pathId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: { params: Promise<{ segments?: string[] }> }) {
  const { segments = [] } = await params;
  const [segment] = segments;
  if (segments.length > 1) return response(404, "UNSUPPORTED_PATH");
  if (segment && !["map", "nearby"].includes(segment) && !pathId.test(segment)) return response(400, "INVALID_REQUEST");

  return relay(request, segment ? `${base}/${segment}` : base);
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ segments?: string[] }> }) {
  const { segments = [] } = await params;
  if (segments.length !== 2 || segments[0] !== "availability" || segments[1] !== "query") {
    return response(404, "UNSUPPORTED_PATH");
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return response(415, "INVALID_REQUEST");
  }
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
      if (size > 24_000) {
        await reader.cancel();
        return response(413, "INVALID_REQUEST");
      }
      body += decoder.decode(part.value, { stream: true });
    }
    body += decoder.decode();
  } catch {
    return response(400, "INVALID_REQUEST");
  }
  return relay(request, `${base}/availability/query`, body);
}
