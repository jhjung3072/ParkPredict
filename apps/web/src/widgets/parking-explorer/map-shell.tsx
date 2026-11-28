"use client";

import { Layers3, List, MapPin, Maximize, Minimize, Minus, Plus, SlidersHorizontal, Target } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import type { ParkingLot } from "@/entities/parking-lot/model";
import { lotPoint, validBounds, type Bounds, type Spatial } from "@/entities/parking-lot/search";
import { PlaceSearch } from "@/features/destination-search/place-search";
import type { Place } from "@/features/destination-search/places-api";
import { Button } from "@/shared/ui/button";
import { sameBounds, useMapView, type CameraTarget } from "./map-view";

const defaultRadii = [300, 500, 1000, 2000];
export const radiusLabel = (value: number) => value < 1000 ? `${value}m` : `${value / 1000}km`;

export type MapProps = {
  rows: ParkingLot[];
  selected: string | null;
  spatial?: Spatial;
  camera: CameraTarget | null;
  destinationName?: string;
  full: boolean;
  filtersOpen: boolean;
  truncated: boolean;
  pending: boolean;
  failed: boolean;
  onSelect: (id: string) => void;
  onBounds: (bounds: Bounds) => void;
  onDestination: (place: Place) => void;
  onRadius: (radius: number) => void;
  onBase: () => void;
  onList: () => void;
  onFull: () => void;
  onFilters: () => void;
  onRefetch: () => void;
};

export function MapShell(props: MapProps) {
  const { spatial, destinationName, full, filtersOpen, truncated, pending, failed } = props;
  const [bounds, setBounds] = useState<Bounds>();
  const [attempt, setAttempt] = useState(0);
  const { host, status, retry, zoom, showDestination } = useMapView({ rows: props.rows, selected: props.selected, spatial, camera: props.camera, retry: attempt,
    onSelect: props.onSelect, onViewport: (next) => setBounds((value) => value && sameBounds(value, next) ? value : next) });
  const ready = status === "ready";
  const bbox = spatial?.mode === "bbox" ? spatial : undefined;
  const radius = spatial?.mode === "radius" ? spatial.radiusM : undefined;
  const mode = radius ? "목적지 반경" : bbox ? "지도 영역" : "기본 검색";
  const canSearch = ready && bounds && validBounds(bounds);
  const committed = bbox && bounds && sameBounds(bbox, bounds);
  const radii = radius && !defaultRadii.includes(radius) ? [...defaultRadii, radius].sort((a, b) => a - b) : defaultRadii;
  const count = props.rows.filter(lotPoint).length;
  const loading = status === "loading";
  const missing = status === "missing";
  const destinationLabel = destinationName || "공유 목적지";
  const connectionMessage = {
    loading: "지도 타일을 불러오는 중입니다.",
    missing: "주차장 검색과 상세 정보는 목록에서 확인할 수 있습니다.",
    "script-error": "지도 스크립트를 불러오지 못했습니다. 네트워크와 지도 앱의 웹 도메인을 확인해 주세요.",
    "initialize-error": "지도 화면을 초기화할 수 없습니다. 연결을 다시 시도해 주세요.",
    "tile-error": "지도 타일 응답이 지연되고 있습니다. 네트워크와 지도 앱의 설정을 확인해 주세요.",
    ready: "",
  }[status];
  const exitFull = useEffectEvent(() => props.onFull());

  useEffect(() => {
    if (!full) return;
    function exit(event: KeyboardEvent) { if (event.key === "Escape" && !event.defaultPrevented) exitFull(); }
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [full]);

  return <section className="map-shell" id="map-panel" aria-labelledby="map-title">
    <header className="panel-heading map-heading"><div><Layers3 size={17} /><h2 id="map-title">지도 작업 영역</h2></div>
      <span className="map-mode" data-live={ready}><span aria-hidden="true" />{mode}</span>
    </header>
    <div className="map-tools">
      <PlaceSearch onChoose={props.onDestination} />
      <div className="map-tool-row" aria-label="지도 조작">
        <div className="map-zoom">
          <Button size="icon" aria-label="지도 확대" onClick={() => zoom(-1)} disabled={!ready}><Plus size={17} /></Button>
          <Button size="icon" aria-label="지도 축소" onClick={() => zoom(1)} disabled={!ready}><Minus size={17} /></Button>
        </div>
        <Button size="small" variant="solid" disabled={!canSearch || Boolean(committed)} onClick={() => bounds && props.onBounds(bounds)}>
          <Target size={15} />이 지역에서 검색
        </Button>
        {spatial ? <Button size="small" onClick={props.onBase}><List size={15} />기본 검색</Button> : null}
        <Button className="mobile-map-filter" size="icon" aria-label="주차장 검색 및 필터" aria-pressed={filtersOpen}
          onClick={props.onFilters}><SlidersHorizontal size={16} /></Button>
        <Button className="map-full" size="icon" aria-label={full ? "전체 지도 종료" : "전체 지도"} aria-pressed={full} onClick={props.onFull}>
          {full ? <Minimize size={17} /> : <Maximize size={17} />}
        </Button>
      </div>
      {radius ? <div className="radius-strip">
        <Button size="small" onClick={showDestination} disabled={!ready} aria-label={`${destinationLabel} 지도에서 보기`}>
          <MapPin size={15} /><span>{destinationLabel}</span>
        </Button>
        <label><span className="sr-only">검색 반경</span><select value={radius} onChange={(event) => props.onRadius(Number(event.target.value))}>
          {radii.map((value) => <option key={value} value={value}>{radiusLabel(value)}</option>)}
        </select></label><span>직선거리</span>
      </div> : null}
    </div>
    <div className="interactive-map">
      <div ref={host} className="kakao-host" role="region" aria-label="카카오 지도" aria-hidden={!ready} />
      {!ready ? <div className="map-fallback">
        <div className="feedback-icon" aria-hidden="true"><Layers3 size={24} /></div>
        <h3>{loading ? "Kakao 지도 연결 중" : missing ? "Kakao 지도 키 미설정" : "Kakao 지도 연결 실패"}</h3>
        <p role={loading ? "status" : "alert"}>{connectionMessage}</p>
        <div className="map-actions">
          {!loading && !missing ? <Button size="small" onClick={() => {
            setBounds(undefined);
            retry();
            setAttempt((value) => value + 1);
          }}>지도 다시 연결</Button> : null}
          <Button size="small" onClick={props.onList}><List size={14} />목록 보기</Button>
        </div>
      </div> : null}
    </div>
    <footer className="map-footer">
      <div className="map-legend" aria-label="지도 범례"><span><i aria-hidden="true" className="legend-parking">P</i>주차장</span>
        <span><i aria-hidden="true" className="legend-selected">P</i>선택</span>
        <span><i aria-hidden="true" className="legend-destination">◆</i>목적지</span>
        <span><i aria-hidden="true" className="legend-cluster">3</i>조회 시설 묶음</span></div>
      {ready ? <p role="status">{pending ? "주차장 조회 중" : `지도에 표시할 수 있는 시설 ${count}개`}
        {truncated ? " · 최대 300건까지만 조회됩니다. 확대해 다시 검색하세요." : null}
        {!pending && !failed && canSearch && !committed ? " · 현재 영역 검색 가능" : null}
        {!pending && bounds && !validBounds(bounds) ? " · 검색하려면 지도를 확대하세요." : null}
      </p> : null}
      {failed ? <div className="map-query-error" role="alert">주차장 조회에 실패했습니다.
        <Button size="small" onClick={props.onRefetch}>다시 조회</Button></div> : null}
    </footer>
  </section>;
}
