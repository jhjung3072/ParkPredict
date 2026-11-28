import type { NextRequest } from "next/server";
import { relay } from "@/shared/api/relay";

export const runtime = "nodejs";

export function GET(request: NextRequest) {
  return relay(request, "/api/v1/places/search");
}
