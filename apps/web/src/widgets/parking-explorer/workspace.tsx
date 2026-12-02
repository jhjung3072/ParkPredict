"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { hashKey, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ChevronRight, CircleAlert, Database, List, Map as MapIcon, MapPin, PanelLeftClose, PanelLeftOpen,
  PanelRightClose, PanelRightOpen, SearchX, SlidersHorizontal, SquareParking, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { detailOptions, errorMessage, listOptions, parkingKeys, ParkingRequestError } from "@/entities/parking-lot/api";
import { emptyFees, readFeeTerms, type FeeTerms } from "@/entities/parking-lot/pricing";
import { emptyAvailability } from "@/entities/parking-lot/availability";
import { emptyMapLabels, type RecommendationInput } from "@/entities/parking-lot/recommendation";
import { criteriaSearch, lotPoint, parseCriteria, type Bounds, type Criteria, type Spatial } from "@/entities/parking-lot/search";
import type { Place } from "@/features/destination-search/places-api";
import { SearchForm } from "@/features/parking-search/search-form";
import { useWorkspace } from "@/features/parking-selection/store";
import { useParkingAvailability } from "@/features/parking-availability/use-parking-availability";
import { FeePlanner } from "@/features/parking-pricing/fee-planner";
import { useParkingPricing } from "@/features/parking-pricing/use-parking-pricing";
import { useParkingRecommendation } from "@/features/parking-recommendation/use-parking-recommendation";
import { ThemeSwitch } from "@/features/theme-switch/theme-switch";
import { startInteraction } from "@/shared/api/interaction-events";
import { useWideScreen } from "@/shared/hooks/use-wide-screen";
import { Button } from "@/shared/ui/button";
import { Tip } from "@/shared/ui/tooltip";
import { DetailContent } from "./parking-detail";
import { AvailabilityControl } from "./parking-availability";
import { ListSkeleton, MoreResults, ParkingList, virtualThreshold, type ParkingListHandle } from "./parking-list";
import type { CameraTarget } from "./map-engine";
import { Comparison, RecommendationControls, RecommendationDetails, RecommendationOverview, type RankedItem } from "./recommendation-panel";
import { ResizeHandle } from "./resize-handle";

const MapShell = dynamic(() => import("./map-shell").then((module) => module.MapShell), {
  ssr: false, loading: () => <section className="map-shell map-chunk" aria-label="지도 작업 영역" role="status">지도 도구를 불러오는 중</section>,
});

type Radius = Extract<Spatial, { mode: "radius" }>;
type TemporaryDestination = { id: string; name: string; spatial: Radius };
const analyticsFilters = [["name", "NAME"], ["address", "ADDRESS"], ["ownership", "OWNERSHIP"],
  ["lotType", "LOT_TYPE"], ["feeType", "FEE_TYPE"], ["minSpaces", "MIN_SPACES"],
  ["validLocation", "VALID_LOCATION"], ["accessibleParking", "ACCESSIBLE_PARKING"]] as const;

function radiusBand(meters: number) {
  if (meters <= 500) return "UP_TO_500_M";
  if (meters <= 1000) return "UP_TO_1_KM";
  if (meters <= 3000) return "UP_TO_3_KM";
  return "UP_TO_10_KM";
}

function publicSearch(criteria: Criteria, fees?: FeeTerms) {
  const search = new URLSearchParams(criteriaSearch(criteria));
  if (criteria.spatial?.mode === "radius") search.set("origin", "map");
  if (fees) {
    search.set("feeArrival", fees.arrivalLocal);
    search.set("feeMinutes", String(fees.durationMinutes));
  }
  return search.toString();
}

