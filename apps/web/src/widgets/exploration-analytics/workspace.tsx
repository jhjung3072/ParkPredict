"use client";

import { PanelBoundary } from "@/shared/ui/recovery";

import { useCallback, useMemo, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowUpRight, Database, Layers3, MapPin, RefreshCw } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { defaultFilter, getDashboard, getSpatial, origins, regions, types, validFilter,
  type Cell, type Facility, type Filter, type Report, type Viewport } from "@/entities/exploration-analytics/api";
import { ThemeSwitch } from "@/features/theme-switch/theme-switch";
import { Button } from "@/shared/ui/button";
import { TimeCharts } from "./charts";

const Map = dynamic(() => import("./map").then(module => module.AnalyticsMap), {
  ssr: false, loading: () => <div className="analytics-map-host skeleton" role="status">지도 불러오는 중</div>,
});
const number = new Intl.NumberFormat("ko-KR");
const stamp = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const emptyCells: Cell[] = [];

function FilterForm({ initial, apply, refresh, fetching }: {
  initial: Filter; apply: (filter: Filter) => void; refresh: () => void; fetching: boolean;
}) {
  const [invalid, setInvalid] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    const next = validFilter({ ...input, type: input.type || undefined, region: input.region || undefined });
    setInvalid(!next);
    if (next) apply(next);
  }
  return <form className="analytics-filters" aria-label="분석 필터" onSubmit={submit}>
    <label>데이터 출처<select aria-label="데이터 출처" name="origin" defaultValue={initial.origin}>
      {Object.entries(origins).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
    </select></label>
    <fieldset><legend>조회 기간 <small>KST</small></legend><div className="analytics-dates">
      <input aria-label="시작일" name="from" type="date" defaultValue={initial.from} required />
      <span aria-hidden="true">–</span>
      <input aria-label="종료일" name="to" type="date" defaultValue={initial.to} required />
    </div></fieldset>
    <label>시·도<select aria-label="시·도" name="region" defaultValue={initial.region ?? ""}>
      <option value="">전국</option>{Object.entries(regions).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
    </select></label>
    <label>이벤트 유형<select aria-label="이벤트 유형" name="type" defaultValue={initial.type ?? ""}>
      <option value="">모든 유형</option>{Object.entries(types).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
    </select></label>
    <div className="analytics-filter-actions">
      <Button type="submit" variant="solid">조건 적용</Button>
      <Button type="button" onClick={refresh} aria-label="분석 새로고침" disabled={fetching}><RefreshCw size={15} />새로고침</Button>
    </div>
    {invalid ? <p className="analytics-error" role="alert">시작일과 종료일을 확인하세요. 최대 90일까지 조회할 수 있습니다.</p> : null}
  </form>;
}

function ScopeNotice({ origin }: { origin: Filter["origin"] }) {
  return <p className="analytics-scope" data-origin={origin}>
    <Database size={14} aria-hidden="true" />
    {origin === "DEMO" ? "합성 데모 데이터 · 시드로 생성한 시설 탐색 행동입니다."
      : origin === "LEGACY" ? "기존 미분류 데이터 · 출처 구분 이전의 이벤트입니다."
        : "브라우저 수집 데이터 · 서비스에서 수집한 탐색 행동입니다."}
  </p>;
}

function Summary({ report, pending }: { report?: Report; pending: boolean }) {
  const summary = report?.summary;
  const values = [
    { label: "탐색 이벤트", value: summary?.total, hint: "선택한 기간과 유형" },
    { label: "시설 선택", value: report?.types.find(item => item.key === "PARKING_SELECTED")?.count ?? (report ? 0 : undefined), hint: "목록·지도에서 직접 선택" },
    { label: "지도 연결 이벤트", value: summary?.locatedEvents, hint: "좌표 있는 시설 선택·비교" },
    { label: "위치 미연결 이벤트", value: summary ? summary.total - summary.locatedEvents : undefined, hint: "위치 필드가 없거나 연결 불가" },
  ];
  return <dl className="analytics-summary" aria-label="핵심 분석 수치">
    {values.map(({ label, value, hint }) => <div key={label}>
      <dt>{label}</dt>
      <dd>
        <span className="analytics-summary-value">
          {pending ? <span className="skeleton" aria-label="집계 중" /> : value === undefined ? "—" : number.format(value)}
          {value !== undefined ? <small>건</small> : null}
        </span>
        <span className="analytics-summary-note">{hint}</span>
      </dd>
    </div>)}
  </dl>;
}

function Rankings({ report, busy, rank, setRank, showRegion, showFacility }: {
  report?: Report; busy: boolean; rank: "facility" | "region"; setRank: (rank: "facility" | "region") => void;
  showRegion: (region: NonNullable<Filter["region"]>) => void; showFacility: (facility: Facility) => void;
}) {
  const rows = rank === "facility" ? report?.facilities : report?.regions;
  const peak = rows?.[0]?.count ?? 1;
  return <>
    <div className="analytics-ranking-switch" role="group" aria-label="순위 기준">
      <button type="button" aria-pressed={rank === "facility"} onClick={() => setRank("facility")}>인기 시설</button>
      <button type="button" aria-pressed={rank === "region"} onClick={() => setRank("region")}>시·도 관심도</button>
    </div>
    <p className="analytics-ranking-legend">선택 + 비교에 포함된 횟수</p>
    {busy ? <div className="analytics-ranking-loading" role="status" aria-label="순위 불러오는 중">{[0, 1, 2, 3].map(n => <span key={n} className="skeleton" />)}</div>
      : rows?.length ? <ol className="analytics-ranking">
        {rows.map((item, i) => {
          const label = "name" in item ? item.name : regions[item.key];
          return <li key={"id" in item ? item.id : item.key}>
            <button type="button" onClick={() => "name" in item ? showFacility(item) : showRegion(item.key)}>
              <span className="analytics-rank-number">{String(i + 1).padStart(2, "0")}</span>
              <span className="analytics-rank-label"><strong>{label}</strong>
                <span className="analytics-rank-line"><span style={{ width: (item.count / peak * 100) + "%" }} /></span></span>
              <span className="analytics-rank-value">{number.format(item.count)}<small>건</small></span><ArrowUpRight size={13} aria-hidden="true" />
            </button>
          </li>;
        })}
      </ol> : <p className="analytics-muted analytics-blank">시설에 연결된 활동이 없습니다.</p>}
  </>;
}

const labels: Record<string, string> = { BASIC: "기본", BOUNDS: "지도 영역", RADIUS: "반경", INITIAL: "첫 조회", REFRESH: "새로고침",
  UP_TO_30_MIN: "30분 이하", UP_TO_1_HOUR: "30분 초과–1시간", UP_TO_2_HOURS: "1–2시간", UP_TO_4_HOURS: "2–4시간", OVER_4_HOURS: "4시간 초과",
  BALANCED: "균형형", DISTANCE: "거리", FEE: "요금", AVAILABILITY: "주차 여유", CUSTOM: "사용자 지정", "2": "2개 시설", "3": "3개 시설" };

function Breakdown({ report }: { report: Report }) {
  const blocks = [
    { key: "search", name: "검색 방식" }, { key: "availability", name: "현황 조회" }, { key: "fee", name: "예정 주차 시간" },
    { key: "preset", name: "확정 프리셋" }, { key: "recommendation", name: "실행 프리셋" }, { key: "comparison", name: "비교 대상 수" },
  ];
  return <section className="analytics-breakdown" aria-labelledby="analytics-patterns">
    <h2 id="analytics-patterns">행동별 패턴</h2>
    <div className="analytics-breakdown-grid">
      {blocks.map(({ key, name }) => {
        const rows = report.patterns.filter(row => row.metric === key);
        return <div key={key}><h3>{name}</h3>
          {rows.length ? <dl>{rows.map(row => <div key={row.key}><dt>{labels[row.key] ?? row.key}</dt><dd>{number.format(row.count)}건</dd></div>)}</dl>
            : <p className="analytics-muted">해당 활동 없음</p>}
        </div>;
      })}
      <div><h3>추천 평가 기준</h3>{report.criteria.length ? <dl>{report.criteria.map(row =>
        <div key={row.key}><dt>{labels[row.key] ?? row.key}</dt><dd>{number.format(row.count)}건</dd></div>)}</dl>
        : <p className="analytics-muted">해당 활동 없음</p>}</div>
      <div><h3>확정 가중치 평균</h3>{report.weights.count ? <dl>{(["distance", "fee", "availability"] as const).map(key =>
        <div key={key}><dt>{labels[key.toUpperCase()]}</dt><dd>{report.weights[key]?.toFixed(1) ?? "—"}</dd></div>)}</dl>
        : <p className="analytics-muted">해당 활동 없음</p>}</div>
    </div>
  </section>;
}

export function AnalyticsWorkspace({ today }: { today: string }) {
  const params = useSearchParams();
  const filter = validFilter({ from: params.get("from"), to: params.get("to"), origin: params.get("origin"),
    region: params.get("region") || undefined, type: params.get("type") || undefined }) ?? defaultFilter(today);
  const filterKey = JSON.stringify(filter);
  const [view, setView] = useState<Viewport>();
  const [selection, setSelection] = useState<{ scope: string; key: string; facility?: Facility }>();
  const [rank, setRank] = useState<"facility" | "region">("facility");
  const dashboard = useQuery({ queryKey: ["analytics", "dashboard", filter], queryFn: ({ signal }) => getDashboard(filter, signal), retry: false });
  const map = useQuery({ queryKey: ["analytics", "map", filter, view],
    queryFn: ({ signal }) => {
      if (!view) throw new Error("Map viewport is unavailable");
      return getSpatial(filter, view, signal);
    }, enabled: Boolean(view), retry: false, gcTime: 60_000 });
  const report = dashboard.data?.report;
  const cells = map.data?.cells ?? emptyCells;
  const active = selection?.scope === filterKey ? selection : undefined;
  const selected = cells.find(item => item.key === active?.key) ?? active?.facility;
  const focus = useMemo(() => {
    const facility = active?.facility;
    return facility && facility.longitude !== null && facility.latitude !== null
      ? { longitude: facility.longitude, latitude: facility.latitude } : undefined;
  }, [active?.facility]);
  const onViewport = useCallback((next: Viewport) => {
    setView(old => old && next.west === old.west && next.east === old.east && next.south === old.south &&
      next.north === old.north && next.zoom === old.zoom ? old : next);
  }, []);
  const onSelect = useCallback((key: string) => setSelection(key ? { scope: filterKey, key } : undefined), [filterKey]);
  const onDrawn = useCallback((count: number) => {
    if (count > 0) performance.mark("analytics-map-drawn");
  }, []);
  function commit(value: Filter) {
    const query = new URLSearchParams();
    Object.entries(value).forEach(([key, term]) => { if (term) query.set(key, term); });
    setSelection(undefined);
    if (query.toString() !== params.toString()) window.history.pushState(null, "", "?" + query.toString());
  }
  function refresh() {
    void dashboard.refetch();
    if (view) void map.refetch();
  }
  const connected = report?.summary.locatedEvents ?? 0;

  return <div className="analytics-shell">
    <a className="skip-link" href="#analytics-main">분석 본문으로 건너뛰기</a>
    <header className="topbar analytics-topbar">
      <Link href="/" className="brand"><span className="brand-mark" aria-hidden="true">P</span><strong>Park<span>Predict</span></strong></Link>
      <nav aria-label="주요 화면"><Link href="/">주차장 탐색</Link><Link href="/analytics" aria-current="page">탐색 분석</Link></nav>
      <ThemeSwitch />
    </header>
    <main className="analytics-main" id="analytics-main">
      <div className="analytics-heading">
        <div><h1>탐색 분석</h1><p>저장된 주차장 탐색 행동을 시간과 시설 위치로 비교합니다.</p></div>
        <div className="analytics-time">
          <span>마지막 조회 <strong>{dashboard.data ? stamp.format(new Date(dashboard.data.queriedAt)) + " KST" : "—"}</strong></span>
          <span>최근 저장 <strong>{report?.summary.latestProcessedAt ? stamp.format(new Date(report.summary.latestProcessedAt)) + " KST" : "—"}</strong></span>
        </div>
      </div>
      <ScopeNotice origin={filter.origin} />
      <FilterForm key={filterKey} initial={filter} apply={commit} refresh={refresh} fetching={dashboard.isFetching || map.isFetching} />
      {dashboard.isError ? <p className="analytics-error" role="alert">요약 데이터를 불러오지 못했습니다. <button type="button" onClick={() => void dashboard.refetch()}>요약 다시 시도</button></p> : null}
      <Summary report={report} pending={dashboard.isPending} />
      <section className="analytics-map-section" aria-labelledby="analytics-map-title">
        <div className="analytics-map-heading"><h2 id="analytics-map-title"><Layers3 size={18} aria-hidden="true" /> 공간 관심도</h2>
          <span>{map.data?.resolution === "FACILITY" ? "시설 단위" : map.data?.gridDegrees ? "격자 · " + map.data.gridDegrees + "°" : "시설 좌표 기반"}</span></div>
        <div className="analytics-spatial">
          <div className="analytics-map-wrap">
            <PanelBoundary text="공간 관심도 지도를 불러오지 못했습니다. 요약과 순위를 확인할 수 있습니다.">
              <Map cells={cells} selected={active?.key ?? ""} focus={focus} onSelect={onSelect} onViewport={onViewport} onDrawn={onDrawn} />
            </PanelBoundary>
            <div className="analytics-map-status">
              {map.isError ? <div className="analytics-error" role="alert">지도 집계 요청에 실패했습니다. <button type="button" onClick={() => void map.refetch()}>지도 다시 시도</button></div>
                : map.isFetching ? <p role="status">지도 범위 집계 중</p>
                  : map.data && !cells.length ? <p role="status">{connected ? "현재 지도 영역에 표시할 활동이 없습니다." : "이 조건에 지도와 연결된 활동이 없습니다."}</p>
                    : null}
            </div>
            <div className="analytics-map-legend" aria-label="지도 범례"><span>시설 연결 건수</span>
              <div><span><i />1건</span><span><i />30건</span><span><i />100건 이상</span></div></div>
          </div>
          <aside aria-label="시설과 시·도 분석">
            <Rankings report={report} busy={dashboard.isPending} rank={rank} setRank={setRank}
              showRegion={region => commit({ ...filter, region })} showFacility={facility => setSelection({ scope: filterKey, key: facility.id, facility })} />
            <div className="analytics-map-detail">
              <label>지도 항목 선택<select aria-label="지도 항목 선택" value={active?.key && cells.some(item => item.key === active.key) ? active.key : ""}
                onChange={event => onSelect(event.target.value)}>
                <option value="">선택하세요</option>{cells.map((cell, i) => <option value={cell.key} key={cell.key}>
                  {cell.name ?? "격자 " + (i + 1)} · {number.format(cell.count)}건</option>)}
              </select></label>
              {selected ? <div aria-live="polite" className="analytics-selected">
                <h3><MapPin size={14} aria-hidden="true" />{selected.name ?? "선택한 격자"}</h3>
                <p>{selected.region ? regions[selected.region] + " · " : ""}선택 {number.format(selected.selections)}건 · 비교 포함 {number.format(selected.comparisons)}건</p>
                {"facilities" in selected ? <p>연결 시설 {number.format(selected.facilities)}개</p> : null}
              </div> : null}
              {map.data?.truncated ? <p className="analytics-muted">상위 400개 표시 중입니다. 지도를 확대해 범위를 좁히세요.</p> : null}
            </div>
          </aside>
        </div>
        <footer><span>시설 선택 및 비교만 위치에 연결됩니다.</span><span>{cells.length ? number.format(cells.length) + "개 표시" : ""}</span></footer>
      </section>
      {report?.summary.total === 0 ? <div className="analytics-empty" role="status"><Activity size={25} aria-hidden="true" />
        <div><h2>선택한 조건에 탐색 활동이 없습니다</h2><p>기간이나 데이터 출처를 변경해 보세요.</p></div></div> : null}
      {report && report.summary.total > 0 ? <>
        <section className="analytics-times" aria-labelledby="analytics-time-title">
          <div className="analytics-section-heading"><h2 id="analytics-time-title">시간별 활동</h2><span>한국 표준시 기준</span></div>
          <TimeCharts report={report} />
        </section>
        <section className="analytics-type-section" aria-label="유형별 탐색 건수">
          <h2>이벤트 유형</h2>
          <dl>{Object.entries(types).map(([key, label]) => <div key={key}><dt>{label}</dt>
            <dd>{number.format(report.types.find(row => row.key === key)?.count ?? 0)}건</dd></div>)}</dl>
        </section>
        <Breakdown report={report} />
      </> : dashboard.isPending ? <div className="analytics-chart-placeholder skeleton" role="status" aria-label="차트 불러오는 중" /> : null}
      <footer className="analytics-footer">탐색 행동의 집계입니다. 시설 현황 및 실제 이용량과 별개의 지표입니다.
        {report ? " · 연결 시설 없음 " + number.format(report.summary.missingFacilityReferences) +
          " · 좌표 없음 " + number.format(report.summary.missingCoordinateReferences) +
          " · 시도 미확인 " + number.format(report.summary.unknownRegionReferences) : ""}</footer>
    </main>
  </div>;
}
