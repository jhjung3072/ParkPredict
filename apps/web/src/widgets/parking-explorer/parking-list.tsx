import { ArrowDown, Building2, MapPin, SquareParking } from "lucide-react";
import { amount, feeLabels, label, locationLabels, ownershipLabels, typeLabels, type ParkingLot } from "@/entities/parking-lot/model";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";

export function ParkingList({ rows, selected, onSelect }: { rows: ParkingLot[]; selected: string | null;
  onSelect: (id: string, trigger: HTMLButtonElement) => void }) {
  return <ul className="parking-rows">{rows.map((lot) => <li key={lot.id}>
    <button type="button" className={`parking-row${selected === lot.id ? " is-selected" : ""}`}
      aria-pressed={selected === lot.id} onClick={(event) => onSelect(lot.id, event.currentTarget)}>
      <span className="row-icon" aria-hidden="true"><SquareParking size={19} /></span>
      <span className="row-body">
        <span className="row-name">{lot.name}</span>
        <span className="row-address">{lot.roadAddress || lot.lotAddress || "주소 미제공"}</span>
        <span className="row-meta">
          <span><Building2 size={12} aria-hidden="true" />{label(ownershipLabels, lot.ownership)} · {label(typeLabels, lot.lotType)}</span>
          {lot.locationStatus !== "VALID" ? <span><MapPin size={12} aria-hidden="true" />{label(locationLabels, lot.locationStatus)}</span> : null}
        </span>
      </span>
      <span className="row-numbers">
        <span className="row-count">{amount(lot.totalSpaces, "면")}</span>
        <Badge tone={lot.feeType === "FREE" ? "green" : lot.feeType === "PAID" ? "blue" : "default"}>{label(feeLabels, lot.feeType)}</Badge>
      </span>
    </button>
  </li>)}</ul>;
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
