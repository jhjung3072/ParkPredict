import type { Page } from "@playwright/test";

const tiles = "https://parkpredict-vector.invalid/tile/{z}/{x}/{y}.pbf";
const emptyMvt = Buffer.from([0x1a, 0x0f, 0x0a, 0x08, ...Buffer.from("building"), 0x28, 0x80, 0x20, 0x78, 0x02]);

export function fixtureStyle(light = false) {
  return { version: 8, name: light ? "ParkPredict Light" : "ParkPredict Dark",
    sources: { openmaptiles: { type: "vector", tiles: [tiles], minzoom: 0, maxzoom: 14, attribution: "벡터 테스트 자료" } },
    layers: [
      { type: "background", id: "background", paint: { "background-color": light ? "#edf1f4" : "#101c2c" } },
      { type: "fill", id: "fixture-buildings", source: "openmaptiles", "source-layer": "building",
        paint: { "fill-color": light ? "#d8e2ea" : "#2a3b50" } },
      { type: "fill-extrusion", id: "pp-building-height", source: "openmaptiles", "source-layer": "building",
        layout: { visibility: "none" }, paint: { "fill-extrusion-height": 4 } },
    ] };
}

export async function mockVectorTiles(page: Page) {
  await page.route("https://tiles.openfreemap.org/**", (route) => route.abort());
  await page.route("**/map-styles/parkpredict-*.json", (route) =>
    route.fulfill({ json: fixtureStyle(route.request().url().endsWith("light.json")) }));
  await page.route("https://parkpredict-vector.invalid/**", (route) =>
    route.fulfill({ contentType: "application/vnd.mapbox-vector-tile", body: emptyMvt, headers: { "Access-Control-Allow-Origin": "*" } }));
}
