import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarDays, MapPin, Ticket } from "lucide-react";
import { ShowCard } from "../components/show-card";
import { getShows } from "../lib/catalog";

const featuredOrder = ["last-signal", "blue-hour", "moon-letters"];

export default async function HomePage() {
  const shows = await getShows().catch(() => null);
  const featured = shows ? [
    ...featuredOrder.flatMap(slug => shows.filter(show => show.slug === slug)),
    ...shows.filter(show => !featuredOrder.includes(show.slug)),
  ].slice(0, 3) : [];

  return <>
    <section className="hero" aria-labelledby="hero-title">
      <Image src="/art/hero.webp" alt="" fill preload sizes="100vw" className="hero-image" />
      <div className="hero-shade" />
      <div className="container hero-content">
        <p className="hero-label"><span /> 서울 성수의 소극장</p>
        <h1 id="hero-title">오늘 밤,<br />객석에서 만나요.</h1>
        <p className="hero-copy">가까이에서 만나는 연극, 음악, 움직임.<br />공연을 고르고 마음에 드는 자리를 예매하세요.</p>
        <div className="hero-buttons">
          <Link className="button hero-primary" href="/shows">공연 둘러보기 <ArrowRight size={17} aria-hidden="true" /></Link>
          <Link className="button hero-secondary" href="/visit">공연장 안내</Link>
        </div>
      </div>
      <div className="container hero-rule" aria-hidden="true" />
    </section>

    <section className="container home-program" aria-labelledby="program-title">
      <div className="section-heading">
        <div><p className="section-label"><span /> ON STAGE</p><h2 id="program-title">지금 만나볼 무대</h2></div>
        <Link className="section-link" href="/shows">전체 공연 보기 <ArrowRight size={17} aria-hidden="true" /></Link>
      </div>
      {featured.length > 0 ? <div className="show-grid">{featured.map(show => <ShowCard key={show.id} show={show} />)}</div> :
        <div className="empty-panel"><CalendarDays size={31} aria-hidden="true" /><h3>{shows ? "공개된 공연이 아직 없어요" : "공연 일정을 불러오지 못했어요"}</h3><p>{shows ? "새로운 무대가 열리면 이곳에서 확인할 수 있습니다." : "공연 일정에서 다시 확인해 주세요."}</p><Link className="button outline" href="/shows">공연 일정 확인</Link></div>}
    </section>

    <section className="container home-visit"><div className="visit-band">
      <div className="visit-band-icon"><MapPin aria-hidden="true" size={27} /></div>
      <div><h2>씬하우스에 처음 오시나요?</h2><p>입장 시간, 현장 결제 방식, 예매 확인 방법을 미리 확인해 보세요.</p></div>
      <Link href="/visit" className="button outline">관람 안내 <Ticket size={17} aria-hidden="true" /></Link>
    </div></section>
  </>;
}
