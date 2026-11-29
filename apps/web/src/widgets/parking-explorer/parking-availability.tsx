import { Activity, RefreshCw } from "lucide-react";
import { availabilityLabels, availabilityTone, type AvailabilityEntry } from "@/entities/parking-lot/availability";
import { amount } from "@/entities/parking-lot/model";
import type { useParkingAvailability } from "@/features/parking-availability/use-parking-availability";
import { Button } from "@/shared/ui/button";

const localTime = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const shortTime = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function AvailabilityBadge({ item }: { item: AvailabilityEntry }) {
  return <span className="availability-badge" data-tone={availabilityTone(item)}>{availabilityLabels[item.status]}</span>;
}

export function AvailabilityControl({ state, total, onRequest }: {
  state: ReturnType<typeof useParkingAvailability>; total: number; onRequest: () => void;
}) {
  const checked = [...state.byId.values()];
  const fresh = checked.filter(({ freshness }) => freshness === "FRESH");
  const unsupported = checked.filter(({ status }) => status === "UNSUPPORTED").length;
  const reported = checked.filter(({ status }) => status === "REPORTED").length;
  const unconfirmed = checked.length - fresh.length - unsupported - reported;
  const issue = state.failed ? "현황 요청에 실패했습니다." : state.issue === "REDIS_UNAVAILABLE" || state.issue === "CACHE_INVALID"
    ? "현황 캐시 연결을 확인 중입니다." : state.issue === "REFRESH_BUSY" ? "현황을 갱신 중입니다. 잠시 후 다시 조회하세요."
      : state.issue ? "일부 원천 현황을 가져오지 못했습니다." : "";
  const label = state.pending ? "현황 조회 중" : issue ? "현황 다시 시도" : state.queriedAt ? "현황 새로고침" : "주차 현황 조회";
  return <section className="availability-control" aria-label="주차 현황 조회 범위">
    <div className="availability-scope">
      <Activity size={16} aria-hidden="true" />
      <div><strong>주차 현황</strong><span> · {total > state.requestedCount ? `앞 ${state.requestedCount}곳` : `검색 결과 ${total}곳`}</span></div>
    </div>
    <div className="availability-summary" role="status">
      {state.pending ? "연동된 주차 현황을 확인하고 있습니다." : issue ? <span className="availability-notice">{issue} 기본정보 조회는 가능합니다.</span>
        : state.queriedAt ? <>
          <span>최신 {fresh.length}곳{fresh.length ? ` · 가용 ${fresh.reduce((sum, item) => sum + (item.availableSpaces ?? 0), 0)}면` : ""}</span>
          <span>미지원 {unsupported}곳 · 미확인 {unconfirmed}곳{reported ? ` · 원천 보고 ${reported}곳` : ""}</span>
        </> : <span>서울시·한국교통안전공단 연동 시설을 확인합니다.</span>}
      {state.queriedAt && !state.pending ? <time dateTime={state.queriedAt} title={localTime.format(new Date(state.queriedAt))}>
        조회 {shortTime.format(new Date(state.queriedAt))}</time> : null}
    </div>
    <Button size="small" className="availability-action" disabled={state.requestedCount === 0} aria-disabled={state.pending} onClick={onRequest}>
      <RefreshCw size={14} aria-hidden="true" />{label}
    </Button>
  </section>;
}

export function FacilityAvailability({ item }: { item?: AvailabilityEntry }) {
  return <section className="facility-availability" aria-label="시설 주차 현황">
    <div className="facility-availability-heading"><h4><Activity size={15} aria-hidden="true" />주차 현황</h4>
      {item ? <AvailabilityBadge item={item} /> : <span className="availability-badge">미조회</span>}
    </div>
    {item?.reportedAvailableSpaces != null ? <>
      <div className="availability-detail-values">
        <div><span>원천 보고 잔여면</span><strong>{amount(item.reportedAvailableSpaces, "면")}</strong></div>
        <div><span>원천 보고 전체 면</span><strong>{amount(item.totalSpaces, "면")}</strong></div>
      </div>
      <p>원천 관측 시각이 없어 현재 주차 가능 여부를 확인할 수 없습니다.</p>
    </> : item?.occupancyRate != null && item.totalSpaces != null && item.occupiedSpaces != null ? <>
      <div className="availability-detail-values">
        <div><span>현재 가용면</span><strong>{item.availableSpaces == null ? "확인 불가" : amount(item.availableSpaces, "면")}</strong></div>
        <div><span>{item.freshness === "STALE" ? "마지막 관측 점유" : "점유"}</span>
          <strong>{item.occupiedSpaces}/{item.totalSpaces}면</strong></div>
      </div>
      <div className="availability-occupancy" data-tone={availabilityTone(item)}>
        <progress value={item.occupancyRate} max={1} aria-label={item.freshness === "STALE" ? "마지막 관측 점유율" : "점유율"} />
        <span>{Math.round(item.occupancyRate * 100)}%</span>
      </div>
    </> : <p>{!item ? "현황 조회를 선택하면 연동 여부를 확인할 수 있습니다."
      : item.status === "UNSUPPORTED" ? "원천에서 현황 미지원으로 확인했습니다."
      : item.status === "UNLINKED" ? "현황 원천과의 시설 연동을 아직 확인하지 못했습니다."
      : "현재 가용면을 확인할 수 없습니다."}</p>}
    {item?.source ? <div className="availability-source">
      {item.observedAt ? <time dateTime={item.observedAt}>원천 갱신 {localTime.format(new Date(item.observedAt))}</time> : null}
      {item.fetchedAt ? <time dateTime={item.fetchedAt}>서버 수신 {localTime.format(new Date(item.fetchedAt))}</time> : null}
      <span>{item.source === "TS-15099883" ? "한국교통안전공단 주차정보"
        : "서울시 열린데이터광장 · 현장과 5분 이상 차이가 날 수 있습니다."}</span>
    </div> : null}
  </section>;
}
