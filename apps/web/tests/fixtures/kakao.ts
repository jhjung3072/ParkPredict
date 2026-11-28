export function installKakaoFixture({ tiles = true } = {}) {
  const ledger = { instances: 0, markers: 0, listeners: 0, relayouts: 0, redraws: 0, pans: 0, idles: 0,
    removedMarkerListeners: 0, addedToCluster: 0, removedFromCluster: 0, markerUpdates: 0,
    latitude: 37.5665, longitude: 126.978, radius: 0 };
  const events = new WeakMap<object, Map<string, Set<() => void>>>();
  function emit(target: object, name: string) {
    if (name === "idle") ledger.idles++;
    for (const callback of events.get(target)?.get(name) ?? []) callback();
  }
  class LatLng {
    constructor(private latitude: number, private longitude: number) {}
    getLat() { return this.latitude; }
    getLng() { return this.longitude; }
  }
  class Bounds {
    constructor(private sw: LatLng, private ne: LatLng) {}
    getSouthWest() { return this.sw; }
    getNorthEast() { return this.ne; }
    contain(point: LatLng) {
      return point.getLat() >= this.sw.getLat() && point.getLat() <= this.ne.getLat()
        && point.getLng() >= this.sw.getLng() && point.getLng() <= this.ne.getLng();
    }
  }
  class FakeMap {
    private center: LatLng;
    private level: number;
    private bounds?: Bounds;
    root: HTMLElement;
    constructor(node: HTMLElement, options: { center: LatLng; level: number }) {
      this.center = options.center;
      this.level = options.level;
      this.root = node;
      ledger.instances++;
      node.style.background = "repeating-linear-gradient(35deg, #e9f0e6 0px, #e9f0e6 38px, #fff 40px, #fff 43px, #d9e4dd 46px, #e9f0e6 49px)";
      const move = document.createElement("button");
      move.textContent = "지도 이동 테스트";
      move.style.cssText = "position:absolute;left:8px;top:8px;z-index:3;background:white;color:#172639;padding:6px;border-radius:4px";
      move.onclick = () => this.setCenter(new LatLng(this.center.getLat(), this.center.getLng() + 0.002));
      node.append(move);
      const label = document.createElement("span");
      label.textContent = "SDK 테스트 화면";
      label.style.cssText = "position:absolute;bottom:8px;left:8px;padding:4px 7px;background:white;color:#172639";
      node.append(label);
      if (tiles) setTimeout(() => emit(this, "tilesloaded"), 30);
    }
    getCenter() { return this.center; }
    setCenter(point: LatLng) {
      this.center = point;
      this.bounds = undefined;
      ledger.latitude = point.getLat();
      ledger.longitude = point.getLng();
      emit(this, "idle");
    }
    panTo(point: LatLng) { ledger.pans++; this.setCenter(point); }
    getBounds() {
      const lat = this.center.getLat();
      const lng = this.center.getLng();
      const span = (this.level + 1) / 1000;
      return this.bounds ?? new Bounds(new LatLng(lat - span, lng - span), new LatLng(lat + span, lng + span));
    }
    setBounds(bounds: Bounds) {
      const sw = bounds.getSouthWest();
      const ne = bounds.getNorthEast();
      this.bounds = bounds;
      const lat = (sw.getLat() + ne.getLat()) / 2;
      const lng = (sw.getLng() + ne.getLng()) / 2;
      this.center = new LatLng(lat, lng);
      ledger.latitude = lat;
      ledger.longitude = lng;
      emit(this, "idle");
    }
    getLevel() { return this.level; }
    redrawClusters?: () => void;
    setLevel(level: number) { this.level = level; this.bounds = undefined; this.redrawClusters?.(); emit(this, "idle"); }
    relayout() { ledger.relayouts++; }
  }
  class Marker {
    private button: HTMLButtonElement;
    private image: HTMLImageElement;
    constructor(options: { title: string; position: LatLng; image: MarkerImage; clickable?: boolean; zIndex?: number }) {
      const index = ledger.markers++;
      this.button = document.createElement("button");
      this.image = document.createElement("img");
      this.image.alt = "";
      this.image.width = 29;
      this.image.height = 29;
      this.button.type = "button";
      this.button.style.cssText = `position:absolute;left:${16 + 10 * (index % 7)}%;top:${18 + 7 * (index % 8)}%;padding:0`;
      this.setTitle(options.title);
      this.button.onclick = () => emit(this, "click");
      this.button.append(this.image);
      this.setImage(options.image);
      this.setZIndex(options.zIndex ?? 1);
      this.setPosition(options.position);
    }
    setMap(map: FakeMap | null) {
      if (map) map.root.append(this.button);
      else this.button.remove();
    }
    setTitle(title: string) { this.button.setAttribute("aria-label", "지도: " + title); }
    setImage(image: MarkerImage) { this.image.src = image.source; }
    setPosition(point: LatLng) {
      ledger.markerUpdates++;
      this.button.dataset.lng = String(point.getLng());
      this.button.dataset.lat = String(point.getLat());
    }
    setZIndex(index: number) { this.button.style.zIndex = String(index); }
  }
  class MarkerImage { constructor(readonly source: string) {} }
  class Clusterer {
    private markers = new Set<Marker>();
    private cluster = document.createElement("button");
    constructor(private options: { map: FakeMap }) {
      options.map.redrawClusters = () => this.redraw();
      this.cluster.type = "button";
      this.cluster.style.cssText = "position:absolute;left:52%;top:41%;width:40px;height:40px;border-radius:50%;background:#174f90;color:white;border:2px solid white";
      this.cluster.onclick = () => options.map.setLevel(6);
    }
    addMarkers(markers: Marker[]) {
      ledger.addedToCluster += markers.length;
      for (const marker of markers) this.markers.add(marker);
    }
    removeMarkers(markers: Marker[]) {
      ledger.removedFromCluster += markers.length;
      for (const marker of markers) { this.markers.delete(marker); marker.setMap(null); }
    }
    redraw() {
      ledger.redraws++;
      this.cluster.remove();
      const cluster = this.markers.size >= 3 && this.options.map.getLevel() >= 7;
      for (const marker of this.markers) marker.setMap(cluster ? null : this.options.map);
      if (cluster) {
        this.cluster.textContent = String(this.markers.size);
        this.cluster.setAttribute("aria-label", `테스트 클러스터 ${this.markers.size}개`);
        this.options.map.root.append(this.cluster);
      }
    }
    clear() { this.removeMarkers([...this.markers]); this.cluster.remove(); }
    setMap() { this.options.map.redrawClusters = undefined; }
  }
  class Circle {
    private center: LatLng;
    private circle = document.createElement("i");
    constructor(options: { center: LatLng; radius: number }) {
      this.center = options.center;
      this.circle.dataset.fixtureCircle = "true";
      this.setRadius(options.radius);
    }
    setMap(map: FakeMap | null) { if (map) map.root.append(this.circle); else this.circle.remove(); }
    setRadius(radius: number) {
      ledger.radius = radius;
      this.circle.style.cssText = `position:absolute;left:50%;top:50%;transform:translate(-50%, -50%);width:${60 + radius / 8}px;
        aspect-ratio:1;border:2px solid #6b36a3;border-radius:50%;background:#8e5bc726;pointer-events:none`;
    }
    setPosition(center: LatLng) { this.center = center; }
    getBounds() {
      const span = ledger.radius / 100_000;
      return new Bounds(new LatLng(this.center.getLat() - span, this.center.getLng() - span),
        new LatLng(this.center.getLat() + span, this.center.getLng() + span));
    }
  }
  const event = {
    addListener(target: object, name: string, callback: () => void) {
      const handlers = events.get(target) ?? new Map<string, Set<() => void>>();
      const callbacks = handlers.get(name) ?? new Set();
      if (!callbacks.has(callback)) ledger.listeners++;
      callbacks.add(callback);
      handlers.set(name, callbacks);
      events.set(target, handlers);
    },
    removeListener(target: object, name: string, callback: () => void) {
      if (events.get(target)?.get(name)?.delete(callback)) {
        ledger.listeners--;
        if (name === "click") ledger.removedMarkerListeners++;
      }
    },
  };
  Object.assign(window, { kakao: { maps: { LatLng, LatLngBounds: Bounds, Map: FakeMap, Marker, MarkerClusterer: Clusterer, Circle,
    event, MarkerImage, Size: class {}, Point: class {} } }, kakaoLedger: ledger });
}

declare global {
  interface Window {
    kakaoLedger: { instances: number; markers: number; listeners: number; relayouts: number; redraws: number;
      pans: number; idles: number; latitude: number; longitude: number; radius: number;
      removedMarkerListeners: number; addedToCluster: number; removedFromCluster: number; markerUpdates: number };
  }
}
