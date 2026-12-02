"use client";

import { PanelBoundary } from "@/shared/ui/recovery";
import { breadcrumb } from "@/shared/telemetry/browser";

import { Compass, Layers3, List, MapPin, Maximize, Minimize, Minus, Plus, Settings2, SlidersHorizontal, Target } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import type { ParkingLot } from "@/entities/parking-lot/model";
import { lotPoint, validBounds, type Bounds, type Spatial } from "@/entities/parking-lot/search";
import { toneDetails, type AvailabilityIndex } from "@/entities/parking-lot/availability";
import type { MapLabels } from "@/entities/parking-lot/recommendation";
import type { FeeIndex, FeeTerms, MapDisplay } from "@/entities/parking-lot/pricing";
import { PlaceSearch } from "@/features/destination-search/place-search";
import type { Place } from "@/features/destination-search/places-api";
import { useWorkspace } from "@/features/parking-selection/store";
import { useTheme } from "@/features/theme-switch/theme";
import { mapPreferenceCookie, readMapPreference, type MapPreference } from "@/shared/lib/map-preference";
import { Button } from "@/shared/ui/button";
import { sameBounds, spatialSignature, type CameraTarget, type MapControls, type MapStatus, type Viewport } from "./map-engine";

const VectorEngine = dynamic(() => import("./vector-engine").then((module) => module.VectorEngine), { ssr: false });
const KakaoEngine = dynamic(() => import("./map-view").then((module) => module.KakaoEngine), { ssr: false });
const defaultRadii = [300, 500, 1000, 2000];
const providers = { dark: "ParkPredict Dark", light: "ParkPredict Light", kakao: "Kakao Standard" } as const;
export const radiusLabel = (value: number) => value < 1000 ? `${value}m` : `${value / 1000}km`;

