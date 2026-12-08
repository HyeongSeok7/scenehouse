'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronRight, DoorOpen, History, LayoutGrid, LockKeyhole, LogOut, Ticket, Tickets, Theater } from 'lucide-react';
import { accessChangedEvent, calendarDay, errorMessage, studioRequest, studioWrite, type Access } from './studio-api';
import { Loading, Notice } from './studio-ui';
import { AuditPanel, BookingsPanel, CheckInPanel, OverviewPanel } from './work-panels';
import { ShowsPanel } from './shows-panel';
import css from './studio.module.css';

const views = [
  { key: 'overview', label: '운영 현황', hint: '공연 일정과 예약 상태를 한곳에서 확인하세요.', icon: LayoutGrid },
  { key: 'shows', label: '공연·회차', hint: '공연 정보를 편집하고 예매 가능한 회차를 관리하세요.', icon: Theater },
  { key: 'bookings', label: '예약 관리', hint: '예약 번호나 관객 이름으로 예약을 찾고 좌석을 확인하세요.', icon: Tickets },
  { key: 'checkin', label: '현장 입장', hint: '예약 번호로 공연과 좌석을 확인하고 입장을 기록하세요.', icon: DoorOpen },
  { key: 'audit', label: '운영 이력', hint: '공연·예약·입장 기록의 최근 변경을 확인하세요.', icon: History },
] as const;
type View = typeof views[number]['key'];

function Brand() {
  return <div className={css.brand}><span className={css.brandMark}><Ticket size={21} aria-hidden="true" /></span><span><strong>씬하우스</strong><small>공연장 운영</small></span></div>;
}

function AccessPage({ access, error, retry, demo, working }: { access?: Access; error?: string; retry: () => void; demo: () => void; working: boolean }) {
  return (
    <main className={css.accessPage}>
      <div className={css.accessArt}><Brand /></div>
      <div className={css.accessContent}>
        <div className={css.mobileBrand}><Brand /></div>
        <span className={css.accessLogo}><LockKeyhole size={23} aria-hidden="true" /></span>
        <h1>{access?.user ? '운영자 권한이 필요합니다' : '공연장 운영'}</h1>
        {access ? (
          <>
            <p>{access.user ? '공연 등록, 회차 관리, 현장 입장은 운영자 계정에서 이용할 수 있습니다.' : '운영자 계정으로 로그인하면 공연 일정과 예약을 관리할 수 있습니다.'}</p>
            <div className={css.actions}>
              <Link className={css.primary} href="/account?next=/studio">{access.user ? '다른 계정으로 로그인' : '운영자 로그인'}</Link>
              {access.demoOperatorEnabled && <button type="button" className={css.secondary} disabled={working} onClick={demo}>{working ? '접속 중…' : '운영자 데모 체험'}</button>}
              <Link className={css.secondary} href="/">관객용 사이트</Link>
            </div>
          </>
        ) : error ? (
          <button type="button" className={css.secondary} onClick={retry}>다시 시도</button>
        ) : <Loading label="운영자 세션을 확인하는 중입니다." />}
        {error && <Notice text={error} error />}
      </div>
    </main>
  );
}

