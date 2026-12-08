"use client";

import { ArrowUpRight, Menu, Ticket, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const navigation = [
  { href: "/shows", text: "공연 일정" },
  { href: "/visit", text: "공연장 안내" },
];

function Wordmark() {
  return <Link className="wordmark" href="/" aria-label="씬하우스 홈">
    <span className="wordmark-icon" aria-hidden="true"><i /><i /><i /></span>
    <span>SCENE<br />HOUSE<span className="wordmark-period">.</span></span>
  </Link>;
}

export function PublicShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuOpen = menuPath === pathname;
  if (pathname.startsWith("/studio")) return children;

  return <>
    <a className="skip-link" href="#main">본문 바로가기</a>
    <header className="site-header">
      <div className="site-header-inner">
        <Wordmark />
        <nav className="desktop-nav" aria-label="주 메뉴">
          {navigation.map(item => <Link key={item.href} href={item.href} aria-current={pathname.startsWith(item.href) ? "page" : undefined}>{item.text}</Link>)}
        </nav>
        <div className="header-actions">
          <Link className="account-link" href="/account">계정</Link>
          <Link className="ticket-link" href="/tickets"><Ticket aria-hidden="true" size={17} /> 내 티켓</Link>
          <button className="menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="mobile-nav" aria-label={menuOpen ? "메뉴 닫기" : "메뉴 열기"} onClick={() => setMenuPath(menuOpen ? null : pathname)}>{menuOpen ? <X /> : <Menu />}</button>
        </div>
      </div>
      {menuOpen && <nav className="mobile-nav" id="mobile-nav" aria-label="모바일 메뉴">
        {navigation.map(item => <Link key={item.href} href={item.href} onClick={() => setMenuPath(null)}>{item.text}</Link>)}
        <Link href="/account" onClick={() => setMenuPath(null)}>계정</Link>
      </nav>}
    </header>
    <main id="main">{children}</main>
    <footer className="site-footer">
      <div className="container footer-inner">
        <div><Wordmark /><p>서울 성수 · 소규모 공연장 씬하우스</p></div>
        <nav aria-label="서비스 정보"><Link href="/shows">공연 일정</Link><Link href="/visit">예매 및 관람 안내</Link><Link href="/studio">운영자 스튜디오 <ArrowUpRight size={13} aria-hidden="true" /></Link></nav>
      </div>
      <div className="container footer-bottom"><span>© 2026 SCENE HOUSE</span><span>포트폴리오 시연 서비스 · 예매 시 온라인 결제가 이루어지지 않습니다.</span></div>
    </footer>
  </>;
}
