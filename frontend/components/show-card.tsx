import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, CalendarDays } from "lucide-react";
import { futureSessions, showDate, won } from "../lib/format";
import type { Show } from "../lib/types";

export function ShowCard({ show }: { show: Show }) {
  const sessions = futureSessions(show.sessions);
  const next = sessions.find(session => session.status === "OPEN");
  const availability = !next ? "예매 일정 없음" : sessions.some(session => session.status === "OPEN" && session.availableSeats > 0) ? "예매 가능" : "대기 신청";
  return <article className="show-card">
    <Link href={"/shows/" + show.slug} className="show-card-link">
      <div className="show-card-image">
        <Image src={show.image} alt="" fill sizes="(max-width: 540px) 90vw, (max-width: 900px) 44vw, 390px" />
        <span className="genre-tag">{show.genre}</span>
      </div>
      <div className="show-card-body">
        <div className="show-card-title"><h3>{show.title}</h3><ArrowUpRight size={18} aria-hidden="true" /></div>
        <p className="show-card-subtitle">{show.subtitle}</p>
        <div className="show-card-meta"><span><CalendarDays size={15} aria-hidden="true" />{next ? showDate(next.startsAt) + "부터" : availability}</span><strong>{won(show.price)}</strong></div>
      </div>
    </Link>
  </article>;
}
