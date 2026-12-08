import type { Metadata } from "next";
import { MyTickets } from "../../components/my-tickets";

export const metadata: Metadata = { title: "내 티켓" };

export default async function TicketsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  const initialTab = view === "waitlist" ? "waitlist" : "upcoming";
  return <>
    <section className="page-intro"><div className="container"><p className="section-label"><span /> MY TICKETS</p><h1>내 티켓</h1><p>예매한 공연과 대기 상태를 확인하세요. 현장에서는 예매 번호를 제시해 주세요.</p></div></section>
    <MyTickets key={initialTab} initialTab={initialTab} />
  </>;
}
