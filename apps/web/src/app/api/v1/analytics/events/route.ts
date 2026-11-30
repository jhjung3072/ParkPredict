import type { NextRequest } from "next/server";
import { relayJson } from "@/shared/api/relay";

export const runtime = "nodejs";

export function POST(request: NextRequest) {
  return relayJson(request, "/api/v1/analytics/events", 4096, 4000);
}
