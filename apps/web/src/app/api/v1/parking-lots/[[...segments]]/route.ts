import type { NextRequest } from "next/server";
import { relay, relayJson, response } from "@/shared/api/relay";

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
  const [first, second, third] = segments;
  const validQuery = segments.length === 2 && second === "query" && ["availability", "fee-estimates", "recommendations"].includes(first);
  const validSeries = segments.length === 3 && pathId.test(first) && second === "fee-estimates" && third === "series";
  if (!validQuery && !validSeries) return response(404, "UNSUPPORTED_PATH");
  return relayJson(request, `${base}/${segments.join("/")}`, 24_000);
}
