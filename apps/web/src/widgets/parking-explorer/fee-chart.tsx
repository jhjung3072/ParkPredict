"use client";

import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { feeSeries, feeTermsKey, maxStay, won, type FeeTerms } from "@/entities/parking-lot/pricing";
import { Button } from "@/shared/ui/button";

const plot = { left: 52, top: 15, right: 308, bottom: 114 };
export function FeeChart({ id, terms, baseMinutes }: { id: string; terms: FeeTerms; baseMinutes?: number }) {
  const limit = Math.min(maxStay, Math.max(180, terms.durationMinutes + 120));
  const [probe, setProbe] = useState<number>();
  const [hovered, setHovered] = useState(false);
  const minute = Math.min(limit, probe ?? terms.durationMinutes);
  const legend = useId();
  const hatch = useId();
  const query = useQuery({
    queryKey: ["parking", "fee-series", id, feeTermsKey(terms), limit],
    queryFn: () => feeSeries(id, terms, limit),
    refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: 120_000, retry: false,
  });
  if (query.isPending) return <p role="status">시간별 예상 요금을 불러옵니다.</p>;
  if (query.isError) return <div className="fee-chart-error"><p role="alert">시간별 요금을 불러오지 못했습니다.</p>
    <Button size="small" onClick={() => void query.refetch()}>그래프 다시 시도</Button></div>;
  const segments = query.data;
  const peak = Math.max(0, ...segments.map(({ amountWon }) => amountWon ?? 0));
  const ceiling = peak > 0 ? Math.ceil(peak / 1000) * 1000 : 0;
  const x = (m: number) => plot.left + m / limit * (plot.right - plot.left);
  const y = (fee: number) => plot.bottom - (ceiling ? fee / ceiling : 0) * (plot.bottom - plot.top);
  const hit = segments.find((part) => part.fromMinute <= minute && part.throughMinute >= minute);
  const chosen = segments.find((part) => part.fromMinute <= terms.durationMinutes && part.throughMinute >= terms.durationMinutes);
  const unknown = segments.find(({ amountWon }) => amountWon === null);
  const base = baseMinutes ?? (unknown && segments[0]?.status === "ESTIMATED" ? unknown.fromMinute - 1 : 0);
  const paths = segments.flatMap((part, index) => {
    if (part.amountWon === null) return [];
    const previous = segments[index - 1];
    const start = x(part.fromMinute - 1);
    const level = y(part.amountWon);
    const prefix = previous?.amountWon != null ? `M${start},${y(previous.amountWon)} V${level}` : `M${start},${level}`;
    return [`${prefix} H${x(part.throughMinute)}`];
  }).join(" ");
  const tooltip = hit?.amountWon != null ? won(hit.amountWon) : "계산 불가";
  return <figure className="fee-chart" aria-labelledby={legend}>
    <figcaption id={legend}>주차 시간에 따른 예상 요금</figcaption>
    <div className="fee-chart-plot" onPointerLeave={() => setHovered(false)}>
      <svg viewBox="0 0 320 142" role="img" aria-label={`최대 ${limit}분의 계단형 예상 요금. 확정 ${terms.durationMinutes}분 ${chosen?.amountWon == null ? "계산 불가" : won(chosen.amountWon)}`}
        onPointerMove={(event) => {
          if (event.pointerType !== "mouse") return;
          setHovered(true);
          const box = event.currentTarget.getBoundingClientRect();
          const screenX = (event.clientX - box.left) * 320 / box.width;
          setProbe(Math.max(1, Math.min(limit, Math.ceil((screenX - plot.left) * limit / (plot.right - plot.left)))));
        }}>
        <defs><pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--border-strong)" strokeWidth="2" /></pattern></defs>
        {base > 0 ? <rect x={plot.left} y={plot.top} width={x(Math.min(base, limit)) - plot.left}
          height={plot.bottom - plot.top} className="fee-chart-base" /> : null}
        {unknown ? <rect x={x(unknown.fromMinute - 1)} y={plot.top} width={plot.right - x(unknown.fromMinute - 1)}
          height={plot.bottom - plot.top} fill={`url(#${hatch})`} opacity=".62" /> : null}
        {[0, ...(ceiling ? [ceiling / 2, ceiling] : [])].map((price) => <g key={price}>
          <line x1={plot.left} x2={plot.right} y1={y(price)} y2={y(price)} className="fee-chart-grid" />
          <text x={plot.left - 5} y={y(price) + 4} textAnchor="end">{won(price)}</text></g>)}
        <path d={paths} className="fee-chart-step" />
        <line x1={x(terms.durationMinutes)} x2={x(terms.durationMinutes)} y1={plot.top} y2={plot.bottom} className="fee-chart-choice" />
        {hit?.amountWon != null ? <circle cx={x(minute)} cy={y(hit.amountWon)} r="4" className="fee-chart-cursor" /> : null}
        {[0, Math.round(limit / 2), limit].map((m) => <text key={m} x={x(m)} y={134} textAnchor={m === limit ? "end" : "middle"}>{m}분</text>)}
      </svg>
      {hovered ? <span aria-hidden="true" className="fee-chart-tooltip"
        style={{ left: `clamp(44px, ${x(minute) / 3.2}%, calc(100% - 44px))` }}>{minute}분 · {tooltip}</span> : null}
    </div>
    {base > 0 ? <p>기본 {base}분{base < limit && !unknown ? ` · ${base + 1}분부터 추가 구간` : ""}</p> : null}
    <dl className="fee-chart-values">
      <div><dt>확정 {terms.durationMinutes}분</dt><dd>{chosen?.amountWon == null ? "계산 불가" : won(chosen.amountWon)}</dd></div>
      <div><dt>살펴보는 {minute}분</dt><dd>{tooltip}</dd></div>
    </dl>
    <input type="range" min={1} max={limit} value={minute} onChange={(event) => setProbe(+event.target.value)}
      aria-label="그래프 시간 살펴보기" aria-valuetext={`${minute}분, ${tooltip}`} />
    <p>{unknown ? `${unknown.fromMinute}분부터 계산할 수 없는 구간이 있습니다.`
      : "원천 시간 단위에 따른 단기 체류 예상입니다."}</p>
  </figure>;
}
