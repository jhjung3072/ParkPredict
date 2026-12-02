import { http, HttpResponse } from "msw";
import type { Report } from "@/entities/exploration-analytics/api";
import type { Recommendation } from "@/entities/parking-lot/recommendation";
import type { FeeTerms } from "@/entities/parking-lot/pricing";
import type { paths } from "@/shared/api/generated/parking";
import { alpha, beta, extra, fixtureDetail, fixturePage } from "../tests/fixtures/parking";
import { availabilityResult } from "../tests/fixtures/availability";
import { feeBatch, feeGraph, pricingRows, quote } from "../tests/fixtures/pricing";

export const time = "2026-12-01T02:00:00.000Z";
export const terms: FeeTerms = { arrivalLocal: "2026-12-01T11:00", durationMinutes: 60 };
export const rows = pricingRows.map((lot, index) => ({ ...lot, distanceM: 40 + index * 70 }));
export const longLot = { ...rows[0], name: "가람 제1 공영주차장 지하 환승센터 장기 이용 구역" };
export const availability = availabilityResult([alpha.id, extra.id, beta.id,
  "00000000-0000-4000-8000-000000000004", "00000000-0000-4000-8000-000000000005"],
{ now: Date.parse(time) }).items;
export const rankedItems: Recommendation["groups"][number]["items"] = rows.map((facility, index) => ({
  id: facility.id, facility, fee: quote(facility.id, 60), rank: index + 1, score: 86 - index * 11,
  breakdown: [{ criterion: "DISTANCE", score: 86 - index * 11, appliedWeight: 100, points: 86 - index * 11 }],
  reasons: ["FRESH_AVAILABILITY_UNKNOWN"],
}));
export const recommendation: Recommendation = {
  evaluatedAt: time, durationMinutes: 60, arrivalAt: time, radiusMeters: 1000,
  evaluatedCount: 3, rankedCount: 3, reviewCount: 0, excludedCount: 0, usesFreshAvailability: false,
  weights: { distance: 100, fee: 0, availability: 0 }, partialScope: false,
  groups: [{ band: "RANKED", criteria: ["DISTANCE"], items: rankedItems }],
};

const facility = {
  id: alpha.id, name: alpha.name, region: "SEOUL" as const, longitude: 126.978, latitude: 37.5665,
  count: 12, selections: 9, comparisons: 3,
};

export const report: Report = {
  summary: { total: 20, referencedEvents: 12, locatedEvents: 12, missingFacilityReferences: 0,
    missingCoordinateReferences: 0, unknownRegionReferences: 0, latestProcessedAt: time },
  types: [{ key: "PARKING_SELECTED", count: 9 }, { key: "COMPARISON_EXECUTED", count: 3 }],
  daily: [{ key: "2026-11-29", count: 7 }, { key: "2026-11-30", count: 13 }],
  hours: Array.from({ length: 24 }, (_, i) => ({ key: String(i), count: i === 11 ? 13 : i === 14 ? 7 : 0 })),
  weekdays: Array.from({ length: 7 }, (_, i) => ({ key: String(i + 1), count: i === 0 ? 13 : i === 6 ? 7 : 0 })),
  facilities: [facility], regions: [{ key: "SEOUL", count: 12, distinctEvents: 12 }],
  patterns: [], criteria: [], weights: { count: 0, distance: null, fee: null, availability: null },
};

const parking = "/api/v1/parking-lots";
type ParkingPost =
  | "/api/v1/parking-lots/availability/query"
  | "/api/v1/parking-lots/fee-estimates/query"
  | "/api/v1/parking-lots/{id}/fee-estimates/series"
  | "/api/v1/parking-lots/recommendations/query";
type RequestBody<Route extends ParkingPost> = paths[Route]["post"]["requestBody"]["content"]["application/json"];
type NoPathParams = Record<string, never>;

export const fixtureHandlers = [
  http.get(parking, () => HttpResponse.json(fixturePage(rows))),
  http.get(parking + "/nearby", () => HttpResponse.json(fixturePage(rows))),
  http.get(parking + "/map", () => HttpResponse.json(fixturePage(rows))),
  http.get(parking + "/:id", ({ params }) => {
    const lot = rows.find(row => row.id === params.id);
    return lot ? HttpResponse.json(fixtureDetail(lot)) : new HttpResponse(null, { status: 404 });
  }),
  http.post<NoPathParams, RequestBody<"/api/v1/parking-lots/availability/query">>(
    parking + "/availability/query", async ({ request }) => HttpResponse.json(availabilityResult((await request.json()).ids)),
  ),
  http.post<NoPathParams, RequestBody<"/api/v1/parking-lots/fee-estimates/query">>(
    parking + "/fee-estimates/query", async ({ request }) => HttpResponse.json(feeBatch(await request.json())),
  ),
  http.post<{ id: string }, RequestBody<"/api/v1/parking-lots/{id}/fee-estimates/series">>(
    parking + "/:id/fee-estimates/series", async ({ params, request }) => {
      const { arrivalAt, maxDurationMinutes } = await request.json();
      return HttpResponse.json(feeGraph(params.id, arrivalAt, maxDurationMinutes));
    },
  ),
  http.post<NoPathParams, RequestBody<"/api/v1/parking-lots/recommendations/query">>(
    parking + "/recommendations/query", async ({ request }) => {
      const { ids, durationMinutes, arrivalAt, radiusMeters, partialScope } = await request.json();
      const items = rankedItems.filter(item => ids.includes(item.id)).map((item, index) => ({
        ...item, rank: index + 1, fee: quote(item.id, durationMinutes),
      }));
      return HttpResponse.json({
        ...recommendation, durationMinutes, arrivalAt, radiusMeters, partialScope,
        evaluatedCount: items.length, rankedCount: items.length,
        groups: [{ ...recommendation.groups[0], items }],
      });
    },
  ),
  http.get("/api/v1/places/search", () => HttpResponse.json({ items: [], truncated: false })),
  http.post("/api/v1/analytics/events", () => new HttpResponse(null, { status: 202 })),
  http.get("/api/v1/analytics/dashboard", () => HttpResponse.json({ queriedAt: time, report })),
  http.get("/api/v1/analytics/map", () => HttpResponse.json({
    queriedAt: time, resolution: "GRID", gridDegrees: 1, truncated: false,
    cells: [{ ...facility, key: "127:38", id: null, name: null, facilities: 1 }],
  })),
  http.get("/map-styles/:style", ({ params }) => HttpResponse.json({
    version: 8, sources: { openmaptiles: { type: "vector", tiles: [location.origin + "/fixture/tiles/{z}/{x}/{y}.pbf"],
      minzoom: 0, maxzoom: 14, attribution: "벡터 테스트 자료" } },
    layers: [
      { type: "background", id: "background", paint: { "background-color": params.style === "parkpredict-light.json" ? "#dfeaf3" : "#102037" } },
      { type: "fill", id: "fixture", source: "openmaptiles", "source-layer": "building", paint: { "fill-color": "#526981" } },
    ],
  })),
  http.get("/fixture/tiles/:zoom/:x/:y", () => HttpResponse.arrayBuffer(
    Uint8Array.from([26, 15, 10, 8, 98, 117, 105, 108, 100, 105, 110, 103, 40, 128, 32, 120, 2]).buffer,
    { headers: { "content-type": "application/vnd.mapbox-vector-tile" } })),
];
