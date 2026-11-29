import { useVirtualizer, defaultRangeExtractor } from "@tanstack/react-virtual";
import { useImperativeHandle, useRef, useState, type Ref, type RefObject } from "react";
import { ArrowDown, Building2, ListPlus, MapPin, SquareParking } from "lucide-react";
import { amount, feeLabels, label, locationLabels, ownershipLabels, typeLabels, type ParkingLot } from "@/entities/parking-lot/model";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import type { AvailabilityEntry, AvailabilityIndex } from "@/entities/parking-lot/availability";
import { feeLabel, operatingLabels, type FeeEstimate, type FeeIndex } from "@/entities/parking-lot/pricing";
import { AvailabilityBadge } from "./parking-availability";
import { bandLabels, criterionLabels, reasonLabels } from "@/entities/parking-lot/recommendation";
import type { RankedItem } from "./recommendation-panel";

export const virtualThreshold = 80;
export type ParkingListHandle = { scrollToId: (id: string) => void };
type Selection = (id: string, trigger: HTMLButtonElement) => void;

export function ParkingList({ rows, selected, onSelect, scroll, ref, availability, fees, pricingActive, ranked, showRanks,
  comparisonIds, onCompare }: { rows: ParkingLot[]; selected: string | null;
  onSelect: Selection; scroll: RefObject<HTMLDivElement | null>; ref?: Ref<ParkingListHandle>; availability: AvailabilityIndex;
  fees: FeeIndex; pricingActive: boolean; ranked: ReadonlyMap<string, RankedItem>; showRanks: boolean;
  comparisonIds: string[]; onCompare: (id: string) => void }) {
  const enabled = rows.length >= virtualThreshold;
  const root = useRef<HTMLUListElement>(null);
  const pendingFocus = useRef<number | null>(null);
  const [focused, setFocused] = useState(-1);
  const virtualizer = useVirtualizer({
    count: rows.length, enabled, getScrollElement: () => scroll.current,
    getItemKey: (index) => rows[index].id, estimateSize: () => 77, overscan: 5,
    rangeExtractor: (range) => {
      const indexes = defaultRangeExtractor(range);
      return focused >= 0 && focused < rows.length && !indexes.includes(focused)
        ? [...indexes, focused].sort((a, b) => a - b) : indexes;
    },
  });

  function focusRow(index: number) {
    const row = root.current?.querySelector<HTMLButtonElement>(`[data-index="${index}"] button`);
    if (row) { pendingFocus.current = null; row.focus({ preventScroll: true }); }
  }

  useImperativeHandle(ref, () => ({
    scrollToId(id) {
      const index = rows.findIndex((row) => row.id === id);
      if (index < 0 || !root.current?.getClientRects().length) return;
      if (enabled) virtualizer.scrollToIndex(index, { align: "auto" });
      else root.current.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    },
  }), [rows, enabled, virtualizer]);

  function rowContent(lot: ParkingLot) {
    const result = ranked.get(lot.id);
    const rank = showRanks ? result : undefined;
    const index = comparisonIds.indexOf(lot.id);
    return <>
      {rank?.groupStart ? <p className="recommend-group">{bandLabels[rank.group.band]}
        {rank.group.criteria.length ? ` · ${rank.group.criteria.map(value => criterionLabels[value]).join(" + ")}` : ""}</p> : null}
      <div className={result ? "ranked-parking-row" : undefined}>
        <ParkingRow lot={lot} selected={selected === lot.id} onSelect={onSelect} rank={rank}
          availability={rank?.item.availability ?? availability.get(lot.id)} fees={rank?.item.fee ?? fees.get(lot.id)} pricingActive={pricingActive} />
        {result ? <div className="row-compare"><Button size="icon" variant="ghost" aria-label={`${lot.name} 비교`} aria-pressed={index >= 0}
          title={index < 0 ? "비교 추가" : `비교 ${index + 1}에서 제거`}
          disabled={index < 0 && comparisonIds.length >= 3} onClick={() => onCompare(lot.id)}>
          {index < 0 ? <ListPlus size={15} aria-hidden="true" /> : index + 1}
        </Button></div> : null}
      </div>
    </>;
  }

  if (!enabled) return <ul ref={root} className="parking-rows">{rows.map((lot, index) =>
    <li key={lot.id} data-index={index}>{rowContent(lot)}</li>)}</ul>;

  return <ul ref={root} className="parking-rows parking-rows-virtual" aria-label="검색 결과 목록"
    style={{ height: virtualizer.getTotalSize() }}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(-1); }}
    onKeyDown={(event) => {
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) || focused < 0) return;
      event.preventDefault();
      const index = event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1
        : Math.max(0, Math.min(rows.length - 1, focused + (event.key === "ArrowDown" ? 1 : -1)));
      pendingFocus.current = index;
      virtualizer.scrollToIndex(index, { align: "auto" });
      focusRow(index);
    }}>
    {virtualizer.getVirtualItems().map((item) => {
      const lot = rows[item.index];
      return <li key={item.key} data-index={item.index} aria-posinset={item.index + 1} aria-setsize={rows.length}
        ref={(element) => {
          virtualizer.measureElement(element);
          if (element && pendingFocus.current === item.index) requestAnimationFrame(() => {
            if (pendingFocus.current === item.index) focusRow(item.index);
          });
        }}
        onFocus={() => setFocused(item.index)} style={{ transform: `translateY(${item.start}px)` }}>
        {rowContent(lot)}
      </li>;
    })}
  </ul>;
}

