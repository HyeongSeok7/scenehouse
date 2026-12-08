import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Accessibility, CalendarDays, Clock3, CreditCard, MapPin, Ticket } from "lucide-react";

export const metadata: Metadata = { title: "공연장 안내" };

const questions = [
  { heading: "예매 내역은 어디서 확인하나요?", answer: "상단의 내 티켓에서 좌석, 회차, 예매 번호를 확인할 수 있습니다. 현장에서는 예매 번호를 제시해 주세요." },
  { heading: "결제는 언제 하나요?", answer: "온라인에서는 좌석을 예약합니다. 표 값은 공연 당일 현장에서 결제하며, 서비스 시연 중에는 실제 청구가 이루어지지 않습니다." },
  { heading: "예약은 언제까지 취소할 수 있나요?", answer: "공연이 시작되기 전에 내 티켓에서 예약을 취소할 수 있습니다. 입장이 확인된 티켓은 취소할 수 없습니다." },
  { heading: "대기 신청은 어떻게 되나요?", answer: "매진된 회차는 공연 상세 페이지에서 대기를 신청할 수 있습니다. 빈자리가 나면 순서에 따라 내 티켓에 배정 여부가 표시됩니다." },
];

export default function VisitPage() {
  return <>
    <section className="page-intro"><div className="container">
      <p className="section-label">VISITOR INFORMATION</p>
      <h1>공연장 안내</h1>
      <p>예매부터 입장까지, 공연을 보러 오기 전에 확인해 주세요.</p>
    </div></section>
    <section className="container visit-content">
      <div className="venue-feature">
        <div className="venue-photo"><Image src="/art/venue.webp" alt="조명이 켜진 소극장 객석" fill sizes="(max-width: 740px) 92vw, 640px" /></div>
        <div className="venue-summary"><p className="section-label">THE VENUE</p><h2>관객과 무대가<br />가까운 소극장</h2><p>입장부터 공연 관람까지 편안하게 즐길 수 있도록, 예매하기 전에 이용 방법을 확인해 주세요.</p></div>
      </div>
      <div className="visit-grid">
        <article className="visit-card"><MapPin aria-hidden="true" /><h2>공연장</h2><p>서울 성수에 자리한 가상의 소극장입니다. 모든 공연과 공간은 포트폴리오 시연을 위해 구성했습니다.</p></article>
        <article className="visit-card"><Clock3 aria-hidden="true" /><h2>입장 안내</h2><p>공연 시작 30분 전부터 예매 번호를 확인합니다. 시작 시각에 맞춰 여유 있게 도착해 주세요.</p></article>
        <article className="visit-card"><CreditCard aria-hidden="true" /><h2>현장 결제</h2><p>예매 단계에서 결제 수단 등록이 필요하지 않습니다. 예약이 확정되면 내 티켓에 현장 결제 금액이 표시됩니다.</p></article>
        <article className="visit-card"><Accessibility aria-hidden="true" /><h2>좌석 선택</h2><p>좌석 배치도는 키보드로 이동할 수 있습니다. 열과 번호, 예매 가능 여부를 좌석별로 제공합니다.</p></article>
      </div>
      <div className="faq-layout"><div><p className="section-label">BOOKING HELP</p><h2>자주 묻는 질문</h2></div>
        <div className="faq-list">{questions.map(question => <details key={question.heading}><summary>{question.heading}</summary><p>{question.answer}</p></details>)}</div>
      </div>
      <div className="visit-actions"><Link className="button primary" href="/shows"><CalendarDays size={17} aria-hidden="true" /> 공연 일정</Link><Link className="button outline" href="/tickets"><Ticket size={17} aria-hidden="true" /> 내 티켓</Link></div>
    </section>
  </>;
}
