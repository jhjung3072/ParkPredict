"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Equal, ListOrdered, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/shared/ui/button";
import { bandLabels, criterionLabels, defaultWeights, modeLabels, modes, reasonLabels,
  type Preference, type Recommendation, type RecommendationItem, type RecommendationMode } from "@/entities/parking-lot/recommendation";
import { availabilityLabels } from "@/entities/parking-lot/availability";
import { feeSummary, formatKorea, operatingLabels, won, type FeeTerms } from "@/entities/parking-lot/pricing";

const number = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 });
const numeric = (value: number | null | undefined, unit: string) => value == null ? "미확인" : `${number.format(value)}${unit}`;
const presetWeights = { BALANCED: defaultWeights, DISTANCE: { distance: 100, fee: 0, availability: 0 },
  FEE: { distance: 0, fee: 100, availability: 0 }, AVAILABILITY: { distance: 0, fee: 0, availability: 100 } };

export function RecommendationControls({ enabled, hasRadius, hasTerms, preference, result, pending, notice, onRun }: {
  enabled: boolean; hasRadius: boolean; hasTerms: boolean; preference?: Preference; result?: Recommendation;
  pending: boolean; notice?: string; onRun: (value: Preference) => void;
}) {
  const [mode, setMode] = useState<RecommendationMode>("BALANCED");
  const [weights, setWeights] = useState(defaultWeights);
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  function close() { setOpen(false); toggle.current?.focus(); }
  const total = weights.distance + weights.fee + weights.availability;
  const valid = enabled && (mode !== "CUSTOM" || total > 0);
  const dirty = preference && (preference.mode !== mode || mode === "CUSTOM"
    && (Object.keys(weights) as (keyof typeof weights)[]).some(key => weights[key] !== preference.weights[key]));
  return <section className="recommend-control" aria-label="추천 조건"
    onKeyDown={(event) => {
      if (event.key === "Escape" && open) {
        event.stopPropagation();
        close();
      }
    }}>
    <Button ref={toggle} size="small" aria-expanded={open} aria-controls="recommend-settings" onClick={() => setOpen(!open)}>
      <ListOrdered size={15} aria-hidden="true" />추천 조건
    </Button>
    <div role="status" className="recommend-status">
      {pending ? "추천 조건 평가 중" : notice ?? (result
        ? `${result.evaluatedCount}곳 평가 · 추천 ${result.rankedCount} · 확인 ${result.reviewCount} · 제외 ${result.excludedCount}${result.partialScope ? " · 불러온 범위 일부" : ""}`
        : !hasRadius ? "목적지를 선택하면 반경 내 시설을 평가합니다." : !hasTerms ? "도착과 체류 조건을 먼저 확정하세요." : "거리·요금·현황 선호를 설정하세요.")}
    </div>
    <div className="recommend-settings" id="recommend-settings" hidden={!open}>
      <label>추천 프리셋<select value={mode} onChange={event => setMode(event.target.value as RecommendationMode)}>
        {modes.map(value => <option key={value} value={value}>{modeLabels[value]}</option>)}
      </select></label>
      {mode === "CUSTOM" ? <div className="recommend-ranges">
        {(["distance", "fee", "availability"] as const).map((key, i) =>
          <label key={key}><span>{Object.values(criterionLabels)[i]} <output>{weights[key]}</output></span>
            <input type="range" min={0} max={100} value={weights[key]} aria-label={`${Object.values(criterionLabels)[i]} 가중치`}
              onChange={event => setWeights({ ...weights, [key]: +event.target.value })} />
          </label>)}
      </div> : null}
      {dirty ? <p>입력 중인 선호는 다음 추천 실행에서 적용합니다.</p> : null}
      {mode === "CUSTOM" && total === 0 ? <p role="status">가중치 하나 이상을 올려 주세요.</p> : null}
      {!enabled ? <p>목적지 반경, 주차 예정 조건, 검색 결과가 필요합니다.</p> : null}
      <div className="recommend-actions"><Button size="small" onClick={() => { setMode("BALANCED"); setWeights(defaultWeights); }}>가중치 초기화</Button>
        <Button size="small" variant="solid" disabled={!valid} onClick={() => {
          onRun({ mode, weights: mode === "CUSTOM" ? weights : presetWeights[mode] });
          close();
        }}>추천 실행</Button></div>
    </div>
  </section>;
}

export function RecommendationOverview({ result }: { result: Recommendation }) {
  const used = result.groups.find(group => group.band === "RANKED")?.items[0]?.breakdown;
  return <div className="recommend-overview">
    <strong>{result.rankedCount ? "불러온 범위 추천" : "정상 추천 후보 없음"}</strong>
    <p>{used?.length ? used.map(item => `${criterionLabels[item.criterion]} ${number.format(item.appliedWeight)}%`).join(" · ")
      : "이 기준으로 순위를 만들 수 있는 후보가 없습니다."}</p>
    {!result.usesFreshAvailability && result.weights.availability > 0 ? <p>검증된 최신 현황이 없어 주차 여유 점수를 제외했습니다.
      {result.weights.distance + result.weights.fee === 0 ? " 거리 또는 요금 우선으로 탐색할 수 있습니다." : ""}</p> : null}
    {result.availabilityIssue ? <p role="status">현황 캐시를 읽지 못했습니다. 거리·요금·운영 정보는 확인할 수 있습니다.</p> : null}
  </div>;
}

export type RankedItem = { item: RecommendationItem; group: Recommendation["groups"][number]; groupStart: boolean };

