import type { Metadata } from "next";
import { ShowCatalog } from "../../components/show-catalog";
import { getShows } from "../../lib/catalog";

export const metadata: Metadata = { title: "공연 일정" };

export default async function ShowsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const shows = await getShows().catch(() => null);
  return <>
    <section className="page-intro"><div className="container">
      <p className="section-label"><span /> SCENE HOUSE PROGRAM</p>
      <h1>공연 일정</h1>
      <p>작은 무대에서 만나는 다양한 공연. 관람할 회차와 좌석을 선택해 보세요.</p>
    </div></section>
    <ShowCatalog shows={shows} initialQuery={typeof q === "string" ? q.slice(0, 100) : ""} />
  </>;
}
