"use client";

import { MapPin, Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/shared/ui/button";
import { placesOptions, type Place } from "./places-api";

export function PlaceSearch({ onChoose }: { onChoose: (place: Place) => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const [draft, setDraft] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const [submission, setSubmission] = useState(0);
  const query = useQuery(placesOptions(term, page, open, `${id}:${submission}`));
  const items = query.data?.items ?? [];
  const expanded = open && items.length > 0;
  const listId = id + "-options";

  useEffect(() => {
    if (expanded && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [expanded, active, listId]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = draft.trim();
    if (!value || composing.current) return;
    setActive(-1);
    setTerm(value);
    setSubmission((value) => value + 1);
    setPage(1);
    setOpen(true);
  }

  function choose(place: Place) {
    setDraft("");
    setOpen(false);
    setTerm("");
    setActive(-1);
    onChoose(place);
    input.current?.focus({ preventScroll: true });
  }

  function navigate(next: number) {
    setActive(-1);
    setPage(next);
    setSubmission((value) => value + 1);
    input.current?.focus();
  }

  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) {
      if (event.key === "Enter") event.preventDefault();
      return;
    }
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setTerm("");
    } else if (expanded && ["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      setActive((index) => event.key === "ArrowDown" ? Math.min(index + 1, items.length - 1)
        : index < 0 ? items.length - 1 : Math.max(index - 1, 0));
    } else if (event.key === "Enter" && expanded && items[active]) {
      event.preventDefault();
      choose(items[active]);
    }
  }

  return <div className="place-search" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setTerm(""); }
  }}>
    <form onSubmit={search} aria-label="목적지 검색">
      <label className="sr-only" htmlFor={id}>목적지 이름 또는 주소</label>
      <input ref={input} id={id} role="combobox" autoComplete="off" aria-autocomplete="list"
        aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
        placeholder="목적지 이름 또는 주소" maxLength={100} value={draft}
        onChange={(event) => { setDraft(event.target.value); setOpen(false); setTerm(""); }}
        onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }} onKeyDown={keys} />
      <Button size="small" type="submit" disabled={!draft.trim() || (query.isFetching && draft.trim() === term)}><Search size={15} />장소 검색</Button>
    </form>
    {open ? <div className="place-popover">
      <p className="place-attribution">장소 검색: 카카오맵 오픈 API</p>
      {query.isPending ? <p role="status">장소를 찾는 중</p> : query.isError ? <p role="alert">{query.error.message}</p>
        : items.length === 0 ? <p role="status">일치하는 장소가 없습니다</p> : <>
          <ul id={listId} role="listbox" aria-label="목적지 검색 결과">
            {items.map((place, index) => <li key={place.id} id={`${listId}-${index}`} role="option" aria-selected={active === index}
              onMouseDown={(event) => event.preventDefault()} onClick={() => choose(place)}>
              <MapPin size={15} aria-hidden="true" /><span><strong>{place.name}</strong><small>{place.roadAddress || place.address}</small></span>
            </li>)}
          </ul>
          {page > 1 || query.data?.hasNext ? <div className="place-pages">
            <Button size="small" disabled={page === 1} onClick={() => navigate(page - 1)}>이전</Button>
            <Button size="small" disabled={!query.data?.hasNext} onClick={() => navigate(page + 1)}>다음</Button>
          </div> : null}
        </>}
    </div> : null}
  </div>;
}