function ParkingRow({ lot, selected, onSelect, availability, fees, pricingActive, rank }: {
  lot: ParkingLot; selected: boolean; onSelect: Selection; availability?: AvailabilityEntry; fees?: FeeEstimate; pricingActive: boolean;
  rank?: RankedItem;
}) {
  const distance = rank?.item.facility?.distanceM ?? lot.distanceM;
  return <button type="button" className={`parking-row${selected ? " is-selected" : ""}`}
      aria-pressed={selected} onClick={(event) => onSelect(lot.id, event.currentTarget)}>
      <span className="row-icon" aria-hidden="true"><SquareParking size={19} /></span>
      <span className="row-body">
        <span className="row-name">{rank?.group.band === "RANKED" && rank.item.rank ? <span className="recommend-chip">{rank.item.rank}위 </span> : null}{lot.name}</span>
        <span className="row-address">{lot.roadAddress || lot.lotAddress || "주소 미제공"}</span>
        <span className="row-meta">
          <span><Building2 size={12} aria-hidden="true" />{label(ownershipLabels, lot.ownership)} · {label(typeLabels, lot.lotType)}</span>
          {distance != null && distance >= 0 ? <span title="목적지 기준 직선거리"><MapPin size={12} aria-hidden="true" />
            {distance >= 1000 ? amount(Math.round(distance / 100) / 10, "km") : amount(Math.round(distance), "m")}</span> : null}
          {lot.locationStatus !== "VALID" ? <span><MapPin size={12} aria-hidden="true" />{label(locationLabels, lot.locationStatus)}</span> : null}
          {availability ? <span>{label(feeLabels, lot.feeType)}</span> : <span className="sr-only">현황 미조회</span>}
        </span>
      </span>
      {pricingActive ? <span className="row-numbers row-fees">
        {rank?.item.score != null ? <strong className="recommend-score">{rank.item.score.toFixed(1)}점</strong> : null}
        <span className="row-count" data-known={fees?.amountWon != null}><span className="sr-only">예상 요금 </span>{feeLabel(fees)}</span>
        {fees ? <small className="row-fee-status" data-warning={fees.operating.status !== "WITHIN_HOURS"}>{operatingLabels[fees.operating.status]}</small> : null}
        {rank?.item.reasons.includes("CURRENTLY_FULL") ? <small>{reasonLabels.CURRENTLY_FULL}</small> : null}
        {rank && availability?.reportedAvailableSpaces != null ? <small>보고 {availability.reportedAvailableSpaces}면</small> : null}
        {availability ? <AvailabilityBadge item={availability} /> : null}
      </span> : <span className="row-numbers">
        <span className="row-count">{availability?.reportedAvailableSpaces != null ? `보고 ${availability.reportedAvailableSpaces}면`
          : availability?.availableSpaces == null ? amount(lot.totalSpaces, "면")
          : <><span className="sr-only">가용 </span>{availability.availableSpaces}<small>/{availability.totalSpaces}면</small></>}</span>
        {availability ? <AvailabilityBadge item={availability} />
          : <Badge tone={lot.feeType === "FREE" ? "green" : lot.feeType === "PAID" ? "blue" : "default"}>{label(feeLabels, lot.feeType)}</Badge>}
        {availability?.occupancyRate != null && availability.freshness === "FRESH" ?
          <span className="row-occupancy">점유 {Math.round(availability.occupancyRate * 100)}%</span> : null}
      </span>}
    </button>;
}

export function MoreResults({ pending, onClick }: { pending: boolean; onClick: () => void }) {
  return <div className="list-footer"><Button onClick={onClick} disabled={pending}>
    {pending ? <span className="spinner" aria-hidden="true" /> : <ArrowDown size={14} />} {pending ? "불러오는 중" : "더 보기"}
  </Button></div>;
}

export function ListSkeleton() {
  return <div aria-hidden="true" className="list-skeleton">{Array.from({ length: 5 }, (_, index) =>
    <div className="skeleton-row" key={index}><span className="skeleton skeleton-icon" />
      <div><span className="skeleton skeleton-line" /><span className="skeleton skeleton-caption" /></div>
      <span className="skeleton skeleton-count" /></div>)}</div>;
}