export function StudioWorkspace() {
  const [access, setAccess] = useState<Access>();
  const [accessError, setAccessError] = useState('');
  const [accessAttempt, setAccessAttempt] = useState(0);
  const [accessBusy, setAccessBusy] = useState(false);
  const [view, setView] = useState<View>('overview');
  const [checkInCode, setCheckInCode] = useState('');
  const [revision, setRevision] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    studioRequest<Access>('/auth/session', { signal: controller.signal })
      .then((session) => { if (!controller.signal.aborted) setAccess(session); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setAccessError(errorMessage(error)); });
    return () => controller.abort();
  }, [accessAttempt]);

  useEffect(() => {
    function recheck() { setAccessAttempt((value) => value + 1); }
    function invalidate() {
      setAccess(undefined);
      setCheckInCode('');
      setView('overview');
      recheck();
    }
    function handlePageShow(event: PageTransitionEvent) { if (event.persisted) invalidate(); }
    window.addEventListener(accessChangedEvent, invalidate);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', recheck);
    return () => {
      window.removeEventListener(accessChangedEvent, invalidate);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', recheck);
    };
  }, []);

  function retryAccess() {
    setAccessError('');
    setAccessAttempt((value) => value + 1);
  }

  async function enterDemo() {
    if (!access?.demoOperatorEnabled) return;
    setAccessBusy(true);
    setAccessError('');
    try {
      setAccess(await studioWrite<Access>('/auth/demo', 'POST', access.csrfToken, { role: 'OPERATOR' }));
      setView('overview');
    } catch (error) {
      setAccessError(errorMessage(error));
    } finally {
      setAccessBusy(false);
    }
  }

  async function signOut() {
    if (!access) return;
    setAccessBusy(true);
    setAccessError('');
    try {
      await studioWrite<void>('/auth/logout', 'POST', access.csrfToken, {});
      setAccess(undefined);
      setCheckInCode('');
      setView('overview');
      retryAccess();
    } catch (error) {
      setAccessError(errorMessage(error));
    } finally {
      setAccessBusy(false);
    }
  }

  function navigate(next: View) {
    if (next === view) return;
    setView(next);
    requestAnimationFrame(() => heading.current?.focus());
  }

  function checkIn(code = '') {
    setCheckInCode(code);
    navigate('checkin');
  }

  if (access?.user?.role !== 'OPERATOR') {
    return <AccessPage access={access} error={accessError} retry={retryAccess} demo={enterDemo} working={accessBusy} />;
  }

  const active = views.find(({ key }) => key === view) ?? views[0];
  const refresh = () => setRevision((value) => value + 1);
  const mutations = { csrfToken: access.csrfToken, revision, changed: refresh };

  return (
    <div className={css.workspace}>
      <aside className={css.sidebar} aria-label="공연장 운영 메뉴">
        <Brand />
        <nav className={css.nav} aria-label="운영 메뉴">
          {views.map(({ key, label, icon: Icon }) => (
            <button type="button" key={key} className={css.navButton} onClick={() => key === 'checkin' ? checkIn() : navigate(key)} aria-current={view === key ? 'page' : undefined}>
              <Icon size={17} aria-hidden="true" />{label}
            </button>
          ))}
        </nav>
        <div className={css.sidebarEnd}>
          <Link className={css.sidebarLink} href="/" aria-label="관객용 사이트"><Ticket size={17} aria-hidden="true" /><span>관객용 사이트</span></Link>
          <div className={css.sidebarUser}>
            <span className={css.avatar} aria-hidden="true">{access.user.name.trim().slice(0, 1) || '운'}</span>
            <span className={css.sidebarPerson}><strong>{access.user.name}</strong><small>운영자</small></span>
            <button type="button" className={css.iconButton} aria-label="로그아웃" onClick={signOut} disabled={accessBusy}><LogOut size={17} aria-hidden="true" /></button>
          </div>
        </div>
      </aside>
      <div className={css.body}>
        <div className={css.topbar}>
          <span className={css.breadcrumbs}><span>공연장 운영</span><ChevronRight size={14} aria-hidden="true" /><strong>{active.label}</strong></span>
          <span className={css.dayMark}><CalendarDays size={15} aria-hidden="true" />{calendarDay(new Date())}</span>
        </div>
        <main className={css.main}>
          <header className={css.heading}>
            <div><h1 ref={heading} tabIndex={-1}>{active.label}</h1><p>{active.hint}</p></div>
            {view === 'overview' && <button type="button" className={css.primary} onClick={() => checkIn()}><DoorOpen size={16} aria-hidden="true" />현장 입장 열기</button>}
          </header>
          {accessError && <Notice text={accessError} error />}
          {view === 'overview' && <OverviewPanel revision={revision} navigate={(next) => navigate(next)} />}
          {view === 'shows' && <ShowsPanel {...mutations} />}
          {view === 'bookings' && <BookingsPanel revision={revision} checkIn={checkIn} />}
          {view === 'checkin' && <CheckInPanel key={checkInCode} initialCode={checkInCode} {...mutations} />}
          {view === 'audit' && <AuditPanel revision={revision} />}
        </main>
      </div>
    </div>
  );
}
