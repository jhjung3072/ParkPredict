"use client";

import { ArrowDownUp, ChevronDown, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import type { FormEvent } from "react";
import { feeLabels, ownershipLabels, typeLabels } from "@/entities/parking-lot/model";
import { filterKeys, parseCriteria, type Criteria } from "@/entities/parking-lot/search";
import { Button } from "@/shared/ui/button";
import { Badge } from "@/shared/ui/badge";

export function SearchForm({ criteria, onApply }: { criteria: Criteria; onApply: (criteria: Criteria) => void }) {
  const active = filterKeys.filter((key) => criteria[key] !== undefined).length;
  const isAddress = !criteria.name && Boolean(criteria.address);
  const dirty = Object.keys(criteria).length > 0;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const params = new URLSearchParams();
    for (const [key, value] of values.entries()) if (typeof value === "string" && value) params.set(key, value);
    const search = params.get("term");
    const mode = params.get("searchBy");
    if (search) params.set(mode === "address" ? "address" : "name", search);
    if (search && params.has("secondary")) params.set(mode === "address" ? "name" : "address", params.get("secondary") ?? "");
    onApply({ ...parseCriteria(params), ...(criteria.spatial ? { spatial: criteria.spatial } : {}) });
    event.currentTarget.querySelector("details")?.removeAttribute("open");
  }
  return <form className="search-form" onSubmit={submit} aria-label="주차장 검색">
    <div className="search-field">
      <Search aria-hidden="true" size={16} />
      <label className="sr-only" htmlFor="parking-search">주차장 검색어</label>
      <input id="parking-search" name="term" placeholder="주차장명 또는 주소" defaultValue={criteria.name ?? criteria.address ?? ""} maxLength={100} />
      <kbd aria-hidden="true">/</kbd>
    </div>
    {criteria.name && criteria.address ? <input name="secondary" type="hidden" value={criteria.address} /> : null}
    <div className="search-controls">
      <label className="select-shell"><span className="sr-only">검색 기준</span>
        <select name="searchBy" defaultValue={isAddress ? "address" : "name"}><option value="name">주차장명</option><option value="address">주소</option></select>
        <ChevronDown aria-hidden="true" size={13} />
      </label>
      <Button variant="solid" type="submit"><Search size={14} />검색</Button>
    </div>
    <div className="filter-toolbar">
      <details className="filter-popover">
        <summary className="ui-button ui-outline"><SlidersHorizontal size={15} />필터{active > 0 ? <Badge tone="blue">{active}</Badge> : null}</summary>
        <div className="filter-fields">
          <div className="filter-grid">
            <Select name="ownership" title="주차장 구분" value={criteria.ownership} options={ownershipLabels} />
            <Select name="lotType" title="주차장 유형" value={criteria.lotType} options={typeLabels} />
            <Select name="feeType" title="요금 구분" value={criteria.feeType} options={feeLabels} />
            <label>최소 주차면<input type="number" name="minSpaces" min={0} max={2147483647} defaultValue={criteria.minSpaces} placeholder="0" /></label>
            <Select name="validLocation" title="좌표 상태" value={criteria.validLocation} options={{ true: "확인", false: "미제공·무효" }} />
            <Select name="accessibleParking" title="장애인 주차구역" value={criteria.accessibleParking} options={{ true: "보유", false: "미보유" }} />
          </div>
          <Button type="submit" variant="solid">필터 적용</Button>
        </div>
      </details>
      {criteria.spatial?.mode === "radius" ? <span className="select-shell sort-control distance-sort">
        <ArrowDownUp size={14} aria-hidden="true" />직선거리순</span>
        : <label className="select-shell sort-control"><ArrowDownUp aria-hidden="true" size={14} /><span className="sr-only">정렬</span>
        <select name="sort" defaultValue={criteria.sort ?? "id"} onChange={(event) => event.currentTarget.form?.requestSubmit()}>
          <option value="id">기본 정렬</option><option value="name">이름순</option><option value="spaces">주차면순</option>
        </select><ChevronDown aria-hidden="true" size={13} />
      </label>}
      <Button size="icon" variant="ghost" aria-label="검색 초기화" onClick={() => onApply({})} disabled={!dirty}><RotateCcw size={15} /></Button>
    </div>
    {active > 0 ? <div className="filter-chips" aria-label="적용된 검색 조건">
      {criteria.ownership ? <Badge>{ownershipLabels[criteria.ownership]}</Badge> : null}
      {criteria.lotType ? <Badge>{typeLabels[criteria.lotType]}</Badge> : null}
      {criteria.feeType ? <Badge>{feeLabels[criteria.feeType]}</Badge> : null}
      {criteria.minSpaces !== undefined ? <Badge>{criteria.minSpaces}면 이상</Badge> : null}
      {criteria.validLocation !== undefined ? <Badge>{criteria.validLocation ? "좌표 확인" : "좌표 미제공·무효"}</Badge> : null}
      {criteria.accessibleParking !== undefined ? <Badge>{criteria.accessibleParking ? "장애인 주차구역 있음" : "장애인 주차구역 없음"}</Badge> : null}
    </div> : null}
  </form>;
}

function Select({ name, title, value, options }: { name: string; title: string; value?: string | boolean; options: Record<string, string> }) {
  return <label>{title}<select name={name} defaultValue={value === undefined ? "" : String(value)}>
    <option value="">전체</option>{Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
  </select></label>;
}
