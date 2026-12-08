"use client";

import Link from "next/link";
import { CalendarDays, Check, Clock3, RefreshCw, Ticket } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ApiError, errorMessage, getSession, read, write } from "../lib/api-browser";
import { longDate, sessionLabel, showDate, showTime, won } from "../lib/format";
import type { AuthSession, Availability, Booking, Seat, ShowSession, WaitlistEntry } from "../lib/types";
import { SeatMap } from "./seat-map";

type Outcome = { kind: "booking"; value: Booking } | { kind: "waitlist"; value: WaitlistEntry };
const maxSeats = 4;

export function Reservation({ slug, title, sessions }: { slug: string; title: string; sessions: ShowSession[] }) {
  const [activeId, setActiveId] = useState(() => sessions.find(item => item.status === "OPEN")?.id ?? sessions[0]?.id);
  const [availability, setAvailability] = useState<{ id: number; data: Availability } | null>(null);
  const [fetchError, setFetchError] = useState<{ id: number; message: string } | null>(null);
  const [reload, setReload] = useState(0);
  const [auth, setAuth] = useState<AuthSession | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const idempotency = useRef<{ signature: string; key: string } | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let mounted = true;
    function refreshAuth() {
      getSession().then(session => { if (mounted) setAuth(session); }).catch(() => undefined);
    }
    refreshAuth();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (activeId === undefined) return;
    const id = activeId;
    let mounted = true;
    let pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const data = await read<Availability>("/sessions/" + id + "/seats");
        if (!mounted) return;
        setAvailability({ id, data });
        setFetchError(null);
        const allowed = new Set(data.seats.filter(seat => seat.status === "AVAILABLE").map(seat => seat.id));
        setSelected(values => {
          const stillAvailable = values.filter(value => allowed.has(value));
          return stillAvailable.length === values.length ? values : stillAvailable;
        });
      } catch (error) {
        if (mounted) setFetchError({ id, message: errorMessage(error) });
      } finally {
        pending = false;
      }
    }
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 30000);
    const onFocus = () => { void load(); };
    window.addEventListener("focus", onFocus);
    return () => {
      mounted = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [activeId, reload]);

  const data = availability?.id === activeId ? availability?.data : undefined;
  const session = data?.session ?? sessions.find(item => item.id === activeId);
  const currentError = fetchError?.id === activeId ? fetchError?.message : undefined;
  const soldOut = session?.status === "OPEN" && session.availableSeats === 0;
  const label = selected.length ? selected.join(", ") : "선택한 좌석 없음";
  const beginAuthentication = "/account?next=" + encodeURIComponent("/shows/" + slug + "#reservation");

  function changeSession(id: number) {
    setActiveId(id);
    setSelected([]);
    setMessage("");
    setOutcome(null);
    idempotency.current = null;
  }

  function toggleSeat(seat: Seat) {
    if (busy) return;
    setMessage("");
    if (selected.includes(seat.id)) { setSelected(values => values.filter(value => value !== seat.id)); return; }
    if (selected.length >= maxSeats) { setMessage("한 번에 최대 4석까지 예매할 수 있어요."); return; }
    setSelected(values => [...values, seat.id]);
  }

  async function submit(useDemo = false) {
    if (!session || busy || (!soldOut && !selected.length)) return;
    setBusy(true);
    setMessage("");
    try {
      let login = auth ?? await getSession();
      if (!login.user && useDemo && login.demoEnabled) {
        login = await write<AuthSession>("/auth/demo", { role: "PATRON" }, login.csrfToken);
      }
      setAuth(login);
      if (!login.user) { setMessage("좌석을 예매하려면 먼저 로그인해 주세요."); return; }
      if (login.user.role !== "PATRON") { setMessage("관객 계정으로 로그인하면 예매할 수 있어요."); return; }

      if (soldOut) {
        const entry = await write<WaitlistEntry>("/waitlist", { sessionId: session.id }, login.csrfToken);
        setOutcome({ kind: "waitlist", value: entry });
      } else {
        const seatIds = [...selected].sort();
        const signature = session.id + "," + seatIds.join(",");
        if (idempotency.current?.signature !== signature) {
          idempotency.current = { signature, key: crypto.randomUUID() };
        }
        const booking = await write<Booking>("/bookings", { sessionId: session.id, seatIds }, login.csrfToken, { "Idempotency-Key": idempotency.current.key });
        setOutcome({ kind: "booking", value: booking });
        setSelected([]);
        setReload(value => value + 1);
      }
    } catch (error) {
      setMessage(errorMessage(error));
      if (error instanceof ApiError && [400, 409].includes(error.status)) setReload(value => value + 1);
      if (error instanceof ApiError && [401, 403].includes(error.status)) {
        getSession().then(setAuth).catch(() => undefined);
      }
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (outcome) sectionRef.current?.scrollIntoView({ block: "nearest" });
  }, [outcome]);

  return <section id="reservation" ref={sectionRef} className="reservation-section" aria-labelledby="reservation-title">
    <div className="container">
      <div className="section-heading"><div><p className="section-label"><span /> RESERVATION</p><h2 id="reservation-title">회차와 좌석 선택</h2></div></div>
      {!session ? <div className="empty-panel"><CalendarDays size={28} aria-hidden="true" /><h3>예정된 공연 회차가 없어요</h3><Link href="/shows" className="button outline">다른 공연 보기</Link></div> : <div className="reservation-grid">
        <div className="reservation-main">
          <div className="booking-panel">
            <h3>관람 회차</h3>
            <div className="timeslot-list" role="group" aria-label="공연 회차">
              {sessions.map(item => {
                const current = item.id === session.id ? session : item;
                return <button type="button" key={item.id} className="timeslot" aria-pressed={item.id === session.id} disabled={busy} onClick={() => changeSession(item.id)}>
                  <strong>{showDate(item.startsAt)}</strong><span>{showTime(item.startsAt)}</span><span className="timeslot-status">{sessionLabel(current)}</span>
                </button>;
              })}
            </div>
          </div>
          <div className="booking-panel seat-panel">
            <div className="panel-top"><div><h3>좌석 배치도</h3><p>최대 4석까지 선택할 수 있어요.</p></div><button type="button" className="icon-button" aria-label="좌석 현황 새로고침" disabled={busy} onClick={() => setReload(value => value + 1)}><RefreshCw size={17} /></button></div>
            {currentError ? <div className="inline-empty"><p role="alert">{currentError}</p><button className="button outline small" onClick={() => setReload(value => value + 1)}>다시 불러오기</button></div>
              : !data ? <div className="inline-empty" role="status">좌석을 불러오고 있어요…</div>
                : session.status !== "OPEN" ? <div className="inline-empty"><p>{session.status === "CANCELLED" ? "공연이 취소된 회차입니다." : "예매가 마감된 회차입니다."}</p></div>
                  : soldOut ? <div className="inline-empty"><p>선택한 회차가 매진됐어요. 대기를 신청하면 빈자리가 나왔을 때 내 티켓에서 확인할 수 있습니다.</p></div>
                    : <SeatMap key={session.id} seats={data.seats} selected={selected} onSelect={toggleSeat} />}
          </div>
        </div>
        <aside className="booking-panel order-panel" aria-label="예매 요약">
          {outcome ? <div className="order-success" role="status">
            <div className="success-mark"><Check size={23} aria-hidden="true" /></div>
            {outcome.kind === "booking" ? <><h3>예매가 확정됐어요</h3><p>{outcome.value.seats.join(", ")} · {longDate(outcome.value.startsAt)}</p><p className="confirmation-code">{outcome.value.code}</p><p>현장에서 예매 번호를 확인해 주세요.</p></>
              : <><h3>대기 신청을 접수했어요</h3><p>{longDate(outcome.value.startsAt)}</p><p>대기 상태는 내 티켓에서 확인할 수 있습니다.</p></>}
            <Link className="button primary" href={outcome.kind === "waitlist" ? "/tickets?view=waitlist" : "/tickets"}>
              <Ticket size={17} aria-hidden="true" /> {outcome.kind === "waitlist" ? "대기 내역 보기" : "내 티켓 보기"}
            </Link>
          </div> : <>
            <p className="section-label">YOUR RESERVATION</p>
            <h3>{title}</h3>
            <p className="order-date"><Clock3 size={16} aria-hidden="true" />{longDate(session.startsAt)}</p>
            <dl className="order-values"><div><dt>좌석</dt><dd aria-live="polite">{label}</dd></div><div><dt>결제 방식</dt><dd>현장 결제</dd></div><div className="order-total"><dt>총 금액</dt><dd>{won(selected.length * session.price)}</dd></div></dl>
            {message && <p className="form-message" role="alert">{message}</p>}
            {session.status === "OPEN" && data && !currentError && <>
              {auth?.user?.role === "PATRON" ? <button className="button primary" type="button" disabled={busy || (!soldOut && !selected.length)} onClick={() => void submit()}>{busy ? "처리 중…" : soldOut ? "대기 신청" : "예매 확정"}</button>
                : <div className="order-signin">
                  {auth?.demoEnabled && !auth.user && <button className="button primary" type="button" disabled={busy || (!soldOut && !selected.length)} onClick={() => void submit(true)}>{busy ? "처리 중…" : soldOut ? "체험 계정으로 대기 신청" : "체험 계정으로 예매"}</button>}
                  <Link className={"button " + (auth?.demoEnabled && !auth.user ? "outline" : "primary")} href={beginAuthentication}>{auth?.user?.role === "OPERATOR" ? "관객 계정으로 전환" : "로그인 후 계속"}</Link>
                </div>}
            </>}
          </>}
        </aside>
      </div>}
    </div>
  </section>;
}