export function RecommendationDetails({ value, checked, full, onToggle }: {
  value: RankedItem; checked: boolean; full: boolean; onToggle: () => void;
}) {
  const { item, group } = value;
  return <section className="recommend-details" aria-label="추천 평가 근거">
    <header><h4>{bandLabels[group.band]}</h4><strong>{item.score == null ? "점수 없음" : `${number.format(item.score)}점`}</strong></header>
    <dl className="recommend-bars">{item.breakdown.map(part => <div key={part.criterion}>
      <dt>{criterionLabels[part.criterion]}</dt>
      <dd><progress value={part.score} max={100} aria-label={`${criterionLabels[part.criterion]} 점수`} />
        {number.format(part.score)}점 · 가중치 {number.format(part.appliedWeight)}% · 기여 {number.format(part.points)}점</dd>
    </div>)}</dl>
    <ul>{item.reasons.map(reason => <li key={reason}>{reasonLabels[reason]}</li>)}</ul>
    <Button size="small" disabled={full && !checked} aria-pressed={checked} onClick={onToggle}>{checked ? "비교에서 제거" : "비교에 추가"}</Button>
  </section>;
}

const metrics = [
  { label: "직선거리", order: "min", value: (r: RecommendationItem) => r.facility?.distanceM, unit: "m" },
  { label: "예상 요금", order: "min", value: (r: RecommendationItem) => r.fee.amountWon, unit: "원" },
  { label: "전체 주차면", value: (r: RecommendationItem) => r.facility?.totalSpaces, unit: "면" },
  { label: "검증된 현재 가용면", order: "max", value: (r: RecommendationItem) => r.availability?.availableSpaces, unit: "면" },
  { label: "원천 보고 잔여면", value: (r: RecommendationItem) => r.availability?.reportedAvailableSpaces, unit: "면" },
  { label: "점유율", value: (r: RecommendationItem) => r.availability?.occupancyRate == null ? null : r.availability.occupancyRate * 100, unit: "%" },
] as const;

export function Comparison({ values, terms, onOpen, onRemove, onClear }: {
  values: RankedItem[]; terms?: FeeTerms; onOpen: () => void; onRemove: (id: string) => void; onClear: () => void;
}) {
  return <Dialog.Root>
    <Dialog.Trigger asChild><Button size="small" disabled={values.length < 2} onClick={onOpen}>
      <Equal size={15} aria-hidden="true" />시설 비교 {values.length}/3
    </Button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="sheet-overlay" /><Dialog.Content className="compare-dialog">
      <header><Dialog.Title>주차장 비교</Dialog.Title><Dialog.Close asChild><Button aria-label="비교 닫기" variant="ghost" size="icon"><X /></Button></Dialog.Close></header>
      <Dialog.Description>{terms ? feeSummary(terms) : "주차 예정 조건을 확정하세요."} · 현재 관측은 도착 시점과 별개입니다.</Dialog.Description>
      {values.length > 1 ? <p className="compare-scroll-hint">표를 좌우로 스크롤해 시설을 비교할 수 있습니다.</p> : null}
      <div className="compare-scroll" tabIndex={0} role="region" aria-label="시설별 비교 표">
        <table><thead><tr><th scope="col">평가 항목</th>{values.map(({ item }, i) => <th scope="col" key={item.id}>
          <span className="recommend-chip">비교 {i + 1}</span><strong>{item.facility?.name}</strong>
          <Button size="small" aria-label={`${item.facility?.name} 비교 제거`} onClick={() => onRemove(item.id)}>제거</Button>
        </th>)}</tr></thead>
        <tbody>{metrics.map(metric => {
          const numbers = values.map(({ item }) => metric.value(item)).filter((value): value is number => value != null);
          const order = "order" in metric ? metric.order : undefined;
          const best = numbers.length >= 2 && order ? order === "min" ? Math.min(...numbers) : Math.max(...numbers) : null;
          return <tr key={metric.label}><th scope="row">{metric.label}</th>{values.map(({ item }) => {
            const value = metric.value(item);
            return <td key={item.id} data-best={best != null && value === best}>{numeric(value, metric.unit)}
              {best != null && value === best ? <small> · 최적</small> : null}</td>;
          })}</tr>;
        })}
        <tr><th scope="row">기본·추가 요금</th>{values.map(({ item }) => <td key={item.id}>{item.fee.breakdown
          ? `${won(item.fee.breakdown.baseWon)} · ${won(item.fee.breakdown.extraSubtotalWon)}` : "미확인"}</td>)}</tr>
        <tr><th scope="row">운영 상태</th>{values.map(({ item }) => <td key={item.id}>{operatingLabels[item.fee.operating.status]}</td>)}</tr>
        <tr><th scope="row">추천 평가</th>{values.map(({ item, group }) => <td key={item.id}>{numeric(item.score, "점")}
          <small>{group.criteria.map(key => criterionLabels[key]).join(" · ") || bandLabels[group.band]}</small>
          <small>{item.reasons.map(reason => reasonLabels[reason]).join(" · ")}</small></td>)}</tr>
        <tr><th scope="row">기준일·현황</th>{values.map(({ item }) => <td key={item.id}>{item.fee.sourceDataDate ?? "기준일 미확인"}
          <small>{item.availability ? availabilityLabels[item.availability.status] : "현황 미확인"}</small>
          {item.availability?.observedAt ? <small>관측 {formatKorea(item.availability.observedAt)}</small> : null}
          {item.availability?.fetchedAt ? <small>수신 {formatKorea(item.availability.fetchedAt)}</small> : null}</td>)}</tr>
        </tbody></table>
      </div>
      <footer><Button size="small" onClick={onClear} disabled={!values.length}>비교 초기화</Button></footer>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
}
