"use client";

import { CalendarClock, ChevronDown, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { currentKoreanInput, departureStamp, feeSummary, feeTermsKey, formatKorea, maxStay, parseFeeTerms, type FeeTerms } from "@/entities/parking-lot/pricing";
import { Button } from "@/shared/ui/button";

const durations = [{ minutes: 30, name: "30분" }, { minutes: 60, name: "1시간" },
  { minutes: 120, name: "2시간" }, { minutes: 180, name: "3시간" }, { minutes: 360, name: "6시간" }];

export function FeePlanner({ terms, pending, failed, total, limit, onCommit, onClear, onRetry }: {
  terms?: FeeTerms; pending: boolean; failed: boolean; total: number; limit: number;
  onCommit: (terms: FeeTerms) => void; onClear: () => void; onRetry: () => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() { setOpen(false); requestAnimationFrame(() => trigger.current?.focus()); }
  return <section className="fee-planner" aria-label="예상 요금 조건"
    onKeyDown={(event) => { if (open && event.key === "Escape") { event.stopPropagation(); close(); } }}>
    <div className="fee-plan-summary">
      <Button type="button" className="fee-plan-trigger" size="small" ref={trigger} aria-expanded={open} aria-controls="fee-inputs"
        onClick={() => setOpen(!open)}><CalendarClock size={15} aria-hidden="true" />주차 예정 조건<ChevronDown size={13} aria-hidden="true" /></Button>
      <span role="status" className="fee-plan-status">
        {pending ? "예상 요금 계산 중" : failed ? "이 범위의 요금 계산 실패" : terms ? feeSummary(terms) : "도착 시각과 체류 시간을 설정하세요."}
        {terms && total > limit ? ` · 앞 ${limit}개 시설` : ""}
      </span>
      {failed ? <Button size="small" onClick={onRetry}>요금 다시 계산</Button> : null}
      {terms ? <Button size="icon" aria-label="요금 조건 초기화" onClick={() => { onClear(); close(); }}><X size={15} /></Button> : null}
    </div>
    {open ? <FeeFields key={feeTermsKey(terms)} terms={terms} onCommit={(value) => { onCommit(value); close(); }} /> : null}
  </section>;
}

function FeeFields({ terms, onCommit }: { terms?: FeeTerms; onCommit: (terms: FeeTerms) => void }) {
  const [date, setDate] = useState(() => terms?.arrivalLocal.slice(0, 10) ?? currentKoreanInput().date);
  const [time, setTime] = useState(() => terms?.arrivalLocal.slice(11) ?? currentKoreanInput().time);
  const [minutes, setMinutes] = useState(String(terms?.durationMinutes ?? 60));
  const [error, setError] = useState(false);
  const draft = parseFeeTerms(date, time, minutes);
  const dirty = terms && feeTermsKey(draft) !== feeTermsKey(terms);
  function commit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) { setError(true); return; }
    onCommit(draft);
  }

  return <form className="fee-fields" id="fee-inputs" onSubmit={commit} noValidate>
    <div className="fee-fields-caption"><strong>도착과 체류</strong><span>한국 표준시</span></div>
    <div className="fee-input-row">
      <label>도착 예정일<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <label>도착 예정 시각<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
      <label>주차 시간 (분)<input type="number" inputMode="numeric" min={1} max={maxStay} value={minutes}
        onChange={(e) => setMinutes(e.target.value)} /></label>
    </div>
    <div className="fee-presets">
      {durations.map(({ minutes: value, name }) => <Button key={value} type="button" size="small" aria-pressed={+minutes === value}
        onClick={() => setMinutes(String(value))}>{name}</Button>)}
    </div>
    <input aria-label="주차 시간 조절" className="fee-slider" type="range" min="1" max={maxStay} step="1"
      value={draft?.durationMinutes ?? (Number(minutes) || 60)} onChange={(e) => setMinutes(e.target.value)} />
    <div className="fee-fields-caption"><span>{draft ? `출차 예정 ${formatKorea(departureStamp(draft))}` : "출차 시각 확인 필요"}</span>
      <Button type="submit" variant="solid" size="small">예상 요금 계산</Button></div>
    {error && !draft ? <p role="alert">유효한 날짜와 시각, 1~1,440분의 주차 시간을 입력하세요.</p> : null}
    {dirty ? <p>입력 중입니다. 지도와 목록은 마지막으로 확정한 조건을 표시합니다.</p> : null}
  </form>;
}
