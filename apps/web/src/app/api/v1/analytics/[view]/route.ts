import type { NextRequest } from "next/server";
import { relay, response } from "@/shared/api/relay";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ view: string }> }) {
  const { view } = await params;
  if (view !== "dashboard" && view !== "map") return response(404, "UNSUPPORTED_PATH");
  if (request.nextUrl.search.length > 1024) return response(400, "INVALID_ANALYTICS_FILTER");
  return relay(request, "/api/v1/analytics/" + view);
}
