import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CalendarDays, ChevronRight, Clock3, MapPin, Users } from "lucide-react";
import { Reservation } from "../../../components/reservation";
import { getShow } from "../../../lib/catalog";
import { futureSessions, won } from "../../../lib/format";

const lookupShow = cache(getShow);
type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const show = await lookupShow(slug).catch(() => null);
  return show ? { title: show.title, description: show.subtitle } : { title: "공연 상세" };
}

export default async function ShowDetailPage({ params }: PageProps) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) notFound();

  let show;
  try {
    show = await lookupShow(slug);
  } catch {
    return <section className="container empty-page">
      <h1>공연 정보를 불러오지 못했어요</h1><p>잠시 후 공연 목록에서 다시 선택해 주세요.</p><Link className="button outline" href="/shows">공연 일정</Link>
    </section>;
  }
  if (!show) notFound();
  const sessions = futureSessions(show.sessions);

  return <>
    <div className="container detail-top">
      <nav className="breadcrumbs" aria-label="현재 위치"><Link href="/">홈</Link><ChevronRight size={14} aria-hidden="true" /><Link href="/shows">공연 일정</Link><ChevronRight size={14} aria-hidden="true" /><span aria-current="page">{show.title}</span></nav>
      <section className="detail-hero">
        <div className="detail-art"><Image src={show.image} alt={show.title + " 공연 이미지"} fill preload sizes="(max-width: 740px) 92vw, 560px" /></div>
        <div className="detail-copy">
          <span className="genre-tag static">{show.genre}</span>
          <h1>{show.title}</h1>
          <p className="detail-subtitle">{show.subtitle}</p>
          <div className="detail-meta">
            <span><Clock3 size={17} aria-hidden="true" /> {show.durationMinutes}분</span>
            <span><Users size={17} aria-hidden="true" /> {show.ageLabel}</span>
            <span><MapPin size={17} aria-hidden="true" /> 씬하우스</span>
          </div>
          <div className="detail-price"><span>1인 기준</span><strong>{won(show.price)}</strong><span>현장 결제</span></div>
          <a className="button primary" href="#reservation"><CalendarDays size={17} aria-hidden="true" /> 회차·좌석 선택</a>
        </div>
      </section>
      <section className="show-description" aria-labelledby="show-intro-title">
        <div><p className="section-label">ABOUT THE SHOW</p><h2 id="show-intro-title">공연 소개</h2></div>
        <p>{show.description}</p>
      </section>
    </div>
    <Reservation slug={show.slug} title={show.title} sessions={sessions} />
  </>;
}
