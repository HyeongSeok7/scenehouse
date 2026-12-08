"use client";

import { Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { ShowCard } from "./show-card";
import type { Genre, Show } from "../lib/types";
import { futureSessions } from "../lib/format";

const categories = ["전체", "연극", "음악", "무용", "퍼포먼스"] as const;
type Category = Genre | "전체";

function nextShowing(show: Show) {
  return futureSessions(show.sessions).find(session => session.status === "OPEN")?.startsAt;
}

export function ShowCatalog({ shows, initialQuery }: { shows: Show[] | null; initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState<Category>("전체");
  const [sort, setSort] = useState("nearest");
  const matching = useMemo(() => {
    const term = query.trim().normalize("NFC").toLocaleLowerCase("ko-KR");
    const filtered = (shows ?? []).filter(show => {
      const combined = [show.title, show.genre, show.subtitle].join(" ").normalize("NFC").toLocaleLowerCase("ko-KR");
      return (category === "전체" || category === show.genre) && combined.includes(term);
    });
    return filtered.sort((first, second) => {
      if (sort === "price") return first.price - second.price;
      return (nextShowing(first) ?? "~").localeCompare(nextShowing(second) ?? "~");
    });
  }, [category, query, shows, sort]);

  return <section className="container catalog-content" aria-label="공연 목록">
    <div className="catalog-controls">
      <div className="filter-row" aria-label="공연 장르">
        {categories.map(item => <button key={item} className="filter-button" type="button" onClick={() => setCategory(item)} aria-pressed={category === item}>{item}</button>)}
      </div>
      <label className="search-field"><Search size={18} aria-hidden="true" /><span className="sr-only">공연 제목 검색</span>
        <input type="search" placeholder="공연 제목이나 장르" value={query} onChange={event => setQuery(event.target.value)} maxLength={100} />
        {query && <button type="button" aria-label="검색어 지우기" onClick={() => setQuery("")}><X size={17} /></button>}
      </label>
    </div>
    <div className="results-bar">
      <p role="status">공연 <strong>{matching.length}</strong>편</p>
      <label><span className="sr-only">공연 정렬</span><select value={sort} onChange={event => setSort(event.target.value)}><option value="nearest">가까운 공연순</option><option value="price">낮은 가격순</option></select></label>
    </div>
    {!shows ? <div className="empty-panel"><h2>공연 일정을 불러오지 못했어요</h2><button className="button outline" onClick={() => window.location.reload()}>다시 불러오기</button></div>
      : matching.length > 0 ? <div className="show-grid">{matching.map(show => <ShowCard key={show.id} show={show} />)}</div>
        : <div className="empty-panel"><Search size={30} aria-hidden="true" /><h2>조건에 맞는 공연이 없어요</h2><p>다른 장르를 선택하거나 검색어를 바꿔 보세요.</p><button type="button" className="button outline" onClick={() => { setCategory("전체"); setQuery(""); }}>필터 초기화</button></div>}
  </section>;
}
