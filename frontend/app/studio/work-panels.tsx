'use client';

import { useState, type FormEvent } from 'react';
import { CalendarDays, CircleCheck, Clock3, DoorOpen, RotateCw, Search, Ticket } from 'lucide-react';
import {
  dateTile, errorMessage, showTime, studioRequest, studioWrite, wonFormat,
  type Audit, type Booking, type BookingStatus, type Overview, type Show, type StudioBooking,
} from './studio-api';
import { Empty, Loading, Notice, Panel, ResourceFailure, Status, bookingLabels, useStudioResource } from './studio-ui';
import css from './studio.module.css';

type MutationParams = { csrfToken: string; revision: number; changed: () => void };

export function OverviewPanel({ revision, navigate }: { revision: number; navigate: (view: 'shows' | 'bookings' | 'checkin') => void }) {
  const overview = useStudioResource<Overview>('/operator/overview', revision);
  const shows = useStudioResource<Show[]>('/shows', revision);
  const bookings = useStudioResource<StudioBooking[]>('/operator/bookings', revision);

  const upcoming = shows.data?.flatMap((show) => show.sessions.map((session) => ({ ...session, title: show.title })))
    .filter(({ startsAt, status }) => Date.parse(startsAt) > Date.now() && status !== 'CANCELLED')
    .sort((first, second) => Date.parse(first.startsAt) - Date.parse(second.startsAt)).slice(0, 5);
  const totals = overview.data;
  const metrics = totals && [
    { label: '편성 회차', value: totals.sessionCount, hint: `공연 ${totals.showCount}편`, icon: CalendarDays },
    { label: '예약 확정', value: totals.confirmedCount, hint: `취소 ${totals.cancelledCount}건`, icon: Ticket },
    { label: '대기 등록', value: totals.waitingCount, hint: '좌석 배정 대기', icon: Clock3 },
    { label: '입장 완료', value: totals.checkedInCount, hint: '체크인 기록', icon: CircleCheck },
  ];

  return (
    <>
      {metrics ? (
        <section className={css.metrics} aria-label="운영 지표">
          {metrics.map(({ label, value, hint, icon: Icon }) => (
            <div key={label} className={css.metric}>
              <div className={css.metricTop}>{label}<span className={css.metricIcon}><Icon size={18} aria-hidden="true" /></span></div>
              <strong className={css.metricValue}>{wonFormat.format(value)}</strong>
              <small className={css.metricHint}>{hint}</small>
            </div>
          ))}
        </section>
      ) : overview.error ? <ResourceFailure error={overview.error} retry={overview.retry} /> : <Loading label="운영 지표를 불러오는 중입니다." />}
      <div className={css.dashboardColumns}>
        <Panel title="다가오는 회차" description="공연 시작이 가까운 순서입니다." action={<button type="button" className={css.smallButton} onClick={() => navigate('shows')}>회차 관리</button>}>
          {shows.error ? <ResourceFailure error={shows.error} retry={shows.retry} /> : upcoming ? (
            upcoming.length > 0 ? <div className={css.schedule}>
              {upcoming.map((session) => {
                const date = dateTile(session.startsAt);
                return (
                  <div className={css.showRow} key={session.id}>
                    <div className={css.showDate} aria-hidden="true"><span>{date.month}월</span><strong>{date.day}</strong></div>
                    <div className={css.showTitle}><strong>{session.title}</strong><span>{showTime(session.startsAt)} · 잔여 {session.availableSeats}석</span></div>
                    <Status status={session.status} group="session" />
                  </div>
                );
              })}
            </div> : <Empty>아직 예정된 회차가 없습니다.</Empty>
          ) : <Loading />}
        </Panel>
        <div className={css.stack}>
          <Panel title="최근 예약" action={<button type="button" className={css.smallButton} onClick={() => navigate('bookings')}>예약 보기</button>}>
            {bookings.error ? <ResourceFailure error={bookings.error} retry={bookings.retry} /> : bookings.data ? (
              bookings.data.length > 0 ? <ul className={css.recentList}>{bookings.data.slice(0, 4).map((booking) => (
                <li key={booking.id}>
                  <span><strong>{booking.showTitle}</strong><span>{booking.patronName} · {booking.seats.join(', ')}</span></span>
                  <Status status={booking.status} group="booking" />
                </li>
              ))}</ul> : <Empty>아직 접수된 예약이 없습니다.</Empty>
            ) : <Loading />}
          </Panel>
          <div className={css.quickAction}>
            <strong><DoorOpen size={18} aria-hidden="true" /> 현장 입장 처리</strong>
            <p>관객의 예약 번호를 받아 예약을 조회하고 좌석을 확인하세요.</p>
            <button type="button" className={css.secondary} onClick={() => navigate('checkin')}>예약 번호 확인</button>
          </div>
        </div>
      </div>
    </>
  );
}

