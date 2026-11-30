import type { Report } from "@/entities/exploration-analytics/api";

type Row = { key: string; count: number };
const weekdays = ["월", "화", "수", "목", "금", "토", "일"];
const format = new Intl.NumberFormat("ko-KR");

export function AnalyticsChart({ title, rows, mode, label }: {
  title: string; rows: Row[]; mode: "line" | "bar"; label: (key: string) => string;
}) {
  const peak = Math.max(1, ...rows.map(row => row.count));
  const points = rows.map((row, i) => ({ row, x: 12 + (rows.length === 1 ? 148 : i / Math.max(1, rows.length - 1) * 296),
    y: 83 - row.count / peak * 66 }));
  const d = points.map((p, index) => (index === 0 ? "M" : "L") + p.x + "," + p.y).join(" ");
  const ticks = [...new Set([0, Math.floor((rows.length - 1) / 2), rows.length - 1])].filter(index => index >= 0);
  return <section className="analysis-chart">
    <header><h3>{title}</h3><span>건 · 최대 {format.format(Math.max(0, ...rows.map(row => row.count)))}</span></header>
    <svg viewBox="0 0 320 91" preserveAspectRatio="none" aria-hidden="true">
      {[17, 50, 83].map(y => <line key={y} x1="0" y1={y} x2="320" y2={y} className="analytics-gridline" />)}
      {mode === "line" && points.length > 0 ? <>
        <path d={d + " L" + points.at(-1)?.x + ",83 L" + points[0].x + ",83 Z"} className="analytics-chart-fill" />
        <path d={d} className="analytics-chart-line" vectorEffect="non-scaling-stroke" />
        {points.length === 1 ? <circle cx={points[0].x} cy={points[0].y} r="4" className="analytics-chart-dot" /> : null}
      </> : points.map(({ row, x, y }) => {
        const width = Math.min(24, 260 / Math.max(1, rows.length));
        return <rect key={row.key} x={x - width / 2} y={y} width={width} height={83 - y} rx="2" className="analytics-chart-bar">
          <title>{label(row.key)} {format.format(row.count)}건</title></rect>;
      })}
    </svg>
    <div className="analytics-axis" aria-hidden="true">{ticks.map(i => rows[i] && <span key={i}>{label(rows[i].key)}</span>)}</div>
    <details className="analytics-values">
      <summary>{title} 수치 표</summary>
      <table><thead><tr><th scope="col">구간</th><th scope="col">건수</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.key}><th scope="row">{label(row.key)}</th><td>{format.format(row.count)}</td></tr>)}</tbody>
      </table>
    </details>
  </section>;
}

export function TimeCharts({ report }: { report: Report }) {
  return <div className="analytics-chart-grid">
    <AnalyticsChart title="일별 탐색 활동" rows={report.daily} mode="line" label={key => key.slice(5).replace("-", ".")} />
    <AnalyticsChart title="시간대 분포" rows={report.hours} mode="bar" label={key => key.padStart(2, "0") + "시"} />
    <AnalyticsChart title="요일별 분포" rows={report.weekdays} mode="bar" label={key => weekdays[Number(key) - 1] ?? key} />
  </div>;
}
