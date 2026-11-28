"use client";

import { useRef, type PointerEvent, type RefObject, type KeyboardEvent } from "react";
import { GripVertical } from "lucide-react";

const minimum = 270;
const maximum = 416;
const mapMinimum = 340;

export function ResizeHandle({ side, grid }: { side: "left" | "right"; grid: RefObject<HTMLDivElement | null> }) {
  const drag = useRef<{ start: number; width: number; max: number } | null>(null);
  const handle = useRef<HTMLDivElement>(null);
  const sideLabel = side === "left" ? "검색" : "상세";

  function limits() {
    const container = grid.current;
    const current = container?.querySelector<HTMLElement>(`[data-panel="${side}"]`);
    const other = container?.querySelector<HTMLElement>(`[data-panel="${side === "left" ? "right" : "left"}"]`);
    const screenLimit = Math.max(minimum, window.innerWidth * (side === "left" ? 0.29 : 0.28));
    return { width: current?.offsetWidth ?? 320,
      max: Math.min(maximum, screenLimit, (container?.clientWidth ?? 1200) - (other?.offsetWidth ?? 330) - mapMinimum - 18) };
  }

  function apply(width: number, max: number) {
    const next = Math.round(Math.max(minimum, Math.min(width, max)));
    grid.current?.style.setProperty(`--${side}-width`, `${next}px`);
    handle.current?.setAttribute("aria-valuenow", String(next));
    handle.current?.setAttribute("aria-valuemax", String(Math.max(minimum, max)));
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    drag.current = { ...limits(), start: event.clientX };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    event.currentTarget.dataset.dragging = "true";
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const { start, width, max } = drag.current;
    apply(width + (event.clientX - start) * (side === "left" ? 1 : -1), max);
  }

  function stop(event: PointerEvent<HTMLDivElement>) {
    drag.current = null;
    delete event.currentTarget.dataset.dragging;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function key(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const { width, max } = limits();
    let desired = width + (event.key === "ArrowRight" ? 16 : -16) * (side === "left" ? 1 : -1);
    if (event.key === "Home") desired = minimum;
    if (event.key === "End") desired = max;
    apply(desired, max);
  }

  return <div ref={handle} role="separator" tabIndex={0} className="resize-handle" aria-orientation="vertical"
    aria-label={`${sideLabel} 패널 너비 조절`} aria-controls={`${side}-panel`} aria-valuemin={minimum}
    aria-valuemax={maximum} aria-valuenow={side === "left" ? 332 : 320}
    onFocus={() => { const { width, max } = limits(); apply(width, max); }}
    onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={() => {
      drag.current = null;
      if (handle.current) delete handle.current.dataset.dragging;
    }} onKeyDown={key}>
    <GripVertical width={11} aria-hidden="true" />
  </div>;
}
