"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ChevronRight, CircleAlert, Database, List, Map as MapIcon, MapPin, PanelLeftClose, PanelLeftOpen,
  PanelRightClose, PanelRightOpen, SearchX, SquareParking, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { detailOptions, errorMessage, listOptions, parkingKeys, ParkingRequestError } from "@/entities/parking-lot/api";
import { criteriaSearch, parseCriteria, type Criteria } from "@/entities/parking-lot/search";
import { SearchForm } from "@/features/parking-search/search-form";
import { useWorkspace } from "@/features/parking-selection/store";
import { ThemeSwitch } from "@/features/theme-switch/theme-switch";
import { useWideScreen } from "@/shared/hooks/use-wide-screen";
import { Button } from "@/shared/ui/button";
import { Tip } from "@/shared/ui/tooltip";
import { DetailContent } from "./parking-detail";
import { ListSkeleton, MoreResults, ParkingList } from "./parking-list";
import { MapShell } from "./map-shell";
import { ResizeHandle } from "./resize-handle";

export function Workspace() {
  const params = useSearchParams();
  const criteria = parseCriteria(params);
  const scope = criteriaSearch(criteria);
  const wide = useWideScreen();
  const queryClient = useQueryClient();
  const selected = useWorkspace((state) => state.selected);
  const select = useWorkspace((state) => state.select);
  const leftOpen = useWorkspace((state) => state.leftOpen);
  const rightOpen = useWorkspace((state) => state.rightOpen);
  const toggle = useWorkspace((state) => state.toggle);
  const mobileView = useWorkspace((state) => state.mobileView);
  const setMobileView = useWorkspace((state) => state.setMobileView);
  const grid = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useInfiniteQuery(listOptions(criteria));
  const rows = Array.from(new Map(list.data?.pages.flatMap((page) =>
    page.items.map((item) => [item.id, item] as const))).values());
  const chosen = scope === selected?.scope ? selected.id : null;
  const active = wide && rightOpen ? chosen ?? rows[0]?.id ?? null : !wide ? chosen : null;
  const detail = useQuery(detailOptions(active));
  const stale = list.error instanceof ParkingRequestError && list.error.status === 409;
  const status = list.isPending ? "기본정보 조회 중" : list.isError && !rows.length ? "기본정보 조회 실패" : "기본정보 조회 가능";

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      const target = event.target;
      if (event.key !== "/" || event.ctrlKey || event.altKey || event.metaKey || event.isComposing
        || (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable], [role='dialog']"))) return;
      event.preventDefault();
      const input = document.getElementById("parking-search");
      if (wide && input && !input.getClientRects().length) toggle("left");
      setMobileView("list");
      requestAnimationFrame(() => document.getElementById("parking-search")?.focus());
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [toggle, setMobileView, wide]);

  function apply(next: Criteria) {
    const search = criteriaSearch(next);
    if (search === scope && search === params.toString()) return;
    select(null);
    window.history.pushState(null, "", search ? `?${search}` : window.location.pathname);
    grid.current?.querySelector(".results-scroll")?.scrollTo({ top: 0 });
    requestAnimationFrame(() => document.getElementById("parking-search")?.focus({ preventScroll: true }));
  }

  function choose(id: string, source: HTMLButtonElement) {
    trigger.current = source;
    select({ id, scope });
  }

  function resetPages() {
    select(null);
    void queryClient.resetQueries({ queryKey: parkingKeys.list(criteria), exact: true });
    grid.current?.querySelector(".results-scroll")?.scrollTo({ top: 0 });
  }

  const detailView = active && detail.isPending ? <div className="detail-feedback" role="status">
    <div className="skeleton skeleton-line" /><div className="skeleton skeleton-caption" /><p>상세 정보를 불러오는 중</p>
  </div> : active && detail.isError ? <Feedback icon={<CircleAlert />} title="상세 조회 실패"
    description={errorMessage(detail.error)} action={<Button onClick={() => void detail.refetch()}>다시 시도</Button>} error />
    : active && detail.data ? <DetailContent lot={detail.data} /> : <Feedback icon={<SquareParking />}
      title="주차장을 선택하세요" description="검색 목록에서 선택하면 시설과 요금 정보를 확인할 수 있습니다." />;

  return <div className="app-shell">
    <a className="skip-link" href="#workspace-main">탐색 본문으로 건너뛰기</a>
    <header className="topbar">
      <div className="brand"><span className="brand-mark" aria-hidden="true">P</span><strong>Park<span>Predict</span></strong></div>
      <span className="topbar-divider" /><span className="topbar-location"><ChevronRight size={13} />주차장 탐색</span>
      <div className="topbar-actions">
        <span className="connection" data-state={list.isPending ? "pending" : list.isError && !rows.length ? "error" : "ready"}>
          <span className="status-dot" />{status}</span>
        <ThemeSwitch />
      </div>
    </header>

    <main className="workspace-main" id="workspace-main">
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
      </nav>

      <div ref={grid} className="workspace-grid" data-left={leftOpen} data-right={rightOpen} data-mobile={mobileView}>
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
            <div className="list-strip"><span>검색 결과</span><span role="status">{list.isPending ? "조회 중" : `${rows.length}개 불러옴`}</span></div>
            <div className="results-scroll" aria-label="주차장 목록" aria-busy={list.isPending || list.isFetchingNextPage}>
              {list.isPending ? <ListSkeleton /> : rows.length > 0 ? <ParkingList rows={rows} selected={chosen ?? active} onSelect={choose} />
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
        <MapShell />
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

    <Dialog.Root open={!wide && chosen !== null} onOpenChange={(open) => { if (!open) select(null); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="sheet-overlay" />
        <Dialog.Content className="detail-sheet" onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (trigger.current?.isConnected && trigger.current.getClientRects().length) trigger.current.focus();
          else document.getElementById("parking-search")?.focus();
        }}>
          <header className="panel-heading"><div><MapPin size={17} /><Dialog.Title>주차장 상세</Dialog.Title></div>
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