export type MapProps = {
  rows: ParkingLot[];
  availability: AvailabilityIndex;
  labels: MapLabels;
  fees: FeeIndex;
  terms?: FeeTerms;
  display: MapDisplay;
  onDisplay: (display: MapDisplay) => void;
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
  const [status, setStatus] = useState<MapStatus>("loading");
  const [tilted, setTilted] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsTrigger = useRef<HTMLButtonElement>(null);
  const displayToolsId = useId();
  const radiusToolsId = useId();
  const [handoff, setHandoff] = useState<{ view?: Viewport; spatial: string; camera: CameraTarget | null }>();
  const controls = useRef<MapControls | null>(null);
  const viewport = useRef<Viewport>(null);
  const preference = useWorkspace((state) => state.mapPreference);
  const setPreference = useWorkspace((state) => state.setMapPreference);
  const { theme } = useTheme();
  const activeStyle = preference === "auto" ? theme : preference;
  const kakao = activeStyle === "kakao";
  const ready = status === "ready" || status === "partial";
  const bbox = spatial?.mode === "bbox" ? spatial : undefined;
  const radius = spatial?.mode === "radius" ? spatial.radiusM : undefined;
  const mode = radius ? "목적지 반경" : bbox ? "지도 영역" : "기본 검색";
  const canSearch = ready && bounds && validBounds(bounds);
  const committed = bbox && bounds && sameBounds(bbox, bounds);
  const radii = radius && !defaultRadii.includes(radius) ? [...defaultRadii, radius].sort((a, b) => a - b) : defaultRadii;
  const count = props.rows.filter(lotPoint).length;
  const loading = status === "loading";
  const missing = status === "missing";
  const destinationLabel = destinationName || "지도 목적지";
  const connectionMessage = {
    loading: "지도 타일을 불러오는 중입니다.",
    missing: "주차장 검색과 상세 정보는 목록에서 확인할 수 있습니다.",
    "script-error": "지도 스크립트를 불러오지 못했습니다. 네트워크와 지도 앱의 웹 도메인을 확인해 주세요.",
    "initialize-error": "지도 화면을 초기화할 수 없습니다. 연결을 다시 시도해 주세요.",
    "tile-error": "지도 타일 응답이 지연되고 있습니다. 네트워크와 지도 앱의 설정을 확인해 주세요.",
    "style-error": "지도 스타일을 불러오지 못했습니다.",
    "webgl-error": "이 브라우저에서 벡터 지도에 필요한 WebGL을 사용할 수 없습니다.",
    "context-error": "그래픽 연결이 끊겼습니다. 연결을 다시 시도해 주세요.",
    partial: "일부 지도 타일 또는 글꼴을 불러오지 못했습니다.",
    ready: "",
  }[status];
  const exitFull = useEffectEvent(() => props.onFull());
  const common = {
    controls, initialView: handoff?.view, initialSpatial: handoff?.spatial ?? "", rows: props.rows,
    availability: props.availability,
    labels: props.labels,
    fees: props.fees, display: props.display,
    selected: props.selected, spatial, camera: handoff?.camera === props.camera ? null : props.camera,
    onStatus: setStatus, onSelect: props.onSelect,
    onViewport(value: Viewport) {
      viewport.current = value;
      setBounds((current) => current && sameBounds(current, value.bounds) ? current : value.bounds);
    },
  };

  function remount() {
    setHandoff({ view: viewport.current ?? undefined, spatial: spatialSignature(spatial), camera: viewport.current ? props.camera : null });
    setBounds(undefined);
    setStatus("loading");
    setAttempt((value) => value + 1);
  }

  function chooseStyle(next: MapPreference) {
    if (next === preference) return;
    breadcrumb("map-style");
    if ((next === "kakao") !== kakao) { setTilted(false); remount(); }
    setPreference(next);
    document.cookie = `${mapPreferenceCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  }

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
    <div className="map-tools" data-settings-open={settingsOpen}
      onKeyDown={event => {
        const button = settingsTrigger.current;
        if (event.key === "Escape" && !event.defaultPrevented && settingsOpen
          && event.target instanceof Element && !event.target.closest(".place-search")
          && button?.getClientRects().length) {
          setSettingsOpen(false);
          button.focus();
        }
      }}>
      <PlaceSearch onChoose={props.onDestination} />
      <div className="map-tool-row" aria-label="지도 조작">
        <div className="map-zoom">
          <Button size="icon" aria-label="지도 확대" onClick={() => controls.current?.zoom(-1)} disabled={!ready}><Plus size={17} /></Button>
          <Button size="icon" aria-label="지도 축소" onClick={() => controls.current?.zoom(1)} disabled={!ready}><Minus size={17} /></Button>
        </div>
        <Button className="map-area" size="small" variant="solid" disabled={!canSearch || Boolean(committed)}
          title={tilted ? "기울어진 화면을 감싸는 사각형 범위를 검색합니다." : undefined} onClick={() => bounds && props.onBounds(bounds)}>
          <Target size={15} />이 지역에서 검색
        </Button>
        {spatial ? <Button className="map-base" size="small" aria-label="기본 검색" onClick={props.onBase}>
          <List size={15} /><span>기본 검색</span></Button> : null}
        <Button className="mobile-map-filter" size="icon" aria-label="주차장 검색 및 필터" aria-pressed={filtersOpen}
          onClick={props.onFilters}><SlidersHorizontal size={16} /></Button>
        <Button ref={settingsTrigger} className="mobile-map-settings" size="icon" aria-label="지도 설정"
          aria-expanded={settingsOpen} aria-controls={radius ? `${displayToolsId} ${radiusToolsId}` : displayToolsId}
          onClick={() => setSettingsOpen(open => !open)}><Settings2 size={16} aria-hidden="true" /></Button>
        <div className="map-display-tools" id={displayToolsId}>
          <label className="map-style-select"><Layers3 size={15} aria-hidden="true" /><span className="sr-only">지도 스타일</span>
            <select value={preference} onChange={(event) => chooseStyle(readMapPreference(event.target.value))}>
              <option value="auto">자동 · {providers[theme]}</option>
              <option value="dark">{providers.dark}</option>
              <option value="light">{providers.light}</option>
              <option value="kakao">{providers.kakao}</option>
            </select>
          </label>
          {!kakao ? <Button size="small" aria-label="3D 지도" aria-pressed={tilted} disabled={!ready}
            onClick={() => setTilted((value) => !value)}>3D</Button> : null}
          {!kakao && tilted ? <Button size="icon" aria-label="북쪽으로 정렬" disabled={!ready}
            onClick={() => controls.current?.north?.()}><Compass size={17} /></Button> : null}
          <label className="map-style-select map-display-select"><span className="sr-only">지도 표시 모드</span>
            <select value={props.display} onChange={(event) => {
              const mode = event.target.value;
              if (mode === "base" || mode === "availability" || mode === "fee" || mode === "recommendation") props.onDisplay(mode);
            }}><option value="base">기본정보</option><option value="availability">주차 현황</option><option value="fee">예상 요금</option>
              <option value="recommendation">추천 순위</option></select>
          </label>
          <Button className="map-full" size="icon" aria-label={full ? "전체 지도 종료" : "전체 지도"} aria-pressed={full} onClick={props.onFull}>
            {full ? <Minimize size={17} /> : <Maximize size={17} />}
          </Button>
        </div>
      </div>
      {radius ? <div className="radius-strip" id={radiusToolsId}>
        <Button size="small" onClick={() => controls.current?.showDestination()} disabled={!ready} aria-label={`${destinationLabel} 지도에서 보기`}>
          <MapPin size={15} /><span>{destinationLabel}</span>
        </Button>
        <label><span className="sr-only">검색 반경</span><select value={radius} onChange={(event) => props.onRadius(Number(event.target.value))}>
          {radii.map((value) => <option key={value} value={value}>{radiusLabel(value)}</option>)}
        </select></label><span>직선거리</span>
      </div> : null}
      {props.display === "fee" && !props.terms ? <p className="map-fee-help">주차 예정 조건을 확정하세요.</p> : null}
    </div>
    <div className="interactive-map" data-map-ready={ready} data-vector-style={kakao ? undefined : activeStyle}>
      <PanelBoundary key={attempt} text="지도를 불러오지 못했습니다. 목록에서 주차장을 확인할 수 있습니다.">
        {kakao ? <KakaoEngine {...common} /> : <VectorEngine {...common} style={activeStyle} tilted={tilted} />}
      </PanelBoundary>
      {!kakao && ready ? <div className="vector-attribution" role="group" aria-label="지도 데이터 출처">
        <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a>
        <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
        <a href="/map-styles/NOTICE.txt" target="_blank" rel="noreferrer">스타일 출처</a>
      </div> : null}
      {!ready ? <div className="map-fallback">
        <div className="feedback-icon" aria-hidden="true"><Layers3 size={24} /></div>
        <h3>{loading ? "지도 연결 중" : missing ? "Kakao 지도 키 미설정" : kakao ? "Kakao 지도 연결 실패" : "벡터 지도 연결 실패"}</h3>
        <p role={loading ? "status" : "alert"}>{connectionMessage}</p>
        <div className="map-actions">
          {!loading && !missing ? <Button size="small" onClick={remount}>지도 다시 연결</Button> : null}
          {!loading ? <Button size="small" onClick={() => chooseStyle(kakao ? "auto" : "kakao")}>
            {kakao ? "ParkPredict 지도" : "카카오 일반지도"}</Button> : null}
          <Button size="small" onClick={props.onList}><List size={14} />목록 보기</Button>
        </div>
      </div> : null}
    </div>
    <footer className="map-footer">
      <div className="map-legend" role="group" aria-label="지도 범례"><span><i aria-hidden="true" className="legend-parking">P</i>주차장</span>
        <span><i aria-hidden="true" className="legend-selected">P</i>선택</span>
        <span><i aria-hidden="true" className="legend-destination">◆</i>목적지</span>
        <span><i aria-hidden="true" className="legend-cluster">3</i>조회 시설 묶음</span>
        {props.availability.size > 0 ? Object.entries(toneDetails).map(([tone, value]) => <span key={tone}>
          <i aria-hidden="true" className="availability-map-key" style={{ background: value.fill }}>{value.symbol}</i>{value.label}
        </span>) : null}</div>
      {props.display === "fee" && props.terms ? <p>확대하면 개별 예상 요금이 표시됩니다. 시설 묶음 숫자는 시설 수입니다.</p> : null}
      {props.labels.size ? <p className="recommend-map-key">추천 상위 시설과 비교 시설은 청록색 라벨로 표시합니다.</p> : null}
      {ready ? <p role="status">{pending ? "주차장 조회 중" : `지도에 표시할 수 있는 시설 ${count}개`}
        {truncated ? " · 최대 300건까지만 조회됩니다. 확대해 다시 검색하세요." : null}
        {!pending && !failed && canSearch && !committed ? " · 현재 영역 검색 가능" : null}
        {!pending && bounds && !validBounds(bounds) ? " · 검색하려면 지도를 확대하세요." : null}
      </p> : null}
      {status === "partial" ? <p role="status">{connectionMessage}</p> : null}
      {!kakao && tilted && ready ? <p>높이 자료가 있는 건물은 확대하면 입체로 표시됩니다.</p> : null}
      {failed ? <div className="map-query-error" role="alert">주차장 조회에 실패했습니다.
        <Button size="small" onClick={props.onRefetch}>다시 조회</Button></div> : null}
    </footer>
  </section>;
}