export function BookingsPanel({ revision, checkIn }: { revision: number; checkIn: (code: string) => void }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [sessionId, setSessionId] = useState('');
  const [filters, setFilters] = useState('');
  const bookings = useStudioResource<StudioBooking[]>(`/operator/bookings${filters ? `?${filters}` : ''}`, revision);
  const shows = useStudioResource<Show[]>('/shows', revision);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parameters = new URLSearchParams();
    if (query.trim()) parameters.set('q', query.trim());
    if (status) parameters.set('status', status);
    if (sessionId) parameters.set('sessionId', sessionId);
    const next = parameters.toString();
    if (next === filters) bookings.retry();
    else setFilters(next);
  }

  function reset() {
    setQuery('');
    setStatus('');
    setSessionId('');
    if (filters) setFilters('');
    else bookings.retry();
  }

  return (
    <Panel title="예약 목록" description="예약은 최근 접수순으로 표시됩니다.">
      <form className={css.toolbar} onSubmit={search}>
        <label className={css.field}>관객 또는 예약 번호
          <span className={css.searchField}><Search size={17} aria-hidden="true" /><input type="search" value={query} maxLength={100} placeholder="이름, 이메일, 예약 번호" onChange={(event) => setQuery(event.target.value)} /></span>
        </label>
        <label className={css.field}>예약 상태<select value={status} onChange={(event) => setStatus(event.target.value as BookingStatus | '')}>
          <option value="">전체</option>{Object.entries(bookingLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {shows.data && <label className={css.field}>공연 회차<select value={sessionId} onChange={(event) => setSessionId(event.target.value)}>
          <option value="">전체</option>{shows.data.map((show) => <optgroup key={show.id} label={show.title}>
            {show.sessions.map((session) => <option key={session.id} value={session.id}>{showTime(session.startsAt)}</option>)}
          </optgroup>)}
        </select></label>}
        <button type="submit" className={css.primary}><Search size={16} aria-hidden="true" />검색</button>
        <button type="button" className={css.secondary} onClick={reset}><RotateCw size={15} aria-hidden="true" />초기화</button>
      </form>
      {bookings.error ? <ResourceFailure error={bookings.error} retry={bookings.retry} /> : bookings.data ? (
        <>
          <p className={css.countLine} role="status">표시된 예약 {bookings.data.length}건</p>
          {bookings.data.length > 0 ? (
            <div className={css.tableFrame} tabIndex={0} role="region" aria-label="예약 검색 결과">
              <table className={css.table}>
                <thead><tr><th scope="col">예약 번호</th><th scope="col">공연·회차</th><th scope="col">관객</th><th scope="col">좌석</th><th scope="col">상태</th><th scope="col">현장 처리</th></tr></thead>
                <tbody>{bookings.data.map((booking) => (
                  <tr key={booking.id}>
                    <td><span className={css.code}>{booking.code}</span></td>
                    <td><strong>{booking.showTitle}</strong><span className={css.tableNote}>{showTime(booking.startsAt)}</span></td>
                    <td>{booking.patronName}<span className={css.tableNote}>{booking.patronEmail}</span></td>
                    <td>{booking.seats.join(', ')}</td>
                    <td><Status status={booking.status} group="booking" /></td>
                    <td>{booking.status === 'CONFIRMED' ? <button className={css.smallButton} type="button" aria-label={`${booking.code} 입장 확인`} onClick={() => checkIn(booking.code)}>입장 확인</button> : '—'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <Empty>조건과 일치하는 예약이 없습니다.</Empty>}
        </>
      ) : <Loading />}
    </Panel>
  );
}

export function CheckInPanel({ initialCode, csrfToken, changed }: MutationParams & { initialCode: string }) {
  const [code, setCode] = useState(initialCode);
  const [found, setFound] = useState<StudioBooking | null>(null);
  const [result, setResult] = useState<Booking | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const normalCode = code.trim().toUpperCase();
  const visible = found?.code.toUpperCase() === normalCode ? found : null;
  const checked = result?.code.toUpperCase() === normalCode ? result : null;

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!normalCode || pending) return;
    setError('');
    setFound(null);
    setResult(null);
    setPending(true);
    try {
      setFound(await studioRequest<StudioBooking>(`/operator/bookings/by-code/${encodeURIComponent(normalCode)}`));
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setPending(false);
    }
  }

  async function admit() {
    if (!visible || visible.status !== 'CONFIRMED' || pending || checked) return;
    setPending(true);
    setError('');
    try {
      const booking = await studioWrite<Booking>('/operator/check-in', 'POST', csrfToken, { code: visible.code });
      setResult(booking);
      changed();
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={css.columns}>
      <Panel title="예약 번호 확인" description="관객의 예약 내역에 표시된 번호를 입력하세요.">
        <form className={css.formBody} onSubmit={lookup}>
          <label className={css.field}>예약 번호
            <input value={code} maxLength={20} required disabled={pending} onChange={(event) => { setCode(event.target.value); setError(''); }} autoCapitalize="characters" autoComplete="off" spellCheck={false} />
          </label>
          <button className={css.primary} type="submit" disabled={pending || !normalCode}><Search size={16} aria-hidden="true" />{pending && !visible ? '확인 중…' : '예약 조회'}</button>
        </form>
        {error && <Notice text={error} error />}
      </Panel>
      <Panel title="입장 처리">
        {visible ? (
          <div className={css.detailCard}>
            <h3>{visible.showTitle}</h3>
            <p>{showTime(visible.startsAt)}</p>
            <dl className={css.details}>
              <div><dt>관객</dt><dd>{visible.patronName}</dd></div>
              <div><dt>예약 번호</dt><dd className={css.code}>{visible.code}</dd></div>
              <div><dt>좌석</dt><dd>{visible.seats.join(', ')}</dd></div>
              <div><dt>현장 결제 금액</dt><dd>{wonFormat.format(visible.totalPrice)}원</dd></div>
            </dl>
            <div className={css.actions}>
              <Status status={checked?.status ?? visible.status} group="booking" />
              {visible.status === 'CONFIRMED' && !checked && <button type="button" className={css.primary} onClick={admit} disabled={pending}><DoorOpen size={16} aria-hidden="true" />{pending ? '처리 중…' : '입장 완료 처리'}</button>}
            </div>
            {checked && <Notice text="입장 처리가 완료되었습니다." />}
          </div>
        ) : <Empty>예약을 조회하면 회차와 좌석이 표시됩니다.</Empty>}
      </Panel>
    </div>
  );
}

const auditLabels: Record<string, string> = {
  SHOW_CREATED: '공연 등록', SHOW_UPDATED: '공연 정보 수정', SESSION_CREATED: '회차 추가', SESSION_STATUS_CHANGED: '회차 상태 변경',
  BOOKING_CREATED: '예약 확정', BOOKING_CANCELLED: '예약 취소', CHECKED_IN: '입장 처리',
  WAITLIST_JOINED: '대기 신청', WAITLIST_OFFERED: '대기 좌석 배정', WAITLIST_CLAIMED: '대기 예약 확정', WAITLIST_CANCELLED: '대기 취소', WAITLIST_EXPIRED: '대기 배정 만료',
};

export function AuditPanel({ revision }: { revision: number }) {
  const { data, error, retry } = useStudioResource<Audit[]>('/operator/audit', revision);
  const [filter, setFilter] = useState('');
  const match = filter.trim().toLocaleLowerCase('ko-KR');
  const filtered = data?.filter((entry) => `${auditLabels[entry.action] ?? entry.action} ${entry.detail} ${entry.actor}`.toLocaleLowerCase('ko-KR').includes(match));

  return (
    <Panel title="최근 변경" description="처리 시각과 변경 내용을 확인할 수 있습니다." action={<button type="button" className={css.smallButton} onClick={retry}><RotateCw size={14} aria-hidden="true" />새로고침</button>}>
      <label className={css.field}>이력 검색
        <span className={css.searchField}><Search size={17} aria-hidden="true" /><input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="처리 유형, 내용 또는 운영자" /></span>
      </label>
      {error ? <ResourceFailure error={error} retry={retry} /> : filtered ? (
        <>
          <p className={css.countLine} role="status">표시된 이력 {filtered.length}건</p>
          {filtered.length > 0 ? (
            <div className={css.tableFrame} tabIndex={0} role="region" aria-label="최근 변경 이력">
              <table className={css.table}>
                <thead><tr><th scope="col">처리 시각</th><th scope="col">변경 유형</th><th scope="col">처리자</th><th scope="col">기록</th></tr></thead>
                <tbody>{filtered.map((entry) => (
                  <tr key={entry.id}><td>{showTime(entry.createdAt)}</td><td><strong>{auditLabels[entry.action] ?? entry.action}</strong></td><td>{entry.actor}</td><td>{entry.detail}</td></tr>
                ))}</tbody>
              </table>
            </div>
          ) : <Empty>{match ? '검색어와 일치하는 기록이 없습니다.' : '아직 기록된 변경이 없습니다.'}</Empty>}
        </>
      ) : <Loading />}
    </Panel>
  );
}
