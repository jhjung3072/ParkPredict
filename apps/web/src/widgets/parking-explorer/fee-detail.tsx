"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { ChartNoAxesCombined, CircleAlert } from "lucide-react";
import { feeLabel, feeReasons, feeSummary, formatKorea, operatingLabels, won,
  type FeeEstimate, type FeeTerms } from "@/entities/parking-lot/pricing";
import { Button } from "@/shared/ui/button";

const FeeChart = dynamic(() => import("./fee-chart").then((module) => module.FeeChart), {
  ssr: false, loading: () => <p role="status">그래프를 준비하고 있습니다.</p>,
});

export function FeeDetail({ terms, item }: { terms: FeeTerms; item?: FeeEstimate }) {
  const [chart, setChart] = useState(false);
  const alert = item && item.operating.status !== "WITHIN_HOURS";
  const step = item?.breakdown;
  const passes = item?.passes;
  const fraction = step && item?.amountWon ? step.baseWon / item.amountWon : 0;
  return <section className="fee-detail" aria-label="시설 예상 요금">
    <header><h4>예상 주차 요금</h4><strong data-known={item?.amountWon != null}>{item ? feeLabel(item) : "미계산"}</strong></header>
    <p className="fee-session">{feeSummary(terms)} · KST</p>
    {item ? <>
      <div className="fee-operation" data-warning={Boolean(alert)}>
        {alert ? <CircleAlert size={15} aria-hidden="true" /> : null}
        <span>{operatingLabels[item.operating.status]}{item.operating.reason === "UNVERIFIED_CALENDAR" ? " · 달력 미확인" : ""}</span>
      </div>
      {item.operating.windows.length ? <p className="fee-reference">원천 운영 구간 {item.operating.windows.map(({ open, close }) =>
        `${formatKorea(open)}–${formatKorea(close)}`).join(" · ")}</p> : null}
      <p>{feeReasons[item.reason]}</p>
      {step ? <><dl className="fee-breakdown">
        <div><dt>기본 {step.baseMinutes}분</dt><dd>{won(step.baseWon)}</dd></div>
        <div><dt>추가 {step.excessMinutes}분{step.extraMinutes != null ?
          ` · ${step.extraMinutes}분당 ${won(step.extraUnitWon ?? 0)} × ${step.extraUnits}회` : ""}</dt>
          <dd>{won(step.extraSubtotalWon)}</dd></div>
      </dl>
      {item.amountWon ? <div className="fee-breakdown-bar" aria-hidden="true">
        <span style={{ inlineSize: `${fraction * 100}%` }} /></div> : null}</> : null}
      <div className="fee-reference">
        <span>전국주차장정보표준데이터{item.sourceDataDate ? ` · 기준일 ${item.sourceDataDate}` : " · 기준일 미제공"}</span>
        {passes?.dayPermitWon ? <span>1일 주차권 {won(passes.dayPermitWon)}
          {passes.dayPermitHours ? ` · 원천 적용시간 ${passes.dayPermitHours}시간` : ""}</span> : null}
        {passes?.monthlyPermitWon ? <span>월 정기권 {won(passes.monthlyPermitWon)}</span> : null}
        <span>연속 체류 기준입니다. 주차권·할인·할증과 실제 입출차 조건은 운영기관에서 확인하세요.</span>
      </div>
      {item.status !== "NOT_FOUND" ? <Button size="small" aria-expanded={chart} onClick={() => setChart(!chart)}>
        <ChartNoAxesCombined size={15} aria-hidden="true" />시간별 요금 그래프
      </Button> : null}
      {chart ? <FeeChart id={item.id} terms={terms} baseMinutes={step?.baseMinutes} /> : null}
    </> : <p>현재 확정 범위에서 계산된 금액이 없습니다.</p>}
  </section>;
}
