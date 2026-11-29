import type { ParkingLot } from "@/entities/parking-lot/model";
import { lotPoint, type Point } from "@/entities/parking-lot/search";
import { availabilityLabels, availabilityTone, emptyAvailability, toneDetails,
  type AvailabilityIndex, type AvailabilityTone } from "@/entities/parking-lot/availability";
import { latLng, type KakaoMaps, type KakaoMap, type Marker } from "./kakao-sdk";

export const clusterLevel = 7;

export function markerImage(sdk: KakaoMaps, tone: "parking" | "selected" | "destination") {
  const size = tone === "selected" ? 36 : 30;
  return new sdk.MarkerImage(`/markers/${tone}.svg`, new sdk.Size(size, size), { offset: new sdk.Point(size / 2, size - 2) });
}

type Entry = { marker: Marker; point: Point; title: string; click: () => void; selected: boolean; tone?: AvailabilityTone };

export function createMarkerLayer(sdk: KakaoMaps, map: KakaoMap, onSelect: (id: string) => void) {
  const entries = new Map<string, Entry>();
  const parking = markerImage(sdk, "parking");
  const highlight = markerImage(sdk, "selected");
  const images = new Map<string, ReturnType<typeof markerImage>>();
  const clusterer = new sdk.MarkerClusterer({
    map, gridSize: 60, minLevel: clusterLevel, minClusterSize: 3, averageCenter: true,
    styles: [{ width: "38px", height: "38px", lineHeight: "34px", textAlign: "center", fontWeight: "700",
      border: "2px solid #fff", borderRadius: "50%", boxShadow: "0 2px 7px #1e3a5f66", color: "#fff", background: "#174f90" }],
  });

  function dispose(entry: Entry) {
    sdk.event.removeListener(entry.marker, "click", entry.click);
    entry.marker.setMap(null);
  }

  function image(selected: boolean, tone?: AvailabilityTone) {
    if (!tone) return selected ? highlight : parking;
    const key = `${tone}/${selected}`;
    const existing = images.get(key);
    if (existing) return existing;
    const marker = toneDetails[tone];
    const size = selected ? 34 : 27;
    const stroke = selected ? "#ffd37e" : "#f3f7ff";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="${marker.fill}" stroke="${stroke}" stroke-width="${selected ? 3 : 1.5}"/><text x="16" y="16" dy=".34em" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="17" fill="white">${marker.symbol}</text></svg>`;
    const created = new sdk.MarkerImage(`data:image/svg+xml,${encodeURIComponent(svg)}`, new sdk.Size(size, size),
      { offset: new sdk.Point(size / 2, size - 2) });
    images.set(key, created);
    return created;
  }

  return {
    update(rows: ParkingLot[], selected: string | null, availability: AvailabilityIndex = emptyAvailability) {
      const seen = new Set<string>();
      const add: Marker[] = [];
      const remove: Marker[] = [];
      const standalone: Marker[] = [];
      let moved = false;
      for (const row of rows) {
        const point = lotPoint(row);
        if (!point || seen.has(row.id)) continue;
        seen.add(row.id);
        const isSelected = row.id === selected;
        const status = availability.get(row.id);
        const tone = availabilityTone(status);
        const title = status ? `${row.name} · ${availabilityLabels[status.status]}` : row.name;
        const old = entries.get(row.id);
        if (!old) {
          const marker = new sdk.Marker({ title, position: latLng(sdk, point), clickable: true,
            image: image(isSelected, tone), zIndex: isSelected ? 10 : 1 });
          const click = () => onSelect(row.id);
          sdk.event.addListener(marker, "click", click);
          entries.set(row.id, { marker, click, point, title, selected: isSelected, tone });
          (isSelected ? standalone : add).push(marker);
          continue;
        }
        if (old.title !== title) old.marker.setTitle(title);
        if (old.selected !== isSelected || old.tone !== tone) old.marker.setImage(image(isSelected, tone));
        if (old.point.latitude !== point.latitude || old.point.longitude !== point.longitude) {
          old.marker.setPosition(latLng(sdk, point));
          moved ||= !isSelected;
        }
        if (old.selected !== isSelected) {
          old.marker.setZIndex(isSelected ? 10 : 1);
          if (isSelected) {
            remove.push(old.marker);
            standalone.push(old.marker);
          } else {
            old.marker.setMap(null);
            add.push(old.marker);
          }
        }
        old.title = title;
        old.point = point;
        old.selected = isSelected;
        old.tone = tone;
      }
      for (const [id, entry] of entries) {
        if (seen.has(id)) continue;
        if (!entry.selected) remove.push(entry.marker);
        dispose(entry);
        entries.delete(id);
      }
      if (remove.length) clusterer.removeMarkers(remove, true);
      if (add.length) clusterer.addMarkers(add, true);
      if (moved || add.length || remove.length) clusterer.redraw();
      for (const marker of standalone) marker.setMap(map);
      return seen.size;
    },
    dispose() {
      clusterer.clear();
      clusterer.setMap?.(null);
      for (const entry of entries.values()) dispose(entry);
      entries.clear();
    },
  };
}
