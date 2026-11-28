import { afterEach, expect, it, vi } from "vitest";
import { criteriaSearch, lotPoint, parseCriteria, queryParams, validBounds } from "@/entities/parking-lot/search";
import { loadKakao, readBounds } from "@/widgets/parking-explorer/kakao-sdk";
import { createMarkerLayer } from "@/widgets/parking-explorer/marker-layer";
import { installKakaoFixture } from "../fixtures/kakao";
import { alpha, beta, extra } from "../fixtures/parking";

afterEach(() => { delete window.kakao; document.head.querySelector('script[src*="dapi.kakao.com"]')?.remove(); vi.useRealTimers(); });

it("좌표 순서를 유지하고 300건 공간 조회에 커서를 넣지 않는다", () => {
  const spatial = { mode: "bbox", west: 126.9, south: 37.5, east: 127, north: 37.6 } as const;
  const criteria = { spatial, feeType: "FREE" } as const;
  expect(parseCriteria(new URLSearchParams(criteriaSearch(criteria)))).toEqual(criteria);
  expect(queryParams(criteria, "old")).toEqual({ ...spatial, feeType: "FREE", limit: 300 });
  expect(validBounds({ ...spatial, east: 129 })).toBe(false);
  expect(validBounds({ ...spatial, west: 128 })).toBe(false);
  expect(validBounds({ ...spatial, north: NaN })).toBe(false);
  expect(parseCriteria(new URLSearchParams(criteriaSearch(criteria) + "&west=127"))).toEqual({ feeType: "FREE" });
  expect(lotPoint(beta)).toBeNull();
  expect(lotPoint({ ...alpha, latitude: 126 })).toBeNull();
});

it("반경 URL과 리스트 정렬을 정규화하며 새로운 반경에 이전 커서를 넣지 않는다", () => {
  const spatial = { mode: "radius", longitude: 126.97, latitude: 37.55, radiusM: 500 } as const;
  const criteria = parseCriteria(new URLSearchParams(criteriaSearch({ spatial }) + "&sort=name"));
  expect(criteria).toEqual({ spatial });
  expect(queryParams(criteria, "next")).toMatchObject({ ...spatial, sort: "distance", cursor: "next" });
  const next = { spatial: { ...spatial, radiusM: 1000 } };
  expect(criteriaSearch(next)).not.toBe(criteriaSearch(criteria));
  expect(queryParams(next)).not.toHaveProperty("cursor");
  expect(parseCriteria(new URLSearchParams("mode=radius&longitude=0&latitude=1&radiusM=10001"))).toEqual({});
});

it("SDK 요청을 공유하고 실패한 스크립트를 정리하여 재시도한다", async () => {
  await expect(loadKakao(undefined)).rejects.toMatchObject({ kind: "missing" });
  const first = loadKakao("fixture-public");
  expect(loadKakao("fixture-public")).toBe(first);
  const selector = 'script[src*="dapi.kakao.com"]';
  const script = document.head.querySelector<HTMLScriptElement>(selector)!;
  expect(document.head.querySelectorAll(selector)).toHaveLength(1);
  expect(new URL(script.src).searchParams.get("libraries")).toBe("clusterer");
  script.dispatchEvent(new Event("error"));
  await expect(first).rejects.toMatchObject({ kind: "unavailable" });
  expect(script.isConnected).toBe(false);
  const retry = loadKakao("fixture-public");
  const replacement = document.head.querySelector<HTMLScriptElement>(selector)!;
  expect(replacement).not.toBe(script);
  installKakaoFixture();
  const sdk = window.kakao!.maps;
  sdk.load = (ready) => ready();
  replacement.dispatchEvent(new Event("load"));
  await expect(retry).resolves.toBe(sdk);
  await expect(loadKakao("fixture-public")).resolves.toBe(sdk);
});

it("SDK 응답 없이 시간 초과되면 스크립트 참조를 제거한다", async () => {
  vi.useFakeTimers();
  vi.resetModules();
  const { loadKakao: load } = await import("@/widgets/parking-explorer/kakao-sdk");
  const result = expect(load("fixture-public")).rejects.toMatchObject({ kind: "unavailable" });
  await vi.advanceTimersByTimeAsync(10_000);
  await result;
  expect(document.head.querySelector('script[src*="dapi.kakao.com"]')).toBeNull();
});

it("ID 변경만 반영하고 같은 시설의 위치·이름·강조 및 리스너를 관리한다", () => {
  installKakaoFixture({ tiles: false });
  const sdk = window.kakao!.maps;
  const host = document.createElement("div");
  const map = new sdk.Map(host, { center: new sdk.LatLng(37.55, 126.97), level: 6 });
  expect(readBounds(map)).toMatchObject({ west: expect.closeTo(126.963), south: expect.closeTo(37.543) });
  const choose = vi.fn();
  const layer = createMarkerLayer(sdk, map, choose);
  expect(layer.update([alpha, beta, extra], null)).toBe(2);
  expect(window.kakaoLedger).toMatchObject({ markers: 2, listeners: 2, redraws: 1 });
  layer.update([{ ...alpha }, extra], null);
  expect(window.kakaoLedger).toMatchObject({ markers: 2, listeners: 2, redraws: 1 });
  layer.update([{ ...alpha, name: "수정 이름", longitude: 127 }], alpha.id);
  expect(window.kakaoLedger).toMatchObject({ markers: 2, listeners: 1, redraws: 2 });
  const marker = host.querySelector<HTMLButtonElement>('[aria-label="지도: 수정 이름"]')!;
  expect(marker.dataset.lng).toBe("127");
  expect(marker.querySelector("img")?.src).toContain("selected.svg");
  marker.click();
  expect(choose).toHaveBeenCalledExactlyOnceWith(alpha.id);
  layer.dispose();
  expect(window.kakaoLedger.listeners).toBe(0);
  expect(host.querySelector('[aria-label="지도: 수정 이름"]')).toBeNull();
});
