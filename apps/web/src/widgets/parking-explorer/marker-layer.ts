import type { ParkingLot } from "@/entities/parking-lot/model";
import { lotPoint, type Point } from "@/entities/parking-lot/search";
import { latLng, type KakaoMaps, type KakaoMap, type Marker } from "./kakao-sdk";

export const clusterLevel = 7;

export function markerImage(sdk: KakaoMaps, tone: "parking" | "selected" | "destination") {
  const size = tone === "selected" ? 36 : 30;
  return new sdk.MarkerImage(`/markers/${tone}.svg`, new sdk.Size(size, size), { offset: new sdk.Point(size / 2, size - 2) });
}

type Entry = { marker: Marker; point: Point; name: string; click: () => void; selected: boolean };

export function createMarkerLayer(sdk: KakaoMaps, map: KakaoMap, onSelect: (id: string) => void) {
  const entries = new Map<string, Entry>();
  const parking = markerImage(sdk, "parking");
  const highlight = markerImage(sdk, "selected");
  const clusterer = new sdk.MarkerClusterer({
    map, gridSize: 60, minLevel: clusterLevel, minClusterSize: 3, averageCenter: true,
    styles: [{ width: "38px", height: "38px", lineHeight: "34px", textAlign: "center", fontWeight: "700",
      border: "2px solid #fff", borderRadius: "50%", boxShadow: "0 2px 7px #1e3a5f66", color: "#fff", background: "#174f90" }],
  });

  function dispose(entry: Entry) {
    sdk.event.removeListener(entry.marker, "click", entry.click);
    entry.marker.setMap(null);
  }

  return {
    update(rows: ParkingLot[], selected: string | null) {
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
        const old = entries.get(row.id);
        if (!old) {
          const marker = new sdk.Marker({ title: row.name, position: latLng(sdk, point), clickable: true,
            image: isSelected ? highlight : parking, zIndex: isSelected ? 10 : 1 });
          const click = () => onSelect(row.id);
          sdk.event.addListener(marker, "click", click);
          entries.set(row.id, { marker, click, point, name: row.name, selected: isSelected });
          (isSelected ? standalone : add).push(marker);
          continue;
        }
        if (old.name !== row.name) old.marker.setTitle(row.name);
        if (old.point.latitude !== point.latitude || old.point.longitude !== point.longitude) {
          old.marker.setPosition(latLng(sdk, point));
          moved ||= !isSelected;
        }
        if (old.selected !== isSelected) {
          old.marker.setImage(isSelected ? highlight : parking);
          old.marker.setZIndex(isSelected ? 10 : 1);
          if (isSelected) {
            remove.push(old.marker);
            standalone.push(old.marker);
          } else {
            old.marker.setMap(null);
            add.push(old.marker);
          }
        }
        old.name = row.name;
        old.point = point;
        old.selected = isSelected;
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
