"use client";

import { CalendarDays, Clock3, Copy, Ticket } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, getSession, read, write } from "../lib/api-browser";
import { longDate, won } from "../lib/format";
import type { AuthSession, Booking, WaitlistEntry } from "../lib/types";

const tabs = [{ id: "upcoming", label: "예정된 공연" }, { id: "waitlist", label: "대기 목록" }, { id: "history", label: "지난 예매" }] as const;
type Tab = typeof tabs[number]["id"];
type Action = { kind: "booking" | "waitlist"; id: string; title: string };
type Notice = { kind: "success" | "error"; text: string };
const bookingLabels = { CONFIRMED: "예매 확정", CANCELLED: "취소됨", CHECKED_IN: "입장 완료" };
const waitlistLabels = { WAITING: "대기 중", OFFERED: "좌석 배정", CLAIMED: "예매 완료", CANCELLED: "취소됨", EXPIRED: "기한 만료" };

export function MyTickets({ initialTab }: { initialTab: Tab }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pendingAction, setPendingAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const reload = useCallback(async () => {
    try {
      const current = await getSession();
      setSession(current);
      if (current.user?.role === "PATRON") {
        const [nextBookings, nextWaitlist] = await Promise.all([read<Booking[]>("/bookings"), read<WaitlistEntry[]>("/waitlist")]);
        setBookings(nextBookings);
        setWaitlist(nextWaitlist);
      }
    } catch (error) {
      setNotice({ kind: "error", text: errorMessage(error) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [reload]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (pendingAction && !dialog.open) dialog.showModal();
    if (!pendingAction && dialog.open) dialog.close();
  }, [pendingAction]);

  async function mutate(action: Action, operation: "cancel" | "claim") {
    if (busy || !session) return;
    setBusy(true);
    setNotice(null);
    try {
      const group = action.kind === "booking" ? "/bookings/" : "/waitlist/";
      await write(group + encodeURIComponent(action.id) + "/" + operation, {}, session.csrfToken);
      setPendingAction(null);
      if (operation === "claim") setTab("upcoming");
      setNotice({ kind: "success", text: operation === "claim" ? "대기 좌석의 예매가 확정됐어요." : "요청한 취소가 처리됐어요." });
    } catch (error) {
      setNotice({ kind: "error", text: errorMessage(error) });
      setPendingAction(null);
    } finally {
      await reload();
      setBusy(false);
    }
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setNotice({ kind: "success", text: "예매 번호를 복사했어요." });
    } catch {
      setNotice({ kind: "error", text: "복사 권한을 사용할 수 없어요. 화면의 예매 번호를 선택해서 복사해 주세요." });
    }
  }

  const isUpcoming = (booking: Booking) => booking.status !== "CANCELLED" && new Date(booking.startsAt).getTime() > Date.now();
  const visibleBookings = bookings.filter(booking => tab === "upcoming" ? isUpcoming(booking) : !isUpcoming(booking));
  const activeWaitlistCount = waitlist.filter(entry => entry.status === "WAITING" || entry.status === "OFFERED").length;
  const loginLink = "/account?next=" + encodeURIComponent(initialTab === "waitlist" ? "/tickets?view=waitlist" : "/tickets");

  return <section className="container ticket-content" aria-label="예매 및 대기 내역">
    {notice && <p className={notice.kind === "error" ? "form-message" : "notice-success"} role={notice.kind === "error" ? "alert" : "status"}>{notice.text}</p>}
    {loading ? <div className="empty-panel" role="status"><Ticket size={30} aria-hidden="true" /><p>티켓을 불러오고 있어요…</p></div>
      : !session?.user ? <div className="empty-panel"><Ticket size={30} aria-hidden="true" /><h2>로그인하면 티켓을 볼 수 있어요</h2><p>예매 내역과 대기 상태를 한곳에서 확인할 수 있습니다.</p><Link className="button primary" href={loginLink}>로그인 또는 체험 시작</Link></div>
        : session.user.role === "OPERATOR" ? <div className="empty-panel"><Ticket size={30} aria-hidden="true" /><h2>현재 운영자 계정으로 접속 중이에요</h2><Link className="button primary" href="/studio">운영자 스튜디오</Link></div>
          : <>
            <div className="ticket-toolbar"><div className="filter-row" aria-label="티켓 분류">{tabs.map(item => <button type="button" key={item.id} className="filter-button" aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>{item.label}{item.id === "waitlist" && activeWaitlistCount > 0 ? ` (${activeWaitlistCount})` : ""}</button>)}</div><Link className="section-link" href="/account">내 계정</Link></div>
            {tab === "waitlist" ? waitlist.length ? <div className="ticket-list">
              {waitlist.map(entry => <article className="ticket-card" key={entry.id}>
                <div className="ticket-card-main"><div><span className={"state-tag " + entry.status.toLowerCase()}>{waitlistLabels[entry.status]}</span><h2><Link href={"/shows/" + entry.showSlug}>{entry.showTitle}</Link></h2><p><CalendarDays size={16} aria-hidden="true" />{longDate(entry.startsAt)}</p></div>
                  <div className="ticket-extra">{entry.status === "WAITING" && entry.position > 0 && <p>현재 순번 <strong>{entry.position}번</strong></p>}{entry.seat && <p>배정 좌석 <strong>{entry.seat}</strong></p>}{entry.status === "OFFERED" && entry.offerExpiresAt && <p><Clock3 size={15} aria-hidden="true" /> {longDate(entry.offerExpiresAt)}까지</p>}</div></div>
                {["OFFERED", "WAITING"].includes(entry.status) && <div className="ticket-card-actions">
                  {entry.status === "OFFERED" && <button type="button" className="button primary small" disabled={busy} onClick={() => void mutate({ kind: "waitlist", id: entry.id, title: entry.showTitle }, "claim")}>배정 좌석 확정</button>}
                  <button type="button" className="button outline small" disabled={busy} onClick={() => setPendingAction({ kind: "waitlist", id: entry.id, title: entry.showTitle })}>대기 취소</button>
                </div>}
              </article>)}
            </div> : <EmptyTickets text="대기 중인 공연이 없어요" /> :
              visibleBookings.length ? <div className="ticket-list">{visibleBookings.map(booking => <article className="ticket-card" key={booking.id}>
                <div className="ticket-card-main">
                  <div><span className={"state-tag " + booking.status.toLowerCase()}>{bookingLabels[booking.status]}</span><h2><Link href={"/shows/" + booking.showSlug}>{booking.showTitle}</Link></h2><p><CalendarDays size={16} aria-hidden="true" />{longDate(booking.startsAt)}</p><p><Ticket size={16} aria-hidden="true" />{booking.seats.join(", ")} · 현장 결제 {won(booking.totalPrice)}</p></div>
                  <div className="ticket-code"><span>예매 번호</span><strong>{booking.code}</strong><button type="button" className="icon-button" onClick={() => void copy(booking.code)} aria-label="예매 번호 복사"><Copy size={16} /></button></div>
                </div>
                {booking.status === "CONFIRMED" && isUpcoming(booking) && <div className="ticket-card-actions"><button type="button" className="button outline small" disabled={busy} onClick={() => setPendingAction({ kind: "booking", id: booking.id, title: booking.showTitle })}>예매 취소</button></div>}
              </article>)}</div> : <EmptyTickets text={tab === "upcoming" ? "예정된 예매가 없어요" : "지난 예매 내역이 없어요"} />}
          </>}
    <dialog className="confirm-dialog" ref={dialogRef} onCancel={() => setPendingAction(null)} aria-labelledby="cancel-title">
      <h2 id="cancel-title">{pendingAction?.kind === "waitlist" ? "대기 신청을 취소할까요?" : "예매를 취소할까요?"}</h2>
      <p>{pendingAction?.title}</p>
      <div><button type="button" className="button outline" disabled={busy} onClick={() => setPendingAction(null)}>돌아가기</button><button type="button" className="button danger" disabled={busy} onClick={() => { if (pendingAction) void mutate(pendingAction, "cancel"); }}>{busy ? "처리 중…" : "취소 확정"}</button></div>
    </dialog>
  </section>;
}

function EmptyTickets({ text }: { text: string }) {
  return <div className="empty-panel"><Ticket size={30} aria-hidden="true" /><h2>{text}</h2><Link className="button outline" href="/shows">공연 둘러보기</Link></div>;
}
