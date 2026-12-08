import Link from "next/link";

export default function NotFound() {
  return <section className="container empty-page">
    <p className="section-label">404</p>
    <h1>페이지를 찾을 수 없어요</h1>
    <p>공연 일정에서 상연 중인 무대를 다시 확인해 주세요.</p>
    <Link className="button primary" href="/shows">공연 일정 보기</Link>
  </section>;
}