export function Workspace() {
  const params = useSearchParams();
  const parsed = parseCriteria(params);
  const origin = params.getAll("origin");
  const legacyRadius = parsed.spatial?.mode === "radius" && (origin.length !== 1 || origin[0] !== "map");
  const publicCriteria = legacyRadius ? { ...parsed, spatial: undefined } : parsed;
  const feeTerms = readFeeTerms(params);
  const canonicalUrl = publicSearch(publicCriteria, feeTerms);
  const [destination, setDestination] = useState<TemporaryDestination>();
  const instanceId = useId();
  const selectionSequence = useRef(0);
  const stopTrackingSearch = useRef<() => void>(() => {});
  const cancelSearchTracking = useCallback(() => stopTrackingSearch.current(), []);
  const criteria = destination ? { ...publicCriteria, spatial: destination.spatial, sort: undefined } : publicCriteria;
  const scope = JSON.stringify(parkingKeys.list(criteria, destination?.id));
  const wide = useWideScreen();
  const queryClient = useQueryClient();
  const selected = useWorkspace((state) => state.selected);
  const select = useWorkspace((state) => state.select);
  const leftOpen = useWorkspace((state) => state.leftOpen);
  const rightOpen = useWorkspace((state) => state.rightOpen);
  const toggle = useWorkspace((state) => state.toggle);
  const mobileView = useWorkspace((state) => state.mobileView);
  const setMobileView = useWorkspace((state) => state.setMobileView);
  const full = useWorkspace((state) => state.fullMap);
  const setFull = useWorkspace((state) => state.setFullMap);
  const sheetOpen = useWorkspace((state) => state.sheetOpen);
  const setSheetOpen = useWorkspace((state) => state.setSheetOpen);
  const storedDisplay = useWorkspace((state) => state.mapDisplay);
  const setMapDisplay = useWorkspace((state) => state.setMapDisplay);
  const comparison = useWorkspace(state => state.comparison);
  const toggleComparison = useWorkspace(state => state.toggleComparison);
  const clearComparison = useWorkspace(state => state.clearComparison);
  const display = storedDisplay ?? (feeTerms ? "fee" : "base");
  const grid = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const swipe = useRef<{ pointer: number; y: number } | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const resultList = useRef<ParkingListHandle>(null);
  const [camera, setCamera] = useState<(CameraTarget & { scope: string }) | null>(null);
  const [mapFilters, setMapFilters] = useState(false);
  const [conditionsOpen, setConditionsOpen] = useState(false);
  const conditionsTrigger = useRef<HTMLButtonElement>(null);
  const conditionsId = useId();
  const [sortByFee, setSortByFee] = useState(false);
  const list = useInfiniteQuery(listOptions(criteria, destination?.id));
  const rows = useMemo(() => Array.from(new Map(list.data?.pages.flatMap((page) =>
    page.items.map((item) => [item.id, item] as const))).values()), [list.data]);
  const availability = useParkingAvailability(scope, rows);
  const pricing = useParkingPricing(scope, rows, feeTerms);
  const radius = criteria.spatial?.mode === "radius" ? criteria.spatial : undefined;
  const partialScope = Boolean(list.hasNextPage || rows.length > 300 || list.data?.pages.some(page => page.truncated));
  const recommendationInput: RecommendationInput | undefined = radius && feeTerms && rows.length > 0 ? {
    ids: rows.slice(0, 300).map(row => row.id).sort(), destination: { longitude: radius.longitude, latitude: radius.latitude },
    radiusMeters: radius.radiusM, terms: feeTerms, partialScope,
  } : undefined;
  const recommendation = useParkingRecommendation(recommendationInput, scope);
  const result = recommendation.data;
  const ranked = useMemo(() => new Map<string, RankedItem>(result?.groups.flatMap(group => group.items.map((item, index) =>
    [item.id, { item, group, groupStart: index === 0 }] as const))), [result]);
  const comparisons = useMemo(() => (comparison?.scope === scope ? comparison.ids : []).flatMap(id => {
    const value = ranked.get(id);
    return value ? [value] : [];
  }), [comparison, scope, ranked]);
  const comparisonIds = useMemo(() => comparisons.map(({ item }) => item.id), [comparisons]);
  const mapLabels = useMemo(() => {
    const labels = new Map<string, string>();
    if (display === "recommendation") {
      for (const { item, group } of ranked.values()) {
        if (group.band === "RANKED" && item.rank != null && item.rank <= 3) labels.set(item.id, `추천 ${item.rank}`);
      }
    }
    comparisonIds.forEach((id, i) => labels.set(id, `비교 ${i + 1}`));
    return labels.size ? labels : emptyMapLabels;
  }, [comparisonIds, display, ranked]);
  const displayedRows = useMemo(() => {
    if (display === "recommendation" && ranked.size) {
      const byId = new Map(rows.map(row => [row.id, row]));
      return [...[...ranked.keys()].flatMap(id => {
        const row = byId.get(id);
        return row ? [row] : [];
      }), ...rows.filter(row => !ranked.has(row.id))];
    }
    if (!sortByFee || !pricing.byId.size) return rows;
    return [...rows].sort((a, b) => (pricing.byId.get(a.id)?.amountWon ?? Number.MAX_SAFE_INTEGER)
      - (pricing.byId.get(b.id)?.amountWon ?? Number.MAX_SAFE_INTEGER));
  }, [rows, sortByFee, pricing.byId, display, ranked]);
  const chosen = scope === selected?.scope && rows.some((row) => row.id === selected.id) ? selected.id : null;
  const showSheet = !wide && sheetOpen && chosen !== null;
  const active = wide && rightOpen ? chosen ?? displayedRows[0]?.id ?? null : showSheet ? chosen : null;
  const detail = useQuery(detailOptions(active));
  const stale = list.error instanceof ParkingRequestError && list.error.status === 409;
  const status = list.isPending ? "기본정보 조회 중" : list.isError && !rows.length ? "기본정보 조회 실패" : "기본정보 조회 가능";

  useEffect(() => {
    if (chosen && result && display === "recommendation") resultList.current?.scrollToId(chosen);
  }, [chosen, result, display]);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      const target = event.target;
      if (event.key !== "/" || event.ctrlKey || event.altKey || event.metaKey || event.isComposing
        || (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable], [role='dialog']"))) return;
      event.preventDefault();
      if (wide && !leftOpen) toggle("left");
      setFull(false);
      setMobileView("list");
      requestAnimationFrame(() => document.getElementById("parking-search")?.focus());
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [leftOpen, toggle, setFull, setMobileView, wide]);

  useEffect(() => {
    function restorePublicSearch() {
      cancelSearchTracking();
      setDestination(undefined); setCamera(null); select(null);
    }
    window.addEventListener("popstate", restorePublicSearch);
    return () => {
      cancelSearchTracking();
      window.removeEventListener("popstate", restorePublicSearch);
    };
  }, [cancelSearchTracking, select]);

  useEffect(() => {
    if (legacyRadius) window.history.replaceState(null, "", canonicalUrl ? `?${canonicalUrl}` : window.location.pathname);
  }, [canonicalUrl, legacyRadius]);

  function setSearchUrl(search: string) {
    if (search !== params.toString()) window.history.pushState(null, "", search ? `?${search}` : window.location.pathname);
  }

  function resetSelection(focusSearch: boolean) {
    pricing.cancelIntent();
    select(null);
    setCamera(null);
    scroll.current?.scrollTo({ top: 0 });
    if (focusSearch) requestAnimationFrame(() => document.getElementById("parking-search")?.focus({ preventScroll: true }));
  }

  function confirmSearch(next: Criteria, temporary?: string) {
    cancelSearchTracking();
    const emit = startInteraction("PARKING_SEARCHED");
    const spatial = next.spatial;
    const { queryKey } = listOptions(next, temporary);
    const send = (resultCount: number) => {
      emit({
        mode: spatial?.mode === "radius" ? "RADIUS" : spatial?.mode === "bbox" ? "BOUNDS" : "BASIC",
        ...(spatial?.mode === "radius" ? { radiusBand: radiusBand(spatial.radiusM) } : {}),
        filters: analyticsFilters.flatMap(([key, filter]) => next[key] === undefined ? [] : [filter]),
        resultCount,
      });
    };
    const cached = queryClient.getQueryData(queryKey);
    if (cached) {
      send(cached.pages[0]?.items.length ?? 0);
      return;
    }
    const committedKey = hashKey(queryKey);
    const unsubscribe = queryClient.getQueryCache().subscribe(event => {
      if (event.type !== "updated" || event.query.queryHash !== committedKey) return;
      if (event.action.type === "error") cancelSearchTracking();
      if (event.action.type !== "success") return;
      cancelSearchTracking();
      const data = queryClient.getQueryData(queryKey);
      if (data) send(data.pages[0]?.items.length ?? 0);
    });
    const deadline = window.setTimeout(cancelSearchTracking, 20_000);
    stopTrackingSearch.current = () => {
      unsubscribe();
      window.clearTimeout(deadline);
      stopTrackingSearch.current = () => {};
    };
  }

  function apply(next: Criteria, focusSearch = true) {
    const radius = next.spatial?.mode === "radius" ? next.spatial : undefined;
    if (destination && radius && radius.latitude === destination.spatial.latitude && radius.longitude === destination.spatial.longitude) {
      const search = publicSearch({ ...next, spatial: undefined, sort: undefined }, feeTerms);
      const changedRadius = radius.radiusM !== destination.spatial.radiusM;
      const id = changedRadius ? `${instanceId}:${++selectionSequence.current}` : destination.id;
      confirmSearch(next, id);
      if (search === params.toString() && !changedRadius) return;
      if (changedRadius) setDestination({ ...destination, spatial: radius, id });
      setSearchUrl(search);
    } else {
      const search = publicSearch(next, feeTerms);
      confirmSearch(next);
      if (!destination && search === params.toString()) return;
      setDestination(undefined);
      setSearchUrl(search);
    }
    resetSelection(focusSearch);
  }

  function choose(id: string, source: HTMLButtonElement) {
    trigger.current = source;
    select({ id, scope });
    setSheetOpen(!wide);
    const row = rows.find((lot) => lot.id === id);
    const point = row && lotPoint(row);
    setCamera(point ? { point, scope } : null);
    startInteraction("PARKING_SELECTED")({ parkingLotId: id, source: "LIST" });
  }

  function chooseMarker(id: string) {
    if (!rows.some((row) => row.id === id)) return;
    const activeElement = document.activeElement;
    trigger.current = activeElement instanceof HTMLElement && activeElement.closest("#map-panel") ? activeElement : null;
    setFull(false);
    setCamera(null);
    select({ id, scope });
    setSheetOpen(!wide);
    requestAnimationFrame(() => resultList.current?.scrollToId(id));
    startInteraction("PARKING_SELECTED")({ parkingLotId: id, source: "MAP" });
  }

  function chooseDestination(place: Place) {
    const { longitude, latitude } = place;
    const id = `${instanceId}:${++selectionSequence.current}`;
    const spatial: Radius = { mode: "radius", longitude, latitude, radiusM: radius?.radiusM ?? 500 };
    setDestination({ id, name: place.name, spatial });
    confirmSearch({ ...criteria, spatial, sort: undefined }, id);
    setSearchUrl(publicSearch({ ...criteria, spatial: undefined, sort: undefined }, feeTerms));
    resetSelection(false);
  }

  function chooseBounds(bounds: Bounds) {
    apply({ ...criteria, spatial: { mode: "bbox", ...bounds } }, false);
  }

  function resetPages() {
    select(null);
    void queryClient.resetQueries({ queryKey: parkingKeys.list(criteria, destination?.id), exact: true });
    scroll.current?.scrollTo({ top: 0 });
  }

  const destinationName = destination?.name;
  const detailView = active && detail.isPending ? <div className="detail-feedback" role="status">
    <div className="skeleton skeleton-line" /><div className="skeleton skeleton-caption" /><p>상세 정보를 불러오는 중</p>
  </div> : active && detail.isError ? <Feedback icon={<CircleAlert />} title="상세 조회 실패"
    description={errorMessage(detail.error)} action={<Button onClick={() => void detail.refetch()}>다시 시도</Button>} error />
    : active && detail.data ? <DetailContent lot={detail.data} availability={display === "recommendation"
      ? ranked.get(active)?.item.availability ?? availability.byId.get(active) : availability.byId.get(active)}
      fees={pricing.byId.get(active)} terms={feeTerms} recommendation={ranked.get(active) ? <RecommendationDetails
        value={ranked.get(active)!} checked={comparisonIds.includes(active)} full={comparisonIds.length >= 3}
        onToggle={() => toggleComparison(scope, active)} /> : undefined} /> : <Feedback icon={<SquareParking />}
      title="주차장을 선택하세요" description="검색 목록에서 선택하면 시설과 요금 정보를 확인할 수 있습니다." />;

  return <div className="app-shell">
    <a className="skip-link" href="#workspace-main">탐색 본문으로 건너뛰기</a>
    <header className="topbar">
      <div className="brand"><span className="brand-mark" aria-hidden="true">P</span><strong>Park<span>Predict</span></strong></div>
      <span className="topbar-divider" /><span className="topbar-location"><ChevronRight size={13} />주차장 탐색</span>
      <div className="topbar-actions">
        <Link className="analytics-entry" href="/analytics" aria-label="탐색 분석">
          <Activity size={17} aria-hidden="true" /><span>탐색 분석</span>
        </Link>
        <span className="connection" data-state={list.isPending ? "pending" : list.isError && !rows.length ? "error" : "ready"}>
          <span className="status-dot" />{status}</span>
        <ThemeSwitch />
      </div>
    </header>

    <main className="workspace-main" id="workspace-main" data-mobile-view={mobileView}>
      <div className="overview-bar">
        <div className="overview-title"><div className="overview-icon"><Activity size={19} /></div>
          <div><h1>주차장 탐색</h1><p>전국 주차장 기본정보</p></div>
        </div>
        <div className="overview-metrics" aria-live="polite">
          <div><span>불러온 시설</span><strong>{list.data ? rows.length : "—"}</strong></div>
          <div><span>좌표 확인</span><strong>{list.data ? rows.filter((lot) => lot.locationStatus === "VALID").length : "—"}</strong></div>
        </div>
      </div>
      <nav className="mobile-tabs" aria-label="탐색 보기">
        <Button variant="ghost" aria-pressed={mobileView === "list"} onClick={() => setMobileView("list")}><List size={16} />목록</Button>
        <Button variant="ghost" aria-pressed={mobileView === "map"} onClick={() => setMobileView("map")}><MapIcon size={16} />지도 영역</Button>
        {mobileView === "map" ? <Button ref={conditionsTrigger} variant="ghost" aria-expanded={conditionsOpen}
          aria-controls={conditionsId} onClick={() => setConditionsOpen(open => !open)}>
          <SlidersHorizontal size={16} aria-hidden="true" />주차 조건
        </Button> : null}
      </nav>
      <div className="workspace-conditions" id={conditionsId} data-open={conditionsOpen}
        onKeyDown={event => {
          const button = conditionsTrigger.current;
          if (event.key === "Escape" && conditionsOpen && button?.getClientRects().length) {
            setConditionsOpen(false);
            button.focus();
          }
        }}>
        <div className="service-toolbar">
          <AvailabilityControl state={availability} total={rows.length} onRequest={() => { setMapDisplay("availability"); availability.request(); }} />
          <FeePlanner terms={feeTerms} pending={pricing.loading} failed={pricing.failed} total={rows.length} limit={pricing.count}
            onCommit={(terms) => {
              setMapDisplay("fee");
              pricing.confirm(terms);
              setSearchUrl(publicSearch(publicCriteria, terms));
            }}
            onClear={() => {
              pricing.cancelIntent();
              if (display === "fee") setMapDisplay("base");
              setSortByFee(false);
              setSearchUrl(publicSearch(publicCriteria));
            }}
            onRetry={pricing.retry} />
        </div>
        <div className="recommend-toolbar">
          <RecommendationControls enabled={Boolean(recommendationInput)} hasRadius={Boolean(radius)} hasTerms={Boolean(feeTerms)}
            preference={recommendation.preference} result={result} pending={recommendation.pending}
            notice={recommendation.failed ? "추천 요청에 실패했습니다. 조건을 확인하고 다시 실행하세요."
              : recommendation.requiresRefresh ? "추천에 반영한 현황의 유효 시간이 지났습니다. 다시 실행하세요."
              : recommendation.changedScope ? "검색 범위 또는 주차 예정 조건이 바뀌었습니다. 추천을 다시 실행하세요." : undefined}
            onRun={value => { recommendation.run(value); setMapDisplay("recommendation"); }} />
          <Comparison values={comparisons} terms={feeTerms}
            onOpen={() => startInteraction("COMPARISON_EXECUTED")({ parkingLotIds: comparisonIds, facilityCount: comparisonIds.length })}
            onRemove={id => toggleComparison(scope, id)} onClear={clearComparison} />
        </div>
      </div>

      <div ref={grid} className="workspace-grid" data-left={leftOpen} data-right={rightOpen} data-mobile={mobileView}
        data-full={full} data-map-filters={mapFilters} data-sheet-open={showSheet}>
        <section className="side-panel search-panel" id="left-panel" data-panel="left" aria-labelledby="left-title">
          <header className="panel-heading"><div><List size={17} /><h2 id="left-title">검색 및 목록</h2></div>
            <Tip label={leftOpen ? "검색 패널 접기" : "검색 패널 펼치기"}>
              <Button className="desktop-control" size="icon" variant="ghost" aria-controls="search-content" aria-expanded={leftOpen}
                aria-label={leftOpen ? "검색 패널 접기" : "검색 패널 펼치기"} onClick={() => toggle("left")}>
                {leftOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
              </Button>
            </Tip>
          </header>
          <div className="panel-inner search-inner" id="search-content">
            <SearchForm key={scope} criteria={criteria} onApply={apply} />
            <div className="list-strip"><span>검색 결과</span><span role="status">{list.isPending ? "조회 중" : `${rows.length}개 불러옴`}</span>
              {feeTerms ? <Button size="small" className="fee-sort" aria-pressed={sortByFee} disabled={!pricing.byId.size}
                onClick={() => {
                  if (display === "recommendation") setMapDisplay("fee");
                  setSortByFee(display === "recommendation" || !sortByFee);
                  if (chosen) requestAnimationFrame(() => resultList.current?.scrollToId(chosen));
                  else scroll.current?.scrollTo({ top: 0 });
                }}>불러온 범위 요금순</Button> : null}</div>
            {result && display === "recommendation" ? <RecommendationOverview result={result} /> : null}
            <div ref={scroll} className="results-scroll" data-virtual={rows.length >= virtualThreshold}
              role="region" aria-label="주차장 목록" aria-busy={list.isPending || list.isFetchingNextPage}>
              {list.isPending ? <ListSkeleton /> : rows.length > 0 ? <ParkingList ref={resultList} scroll={scroll}
                rows={displayedRows} selected={chosen ?? active} onSelect={choose} availability={availability.byId}
                fees={pricing.byId} pricingActive={Boolean(feeTerms)} ranked={ranked} showRanks={display === "recommendation"}
                comparisonIds={comparisonIds} onCompare={id => toggleComparison(scope, id)} />
                : list.isError ? <Feedback icon={<CircleAlert />} title="목록 조회 실패" description={errorMessage(list.error)}
                  action={<Button onClick={() => void list.refetch()}>다시 시도</Button>} error />
                : <Feedback icon={<SearchX />} title="조건에 맞는 주차장이 없습니다" description="검색어나 필터를 조정해 보세요."
                  action={<Button onClick={() => apply({})}>검색 초기화</Button>} />}
              {rows.length > 0 && list.isError ? <div className="page-error" role="alert"><p>{errorMessage(list.error)}</p>
                <Button size="small" onClick={stale ? resetPages : () => void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())}>
                  {stale ? "첫 페이지 다시 조회" : "다시 시도"}
                </Button>
              </div> : rows.length > 0 && list.hasNextPage ? <MoreResults pending={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()} /> : null}
            </div>
          </div>
        </section>
        {leftOpen ? <ResizeHandle side="left" grid={grid} /> : <span className="panel-gap" aria-hidden="true" />}
        <MapShell rows={rows} selected={chosen} spatial={criteria.spatial} camera={camera?.scope === scope ? camera : null}
          availability={display === "availability" ? availability.byId : emptyAvailability}
          fees={display === "fee" ? pricing.byId : emptyFees} display={display} onDisplay={setMapDisplay} terms={feeTerms} labels={mapLabels}
          destinationName={destinationName} full={full} filtersOpen={mapFilters} truncated={list.data?.pages.some((page) => page.truncated) ?? false}
          pending={list.isPending} failed={list.isError && rows.length === 0} onSelect={chooseMarker} onBounds={chooseBounds}
          onDestination={chooseDestination} onRadius={(radiusM) => radius && apply({ ...criteria, spatial: { ...radius, radiusM } }, false)}
          onBase={() => apply({ ...criteria, spatial: undefined }, false)}
          onList={() => { setFull(false); setMobileView("list"); if (wide && !leftOpen) toggle("left");
            requestAnimationFrame(() => document.getElementById("parking-search")?.focus()); }}
          onFull={() => setFull(!full)} onFilters={() => setMapFilters((open) => !open)} onRefetch={() => void list.refetch()} />
        {rightOpen ? <ResizeHandle side="right" grid={grid} /> : <span className="panel-gap" aria-hidden="true" />}
        <aside className="side-panel detail-panel" id="right-panel" data-panel="right" aria-labelledby="right-title">
          <header className="panel-heading"><div><MapPin size={17} /><h2 id="right-title">주차장 상세</h2></div>
            <Tip label={rightOpen ? "상세 패널 접기" : "상세 패널 펼치기"}>
              <Button className="desktop-control" size="icon" variant="ghost" aria-controls="detail-content" aria-expanded={rightOpen}
                aria-label={rightOpen ? "상세 패널 접기" : "상세 패널 펼치기"} onClick={() => toggle("right")}>
                {rightOpen ? <PanelRightClose /> : <PanelRightOpen />}
              </Button>
            </Tip>
          </header>
          <div className="panel-inner detail-scroll" id="detail-content" role="region" aria-label="시설 상세 내용" tabIndex={0}>
            {wide && detailView}
          </div>
        </aside>
      </div>
    </main>

    <footer className="workspace-footer"><span><Database size={13} />공공데이터포털 · 전국주차장정보표준데이터</span><span>시설 기본정보</span></footer>

    <Dialog.Root open={showSheet} onOpenChange={(open) => { if (!open) setSheetOpen(false); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="sheet-overlay" />
        <Dialog.Content className="detail-sheet" onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (trigger.current?.isConnected && trigger.current.getClientRects().length) trigger.current.focus();
          else if (mobileView === "map") document.querySelector<HTMLElement>("#map-panel [role=combobox]")?.focus();
          else document.getElementById("parking-search")?.focus();
        }}>
          <header className="panel-heading sheet-heading" onPointerDown={(event) => {
            if (!window.matchMedia("(max-width: 640px)").matches || event.button !== 0
              || (event.target instanceof Element && event.target.closest("button"))) return;
            swipe.current = { pointer: event.pointerId, y: event.clientY };
            event.currentTarget.setPointerCapture(event.pointerId);
          }} onPointerUp={(event) => {
            const start = swipe.current;
            swipe.current = null;
            if (start?.pointer === event.pointerId && event.clientY - start.y > 65) setSheetOpen(false);
          }} onPointerCancel={() => { swipe.current = null; }}>
            <div><MapPin size={17} /><Dialog.Title>주차장 상세</Dialog.Title></div>
            <Dialog.Close asChild><Button size="icon" variant="ghost" aria-label="상세 닫기"><X /></Button></Dialog.Close>
          </header>
          <Dialog.Description className="sr-only">선택한 시설의 주소, 주차면 수, 요금과 운영 정보</Dialog.Description>
          <div className="detail-scroll" role="region" aria-label="시설 상세 내용" tabIndex={0}>{detailView}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </div>;
}

function Feedback({ icon, title, description, action, error }: {
  icon: ReactNode; title: string; description: string; action?: ReactNode; error?: boolean;
}) {
  return <div className="feedback" role={error ? "alert" : undefined}>
    <div className="feedback-icon" aria-hidden="true">{icon}</div><p className="feedback-title">{title}</p><p>{description}</p>{action}
  </div>;
}
