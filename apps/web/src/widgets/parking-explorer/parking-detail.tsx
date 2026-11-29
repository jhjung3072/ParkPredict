import { Building2, CalendarDays, Clock3, CreditCard, Database, MapPin, SquareParking } from "lucide-react";
import { amount, feeLabels, label, locationLabels, ownershipLabels, text, typeLabels, type ParkingDetail } from "@/entities/parking-lot/model";
import { Badge } from "@/shared/ui/badge";
import type { AvailabilityEntry } from "@/entities/parking-lot/availability";
import { feeTermsKey, type FeeEstimate, type FeeTerms } from "@/entities/parking-lot/pricing";
import { FacilityAvailability } from "./parking-availability";
import { FeeDetail } from "./fee-detail";
import type { ReactNode } from "react";

export function DetailContent({ lot, availability, fees: estimate, terms, recommendation }: {
  lot: ParkingDetail; availability?: AvailabilityEntry; fees?: FeeEstimate; terms?: FeeTerms; recommendation?: ReactNode;
}) {
  const fees = lot.feeTerms;
  const time = lot.operatingHours;
  const location = lot.longitude != null && lot.latitude != null
    ? `${lot.latitude.toFixed(5)}° N · ${lot.longitude.toFixed(5)}° E` : label(locationLabels, lot.locationStatus);
  return <article className="facility">
    <header className="facility-heading">
      <span className="facility-icon"><SquareParking size={25} aria-hidden="true" /></span>
      <div><h3>{lot.name}</h3><div className="facility-tags">
        <Badge tone="blue">{label(ownershipLabels, lot.ownership)}</Badge><Badge>{label(typeLabels, lot.lotType)}</Badge>
      </div>{lot.referenceDate ? <time className="facility-reference" dateTime={lot.referenceDate}>
        <CalendarDays size={13} aria-hidden="true" />기준일 {lot.referenceDate}
      </time> : null}</div>
    </header>
    {recommendation}
    {terms ? <FeeDetail key={`${lot.id}/${feeTermsKey(terms)}`} terms={terms} item={estimate} /> : null}
    <FacilityAvailability item={availability} />
    <div className="facility-location"><MapPin size={16} aria-hidden="true" /><div>
      <p>{lot.roadAddress || lot.lotAddress || "주소 미제공"}</p>
      {lot.roadAddress && lot.lotAddress && lot.roadAddress !== lot.lotAddress ? <p className="sub-address">{lot.lotAddress}</p> : null}
      <p className="coordinate">{location}</p></div></div>
    <div className="facility-metrics">
      <div><span>전체 주차면</span><strong>{amount(lot.totalSpaces, "면")}</strong></div>
      <div><span>요금 구분</span><strong>{label(feeLabels, lot.feeType)}</strong></div>
    </div>

    <section className="detail-section"><h4><CreditCard size={16} />주차 요금</h4>
      <dl><Datum label="기본 요금" value={price(fees?.basicWon, fees?.basicMinutes)} />
        <Datum label="추가 요금" value={price(fees?.extraWon, fees?.extraMinutes)} />
        {typeof fees?.dayPermitWon === "number" ? <Datum label="1일 주차권" value={amount(fees.dayPermitWon, "원")} /> : null}
        {typeof fees?.monthlyPermitWon === "number" ? <Datum label="월 정기권" value={amount(fees.monthlyPermitWon, "원")} /> : null}
        <Datum label="결제 방법" value={text(fees?.paymentMethods)} /></dl>
    </section>
    <section className="detail-section"><h4><Clock3 size={16} />운영 시간</h4>
      <dl>{Array.isArray(time?.days) ? <Datum label="운영 요일" value={time.days.filter((day) => typeof day === "string").join(" · ") || "미제공"} /> : null}
        <Datum label="평일" value={hours(time?.weekdayOpen, time?.weekdayClose)} />
        <Datum label="토요일" value={hours(time?.saturdayOpen, time?.saturdayClose)} />
        <Datum label="공휴일" value={hours(time?.holidayOpen, time?.holidayClose)} /></dl>
    </section>
    <section className="detail-section"><h4><Building2 size={16} />시설 정보</h4>
      <dl><Datum label="관리기관" value={text(lot.managerName)} />
        <Datum label="장애인 주차구역" value={lot.accessibleParking == null ? "미제공" : lot.accessibleParking ? "보유" : "미보유"} />
        <Datum label="좌표 상태" value={label(locationLabels, lot.locationStatus)} /></dl>
    </section>
    <section className="detail-section"><h4><Database size={16} />데이터 출처</h4>
      <dl><Datum label="원천" value={lot.sourceCode === "kr-standard-15012896" ? "전국주차장정보표준데이터" : text(lot.sourceCode)} />
        <Datum label="제공기관" value={text(lot.providerName)} />
        {!lot.referenceDate ? <Datum label="기준일" value="미제공" /> : null}</dl>
    </section>
  </article>;
}

function Datum({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="datum"><dt>{label}</dt><dd>{value}</dd></div>;
}

function price(won: unknown, minutes: unknown) {
  if (typeof won !== "number") return "미제공";
  return typeof minutes === "number" && minutes > 0 ? `${amount(minutes, "분")} · ${amount(won, "원")}` : amount(won, "원");
}

function hours(start: unknown, end: unknown) {
  if (start === "00:00" && end === "00:00") return "원천 표기 00:00–00:00";
  return typeof start === "string" && typeof end === "string" ? `${start}–${end}` : "미제공";
}
