import type { Bounds, Point } from "@/entities/parking-lot/search";

type LatLng = { getLat(): number; getLng(): number };
type LatLngBounds = { getSouthWest(): LatLng; getNorthEast(): LatLng; contain(point: LatLng): boolean };
type MarkerImage = object;
type CameraOptions = { animate?: boolean; anchor?: LatLng };
export type KakaoMap = {
  getCenter(): LatLng;
  setCenter(position: LatLng): void;
  panTo(position: LatLng): void;
  getBounds(): LatLngBounds;
  setBounds(bounds: LatLngBounds, padding?: number): void;
  getLevel(): number;
  setLevel(level: number, options?: CameraOptions): void;
  relayout(): void;
};
export type Marker = {
  setMap(map: KakaoMap | null): void;
  setImage(image: MarkerImage): void;
  setPosition(point: LatLng): void;
  setTitle(title: string): void;
  setZIndex(index: number): void;
};
export type Circle = {
  setMap(map: KakaoMap | null): void;
  getBounds(): LatLngBounds;
  setPosition(point: LatLng): void;
  setRadius(radius: number): void;
};
export type Clusterer = {
  addMarkers(markers: Marker[], noDraw: boolean): void;
  removeMarkers(markers: Marker[], noDraw: boolean): void;
  redraw(): void;
  clear(): void;
  setMap?(map: KakaoMap | null): void;
};
export type KakaoMaps = {
  load(callback: () => void): void;
  LatLng: new (latitude: number, longitude: number) => LatLng;
  LatLngBounds: new (sw: LatLng, ne: LatLng) => LatLngBounds;
  Map: new (host: HTMLElement, options: { center: LatLng; level: number }) => KakaoMap;
  Point: new (x: number, y: number) => object;
  Size: new (width: number, height: number) => object;
  MarkerImage: new (src: string, size: object, options: { offset: object }) => MarkerImage;
  Marker: new (options: { position: LatLng; title: string; image: MarkerImage; clickable?: boolean; zIndex?: number }) => Marker;
  MarkerClusterer: new (options: {
    map: KakaoMap; gridSize: number; minLevel: number; minClusterSize: number; averageCenter: boolean;
    styles: Record<string, string>[];
  }) => Clusterer;
  Circle: new (options: {
    center: LatLng; radius: number; strokeWeight: number; strokeColor: string; strokeOpacity: number;
    fillColor: string; fillOpacity: number;
  }) => Circle;
  event: {
    addListener(target: KakaoMap | Marker, name: "idle" | "tilesloaded" | "click", listener: () => void): void;
    removeListener(target: KakaoMap | Marker, name: "idle" | "tilesloaded" | "click", listener: () => void): void;
  };
};

declare global {
  interface Window { kakao?: { maps: KakaoMaps }; }
}

export class MapLoadError extends Error {
  constructor(readonly kind: "missing" | "unavailable") { super(kind); }
}

let inFlight: Promise<KakaoMaps> | undefined;

function ready() {
  const maps = window.kakao?.maps;
  return typeof maps?.Map === "function" && typeof maps.MarkerClusterer === "function" ? maps : undefined;
}

export function loadKakao(key: string | undefined): Promise<KakaoMaps> {
  const loaded = ready();
  if (loaded) return Promise.resolve(loaded);
  if (!key?.trim()) return Promise.reject(new MapLoadError("missing"));
  if (inFlight) return inFlight;
  inFlight = new Promise<KakaoMaps>((resolve, reject) => {
    const script = document.createElement("script");
    const url = new URL("https://dapi.kakao.com/v2/maps/sdk.js");
    url.search = new URLSearchParams({ appkey: key, autoload: "false", libraries: "clusterer" }).toString();
    script.src = url.toString();
    script.async = true;
    const timer = window.setTimeout(fail, 10_000);
    function fail() {
      window.clearTimeout(timer);
      script.onload = script.onerror = null;
      script.remove();
      reject(new MapLoadError("unavailable"));
    }
    script.onerror = fail;
    script.onload = () => {
      const maps = window.kakao?.maps;
      if (typeof maps?.load !== "function") return fail();
      try {
        maps.load(() => {
          if (!script.isConnected) return;
          const sdk = ready();
          if (!sdk) return fail();
          window.clearTimeout(timer);
          script.onload = script.onerror = null;
          resolve(sdk);
        });
      } catch {
        fail();
      }
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    inFlight = undefined;
    throw error;
  });
  return inFlight;
}

export function latLng(sdk: KakaoMaps, { latitude, longitude }: Point) {
  return new sdk.LatLng(latitude, longitude);
}

export function readBounds(map: KakaoMap): Bounds {
  const bounds = map.getBounds();
  const sw = bounds.getSouthWest();
  const ne = bounds.getNorthEast();
  return { west: sw.getLng(), south: sw.getLat(), east: ne.getLng(), north: ne.getLat() };
}
