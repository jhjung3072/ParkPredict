import { expect, it, vi } from "vitest";
import type { Map as VectorMap } from "maplibre-gl";
import { lngLat, parkingFeatures, radiusRing, sameParking } from "@/widgets/parking-explorer/vector-geojson";
import { parkingKeys } from "@/entities/parking-lot/api";
import { readMapPreference } from "@/shared/lib/map-preference";
import { vectorLayers } from "@/widgets/parking-explorer/vector-layers";
import { alpha, beta, extra } from "../fixtures/parking";

it("영속 설정에는 알려진 지도 옵션만 복원한다", () => {
  expect(readMapPreference("light")).toBe("light");
  expect(readMapPreference("kakao")).toBe("kakao");
  expect(readMapPreference("invalid")).toBe("auto");
});

it("GeoJSON에서 UUID와 경도·위도 순서를 유지하고 무효 좌표를 제외한다", () => {
  const result = parkingFeatures([alpha, beta, { ...extra, longitude: -181 }]);
  expect(result.features).toHaveLength(1);
  expect(result.features[0]).toMatchObject({ id: alpha.id, geometry: { type: "Point", coordinates: [alpha.longitude, alpha.latitude] } });
  expect(result.features[0].properties.lotId).toBe(alpha.id);
  expect(result.features[0].properties).not.toHaveProperty("roadAddress");
});

it("시설의 정렬·이름만 바뀌면 클러스터 원천을 재계산하지 않는다", () => {
  const original = parkingFeatures([alpha, extra]);
  expect(sameParking(original, parkingFeatures([extra, { ...alpha, name: "수정" }]))).toBe(true);
  expect(sameParking(original, parkingFeatures([{ ...extra, longitude: 126 }, alpha]))).toBe(false);
  expect(sameParking(original, parkingFeatures([alpha]))).toBe(false);
});

it("검색 반경은 픽셀 대신 WGS84의 닫힌 지리 폴리곤을 사용한다", () => {
  const center = { longitude: 126.978, latitude: 37.5665 };
  const ring = radiusRing(center, 500);
  expect(ring).toHaveLength(97);
  expect(ring[0]).toEqual(ring.at(-1));
  expect(ring[0][0]).toBeCloseTo(lngLat(center)[0], 10);
  expect((ring[0][1] - center.latitude) * (Math.PI / 180) * 6_371_008.8).toBeCloseTo(500, 6);
  expect(ring[24][0]).toBeLessThan(center.longitude);
});

it("임시 반경 쿼리 키에 장소 좌표를 포함하지 않는다", () => {
  const key = parkingKeys.list({ name: "주차장", spatial: { mode: "radius", longitude: 126.978, latitude: 37.5665, radiusM: 500 } }, "session:3");
  expect(key).toEqual(["parking", "list", "temporary", "session:3", "name=%EC%A3%BC%EC%B0%A8%EC%9E%A5"]);
});

it("선택과 반경은 클러스터 원천을 다시 전송하지 않고 스타일 소스를 한 번씩 만든다", () => {
  const sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
  const layers = new Set<string>();
  const app = {
    getSource: (id: string) => sources.get(id),
    addSource: (id: string) => sources.set(id, { setData: vi.fn().mockResolvedValue(undefined) }),
    addLayer: vi.fn(({ id }: { id: string }) => layers.add(id)),
    getLayer: (id: string) => layers.has(id),
  };
  const overlay = vectorLayers(app as unknown as VectorMap, "dark", vi.fn());
  overlay.attach();
  const initialLayerCount = app.addLayer.mock.calls.length;
  const rows = [alpha, extra];
  overlay.update(rows, null);
  const parking = sources.get("pp-parking")!;
  const selection = sources.get("pp-selection")!;
  overlay.update(rows, alpha.id);
  overlay.update([{ ...extra }, { ...alpha }], alpha.id,
    { mode: "radius", longitude: 126.978, latitude: 37.5665, radiusM: 500 });
  expect(parking.setData).toHaveBeenCalledTimes(1);
  expect(selection.setData).toHaveBeenCalledTimes(1);
  expect(sources.get("pp-destination")!.setData).toHaveBeenCalledTimes(1);
  overlay.attach();
  expect(app.addLayer).toHaveBeenCalledTimes(initialLayerCount);
});
